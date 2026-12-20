/**
 * Content-Security-Policy for the pages (set per request in middleware.ts, so the Firebase and storage
 * hosts can come from the environment of the running container instead of being frozen into the build).
 * Edge-safe: no Node imports.
 *
 * Scripts keep 'unsafe-inline' on purpose: Next.js hydrates pages with inline scripts, and a nonce would force
 * every page to be rendered per request, which defeats the cached course pages. What the policy still does:
 * no <object>/<embed>, no <base> hijack, no framing by other sites (clickjacking), and scripts, frames,
 * images, media and network calls can only go to the hosts this app actually uses.
 *
 * `form-action` is left out on purpose: the mentor's "Start broadcast" form posts here and is redirected to
 * Google Meet / Zoom, and browsers check the redirect target against `form-action`.
 */

type Env = Record<string, string | undefined>;

/** Hosts of the S3-compatible library storage: always the known providers, plus S3_ENDPOINT when it is set. */
function storageHosts(env: Env): string[] {
  const hosts = ["https://*.r2.cloudflarestorage.com", "https://*.backblazeb2.com", "https://*.amazonaws.com"];
  const raw = env.S3_ENDPOINT?.trim();
  if (raw) {
    try {
      const { host, protocol } = new URL(raw);
      if (protocol === "https:") hosts.push(`https://${host}`, `https://*.${host}`);
    } catch {
      /* a malformed endpoint is reported by the storage module, not here */
    }
  }
  return hosts;
}

/** Firebase's sign-in iframe lives on the auth domain: *.firebaseapp.com by default, a custom one if configured. */
function authFrames(env: Env): string[] {
  const frames = ["https://*.firebaseapp.com", "https://*.web.app"];
  const custom = env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();
  if (custom && !/\.(firebaseapp\.com|web\.app)$/.test(custom) && /^[a-z0-9.-]+$/i.test(custom)) frames.push(`https://${custom}`);
  return frames;
}

export function buildCsp(opts: { dev?: boolean; env?: Env } = {}): string {
  const env = opts.env ?? {};
  const storage = storageHosts(env);
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(opts.dev ? ["'unsafe-eval'"] : []), "https://www.gstatic.com", "https://apis.google.com"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https://res.cloudinary.com", "https://i.ytimg.com", ...storage],
    "media-src": ["'self'", "blob:", "https://res.cloudinary.com", ...storage],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", "https://*.googleapis.com", "https://api.cloudinary.com", ...storage, ...(opts.dev ? ["ws:", "wss:"] : [])],
    "frame-src": ["https://www.youtube-nocookie.com", ...authFrames(env)],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}
