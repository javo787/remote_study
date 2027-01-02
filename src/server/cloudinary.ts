import "server-only";
import { createHash, randomUUID } from "node:crypto";

export type UploadKind = "avatar" | "cover" | "video" | "work";

/** CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name> (copied as is from the Cloudinary dashboard). */
function config() {
  const m = process.env.CLOUDINARY_URL?.trim().match(/^cloudinary:\/\/([^:]+):([^@]+)@([\w-]+)$/);
  return m ? { key: m[1]!, secret: m[2]!, cloud: m[3]! } : undefined;
}

const prefix = (kind: UploadKind, userId: string) => `anvil/${kind}/${userId}/`;

/** One-off signature: the browser uploads straight to Cloudinary, the file never passes through our server. */
export function signUpload(kind: UploadKind, userId: string) {
  const c = config();
  if (!c) return undefined;
  const params = {
    allowed_formats: kind === "video" ? "mp4,mov,webm" : "jpg,png,webp,heic",
    public_id: prefix(kind, userId) + randomUUID(),
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const base = Object.entries(params).map(([k, v]) => `${k}=${v}`).join("&");
  return {
    url: `https://api.cloudinary.com/v1_1/${c.cloud}/${kind === "video" ? "video" : "image"}/upload`,
    fields: { ...params, api_key: c.key, signature: createHash("sha1").update(base + c.secret).digest("hex") },
  };
}

/** Delivery URL for a file this user has just uploaded; anything outside their own folder is refused. */
export function deliveryUrl(kind: UploadKind, userId: string, publicId: string) {
  const c = config();
  const start = prefix(kind, userId);
  if (!c || !publicId.startsWith(start) || !/^[\w-]+$/.test(publicId.slice(start.length))) return undefined;
  const t = { avatar: "f_auto,q_auto,c_fill,g_auto,w_256,h_256", cover: "f_auto,q_auto,c_fill,g_auto,w_960,h_540", video: "q_auto,c_limit,w_1280", work: "f_auto,q_auto,c_limit,w_1600" }[kind];
  return `https://res.cloudinary.com/${c.cloud}/${kind === "video" ? "video" : "image"}/upload/${t}/${publicId}${kind === "video" ? ".mp4" : ""}`;
}

/** The same rule for a profile photo: only the delivery URL of a file in that person's own folder. */
export function ownAvatarUrl(userId: string, url: string): string | undefined {
  const c = config();
  const m = c && url.match(new RegExp(`^https://res\\.cloudinary\\.com/${c.cloud}/image/upload/[\\w,]+/(anvil/avatar/[\\w-]+/[\\w-]+)$`));
  return m && deliveryUrl("avatar", userId, m[1]!) === url ? url : undefined;
}

/**
 * A photo a student attached to their work: accepted only if it is exactly the delivery URL of a file in that
 * student's own folder, so nobody can attach a stranger's picture, an address on another site or a script.
 */
export function workPhotoUrl(userId: string, url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  const c = config();
  const m = c && url.match(new RegExp(`^https://res\\.cloudinary\\.com/${c.cloud}/image/upload/[\\w,]+/(anvil/work/[\\w-]+/[\\w-]+)$`));
  return m && deliveryUrl("work", userId, m[1]!) === url ? url : undefined;
}

/** A lesson video is uploaded before its course is saved, so new files are left alone this long. */
const GRACE_MS = 48 * 3600_000;

/**
 * Deletes uploads that no user or course points to (replaced photos and covers, videos of courses never saved).
 * Only files whose uploader is in `users` are touched: a copy of the site on another database cannot wipe ours.
 */
export async function sweepUploads(users: { id: string }[], courses: unknown, now = Date.now()) {
  const c = config();
  if (!c) return 0;
  const used = new Set(JSON.stringify([users, courses]).match(/anvil\/(?:avatar|cover|video|work)\/[^/"\\]+\/[\w-]+/g));
  const owners = new Set(users.map((u) => u.id));
  const headers = { Authorization: `Basic ${Buffer.from(`${c.key}:${c.secret}`).toString("base64")}` };
  let deleted = 0;
  for (const type of ["image", "video"]) {
    const api = `https://api.cloudinary.com/v1_1/${c.cloud}/resources/${type}/upload`;
    const orphans: string[] = [];
    let cursor = "";
    do {
      const res = await fetch(`${api}?prefix=anvil/&max_results=500${cursor && `&next_cursor=${encodeURIComponent(cursor)}`}`, { headers, cache: "no-store" });
      if (!res.ok) throw new Error(`Cloudinary list: ${res.status}`);
      const page = (await res.json()) as { resources: { public_id: string; created_at: string }[]; next_cursor?: string };
      for (const r of page.resources) {
        if (owners.has(r.public_id.split("/")[2]!) && !used.has(r.public_id) && now - Date.parse(r.created_at) > GRACE_MS) orphans.push(r.public_id);
      }
      cursor = page.next_cursor ?? "";
    } while (cursor);
    const batch = orphans.slice(0, 100); // the API's limit per call; the rest goes next day
    if (!batch.length) continue;
    const query = batch.map((id) => `public_ids[]=${encodeURIComponent(id)}`).join("&");
    const res = await fetch(`${api}?${query}&invalidate=true`, { method: "DELETE", headers });
    if (!res.ok) throw new Error(`Cloudinary delete: ${res.status}`);
    deleted += batch.length;
  }
  return deleted;
}
