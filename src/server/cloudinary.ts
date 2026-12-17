import "server-only";
import { createHash, randomUUID } from "node:crypto";

export type UploadKind = "avatar" | "cover" | "video";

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
  const t = { avatar: "f_auto,q_auto,c_fill,g_auto,w_256,h_256", cover: "f_auto,q_auto,c_fill,g_auto,w_960,h_540", video: "q_auto,c_limit,w_1280" }[kind];
  return `https://res.cloudinary.com/${c.cloud}/${kind === "video" ? "video" : "image"}/upload/${t}/${publicId}${kind === "video" ? ".mp4" : ""}`;
}
