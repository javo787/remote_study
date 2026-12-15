/**
 * Query flag that the sign-up flows add to the first page a brand-new account lands on.
 * The portal uses it to offer "install the app" once, right after registration.
 */
export const WELCOME_PARAM = "welcome";

/** `/en/dashboard` → `/en/dashboard?welcome=1` (keeps an existing query string and #hash). */
export function withWelcome(path: string): string {
  const hashAt = path.indexOf("#");
  const base = hashAt === -1 ? path : path.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : path.slice(hashAt);
  return `${base}${base.includes("?") ? "&" : "?"}${WELCOME_PARAM}=1${hash}`;
}
