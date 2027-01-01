import { isSyncResponse } from "@/features/cards/offline/api";
import type { MobileSnapshot } from "@/lib/mobile";
import { mergeLibrary, requestFor, type LibraryDelta, type LibraryRequest, type StudyLibrary } from "@/lib/srs/library";
import { measureSkew } from "@/lib/srs/local";
import { SRS, type OfflineAnswer } from "@/lib/srs/types";
import { ApiError, Offline, type Api } from "./api";
import { listDrafts, sendDraft, type Files } from "./homework";
import { keys, type Storage } from "./storage";
import { readClock, unsentAnswers, type StoredAnswer } from "./study";

export interface SyncDeps {
  storage: Storage;
  uid: string;
  api: Api;
  files: Files;
  now?: () => number;
}

/** Sends one list of answers and marks it sent. A list the server can never take is let go of, one answer at a time. */
async function sendAnswers(deps: SyncDeps, rows: Array<{ key: string; value: StoredAnswer }>): Promise<void> {
  const answers: OfflineAnswer[] = rows.map((r) => r.value.answer);
  try {
    const reply = await deps.api.post("/cards", { op: "sync", uid: deps.uid, answers });
    if (!isSyncResponse(reply, answers.map((a) => a.key))) throw new Offline();
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 400) throw error;
    if (rows.length === 1) return deps.storage.remove(rows[0]!.key);
    for (const row of rows) await sendAnswers(deps, [row]);
    return;
  }
  for (const r of rows) await deps.storage.write(r.key, { ...r.value, sent: true } satisfies StoredAnswer);
}

/**
 * Sends everything the student did: answers, then homework handed in. Cheap, so it is done often, also in the middle
 * of studying. Says how much there was to send; with nothing waiting, no request is made.
 */
export async function pushAll(deps: SyncDeps): Promise<{ answers: number; homework: number }> {
  const { storage, uid } = deps;
  const waiting = await unsentAnswers(storage, uid);
  for (let i = 0; i < waiting.length; i += SRS.syncBatch) await sendAnswers(deps, waiting.slice(i, i + SRS.syncBatch));

  const drafts = (await listDrafts(storage, uid)).filter((d) => d.state === "queued");
  for (const draft of drafts) await sendDraft(deps, draft.assignmentId);
  return { answers: waiting.length, homework: drafts.length };
}

/** Fetches what is new on the server: the schedule and assignments, and the changes to the card library. */
async function pullAll(deps: SyncDeps): Promise<void> {
  const { storage, uid, api } = deps;
  const now = deps.now ?? Date.now;

  // Read before the server is asked: only what it had by then is surely part of its answer.
  const included = (await storage.list<StoredAnswer>(keys.answers(uid))).filter((r) => r.value.sent).map((r) => r.key);
  const stored = await storage.read<StudyLibrary>(keys.library(uid));

  const ask = async (request: LibraryRequest) => {
    const delta = await api.post<LibraryDelta>("/cards/library", request);
    if (!Array.isArray(delta.decks)) throw new Offline();
    return delta;
  };
  const sentAt = now();
  const [snapshot, delta] = await Promise.all([
    api.get<MobileSnapshot>("/sync").then((value) => ({ value, receivedAt: now() })),
    ask(requestFor(stored)),
  ]);
  if (!Array.isArray(snapshot.value.assignments) || !Array.isArray(snapshot.value.schedule)) throw new Offline();

  const clock = await readClock(storage, uid);
  await storage.write(keys.clock(uid), { ...clock, skew: measureSkew(sentAt, snapshot.receivedAt, snapshot.value.serverNow) });
  await storage.write(keys.snapshot(uid), snapshot.value);

  // Changes that do not fit what is stored (it should not happen): take everything again.
  const library = mergeLibrary(stored, delta) ?? mergeLibrary(null, await ask({}));
  if (!library) throw new Offline();
  await storage.swap(keys.library(uid), library, included);
}

/**
 * Brings the phone and the server together: first everything the student did goes up, then what changed on the server
 * comes down. Throws `Offline` or `SignedOut` at the first call that fails that way; nothing is lost, the next run
 * goes on.
 */
export async function syncAll(deps: SyncDeps): Promise<void> {
  await pushAll(deps);
  await pullAll(deps);
}
