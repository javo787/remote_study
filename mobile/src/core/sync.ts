import { isSyncResponse } from "@/features/cards/offline/api";
import type { MobileSnapshot } from "@/lib/mobile";
import type { StudyLibrary } from "@/lib/srs/library";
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
 * Brings the phone and the server together: first everything the student did goes up, then what the server knows comes
 * down. Throws `Offline` or `SignedOut` at the first call that fails that way; nothing is lost, the next run goes on.
 */
export async function syncAll(deps: SyncDeps): Promise<void> {
  const { storage, uid, api } = deps;
  const now = deps.now ?? Date.now;

  const waiting = await unsentAnswers(storage, uid);
  for (let i = 0; i < waiting.length; i += SRS.syncBatch) await sendAnswers(deps, waiting.slice(i, i + SRS.syncBatch));

  for (const draft of await listDrafts(storage, uid)) await sendDraft(deps, draft.assignmentId);

  const sentAt = now();
  const snapshot = await api.get<MobileSnapshot>("/sync");
  if (!Array.isArray(snapshot.assignments) || !Array.isArray(snapshot.schedule)) throw new Offline();
  const clock = await readClock(storage, uid);
  await storage.write(keys.clock(uid), { ...clock, skew: measureSkew(sentAt, now(), snapshot.serverNow) });
  await storage.write(keys.snapshot(uid), snapshot);

  // Read before the library is asked for: only what the server had by then is surely part of its answer.
  const included = (await storage.list<StoredAnswer>(keys.answers(uid))).filter((r) => r.value.sent).map((r) => r.key);
  const library = await api.get<StudyLibrary>("/cards/library");
  if (!Array.isArray(library.decks)) throw new Offline();
  await storage.swap(keys.library(uid), library, included);
}
