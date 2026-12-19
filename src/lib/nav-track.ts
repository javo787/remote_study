/** The parts of a click that decide whether the browser or the app router takes over. */
export interface ClickLike {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface AnchorLike {
  href: string;
  target?: string;
  hasAttribute(name: string): boolean;
}

/**
 * Where this click is taking the visitor, if it starts a move to another page of this site — otherwise `null`.
 * The progress bar uses it to react at once, before the server has answered anything.
 *
 * Left out on purpose: clicks that open a new tab or window, downloads, other sites, API/file routes, and links that
 * only change the hash or the query string of the page already open (those do not replace the page).
 */
export function navigationTarget(event: ClickLike, anchor: AnchorLike | null, current: { origin: string; pathname: string }): string | null {
  if (!anchor || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  if (anchor.target && anchor.target !== "_self") return null;
  if (anchor.hasAttribute("download") || anchor.hasAttribute("data-no-progress")) return null;
  let url: URL;
  try {
    url = new URL(anchor.href, current.origin);
  } catch {
    return null;
  }
  if (url.origin !== current.origin || url.pathname === current.pathname || url.pathname.startsWith("/api/")) return null;
  return url.pathname;
}
