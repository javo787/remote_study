/**
 * Media helpers for the CDN-friendly stack:
 *  - lesson video → YouTube (unlisted), embedded through the privacy-enhanced domain
 *  - images       → Cloudinary with automatic format/quality (AVIF/WebP, `f_auto,q_auto`)
 */

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** Accepts a bare 11-char id or any common YouTube URL (watch, youtu.be, embed, shorts); returns the id or undefined. */
export function parseYouTubeId(input: string | undefined | null): string | undefined {
  const value = input?.trim();
  if (!value) return undefined;
  if (YT_ID.test(value)) return value;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");
    let id: string | null | undefined;
    if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1];
    }
    return id && YT_ID.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

/** A student may attach this many photos of their notebook to one piece of work. */
export const MAX_WORK_PHOTOS = 5;

/** The small square shown in lists; the full picture (readable handwriting) is the delivery URL itself. */
export const workThumb = (url: string) => url.replace("c_limit,w_1600", "c_fill,w_240,h_240");

export const isUploadedVideo = (v: string) => /^https:\/\/res\.cloudinary\.com\/[\w-]+\/video\/upload\/[\w,/-]+\.mp4$/.test(v);

export const youTubeEmbedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;

/** Cloudinary delivery URL. Set NEXT_PUBLIC_CLOUDINARY_CLOUD to enable; otherwise returns undefined. */
export function cloudinaryUrl(publicId: string, opts: { w?: number; h?: number; crop?: "fill" | "fit" | "limit" } = {}): string | undefined {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD;
  if (!cloud) return undefined;
  const t = ["f_auto", "q_auto", opts.w && `w_${opts.w}`, opts.h && `h_${opts.h}`, (opts.w || opts.h) && `c_${opts.crop ?? "fill"}`].filter(Boolean).join(",");
  return `https://res.cloudinary.com/${cloud}/image/upload/${t}/${publicId}`;
}
