export type MeetingProvider = "meet" | "zoom";

export interface MeetingLink {
  /** Normalised address, safe to redirect to. */
  url: string;
  provider: MeetingProvider;
}

/** meet.google.com/abc-defg-hij, the shorter dial-in style codes, and the "lookup" links Google Calendar produces. */
const MEET_PATH = /^\/(?:[a-z]{3}-[a-z]{4}-[a-z]{3}|[a-z0-9-]{10,40}|lookup\/[A-Za-z0-9_-]{4,64})\/?$/i;
/** zoom.us/j/123456789, /my/personal-name, /wc/join/123456789 (web client). */
const ZOOM_PATH = /^\/(?:j\/\d{8,12}|my\/[A-Za-z0-9._-]{2,64}|wc\/(?:join\/)?\d{8,12}|s\/\d{8,12})\/?$/;
const ZOOM_HOST = /^(?:[a-z0-9-]+\.)?zoom\.us$/i;

/**
 * Accepts only a Google Meet or Zoom meeting address. The link ends up behind a button that a mentor clicks on the
 * room's computer, so anything else (another site, a `javascript:` address, an address with a login in it) is refused
 * here and again right before the redirect. Returns null when the text is not such a link.
 */
export function parseMeetingUrl(raw: string | null | undefined): MeetingLink | null {
  let text = (raw ?? "").trim();
  if (!text || text.length > 500) return null;
  // People paste what they see: a bare Meet code, or an address without "https://".
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(text)) text = `meet.google.com/${text}`;
  if (/^(?:meet\.google\.com|(?:[a-z0-9-]+\.)?zoom\.us)\//i.test(text)) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (host === "meet.google.com") {
    return MEET_PATH.test(url.pathname) ? { url: url.toString(), provider: "meet" } : null;
  }
  if (ZOOM_HOST.test(host)) {
    return ZOOM_PATH.test(url.pathname) ? { url: url.toString(), provider: "zoom" } : null;
  }
  return null;
}
