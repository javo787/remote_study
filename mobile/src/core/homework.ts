import type { MobileAssignment, MobileSnapshot, PhotoTicket } from "@/lib/mobile";
import { ApiError, type Api } from "./api";
import { keys, type Storage } from "./storage";

/**
 * Homework written without a connection. The student's draft (text, link, photos) stays on the phone; "Hand in" queues
 * it, and it goes to the server when there is one. The server decides whether it is late by when it arrives.
 */

export interface Photo {
  /** The file on the phone, until the work has been handed in. */
  local?: string;
  /** Where it is on the server, once uploaded. */
  url?: string;
  uploadedAt?: number;
}

export interface Draft {
  assignmentId: string;
  answer: string;
  link: string;
  photos: Photo[];
  state: "draft" | "queued" | "failed";
  /** Why the server refused it. */
  error?: string;
  /** Changes with every edit by the student: a send that started before an edit does not overwrite it. */
  savedAt: number;
}

export interface Files {
  upload(uri: string, ticket: PhotoTicket): Promise<void>;
  discard(uri: string): void;
}

/** An upload nobody points to is deleted by the site after two days, so an old one is sent again. */
const UPLOAD_GOOD_FOR = 24 * 3_600_000;
/** Refusals that will be the same next time: the student has to look at them. */
const FINAL = new Set([400, 403, 404, 409]);

export const readDraft = (storage: Storage, uid: string, assignmentId: string) => storage.read<Draft>(keys.draft(uid, assignmentId));

export const listDrafts = async (storage: Storage, uid: string) => (await storage.list<Draft>(keys.drafts(uid))).map((r) => r.value);

export async function sendDraft(deps: { storage: Storage; uid: string; api: Api; files: Files; now?: () => number }, assignmentId: string): Promise<void> {
  const { storage, uid, api, files } = deps;
  const now = deps.now ?? Date.now;
  const key = keys.draft(uid, assignmentId);
  const draft = await readDraft(storage, uid, assignmentId);
  if (!draft || draft.state !== "queued") return;
  const edited = async () => (await storage.read<Draft>(key))?.savedAt !== draft.savedAt;

  try {
    for (const photo of draft.photos) {
      if (!photo.local || (photo.url && now() - (photo.uploadedAt ?? 0) < UPLOAD_GOOD_FOR)) continue;
      const ticket = await api.post<PhotoTicket>("/homework/photo", {});
      await files.upload(photo.local, ticket);
      photo.url = ticket.delivery;
      photo.uploadedAt = now();
      if (await edited()) return;
      // Kept at once: if the line drops now, this photo is not sent twice.
      await storage.write(key, draft);
    }
    const work = await api.post<MobileAssignment>(`/homework/${assignmentId}`, {
      answer: draft.answer,
      link: draft.link,
      images: draft.photos.flatMap((p) => (p.url ? [p.url] : [])),
    });
    const snapshot = await storage.read<MobileSnapshot>(keys.snapshot(uid));
    if (snapshot) {
      snapshot.assignments = snapshot.assignments.map((a) => (a.id === work.id ? work : a));
      await storage.write(keys.snapshot(uid), snapshot);
    }
    if (await edited()) return;
    await storage.remove(key);
    for (const p of draft.photos) if (p.local) files.discard(p.local);
  } catch (error) {
    if (!(error instanceof ApiError) || !(FINAL.has(error.status) || error.code === "noStorage")) throw error;
    if (!(await edited())) await storage.write(key, { ...draft, state: "failed", error: error.code } satisfies Draft);
  }
}
