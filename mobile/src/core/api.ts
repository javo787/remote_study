/** There was no connection, or no usable answer: try again later, keep everything. */
export class Offline extends Error {
  constructor() {
    super("offline");
    this.name = "Offline";
  }
}

/** The sign-in is no longer accepted: the student has to sign in again. What is on the phone stays. */
export class SignedOut extends Error {
  constructor() {
    super("signedOut");
    this.name = "SignedOut";
  }
}

/** The server said no, and why (`code`). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
    this.name = "ApiError";
  }
}

export interface Api {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
}

export interface ApiOptions {
  /** The site's address, without a slash at the end. */
  base: string;
  /** A fresh Firebase ID token. Throws `Offline` or `SignedOut`. */
  token: () => Promise<string>;
  fetch?: typeof fetch;
  /** The site may be asleep (a free host takes most of a minute to wake). */
  timeoutMs?: number;
}

export function createApi({ base, token, fetch: send = fetch, timeoutMs = 60_000 }: ApiOptions): Api {
  async function call<T>(path: string, body?: unknown): Promise<T> {
    const idToken = await token();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    let status: number;
    let json: unknown;
    try {
      const res = await send(`${base}/api/mobile/v1${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { authorization: `Bearer ${idToken}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: abort.signal,
      });
      status = res.status;
      json = await res.json().catch(() => null);
    } catch {
      throw new Offline();
    } finally {
      clearTimeout(timer);
    }
    // A Wi-Fi login page answers 200 with a page of its own: that is no connection too.
    if (status === 200) {
      if (json === null || typeof json !== "object") throw new Offline();
      return json as T;
    }
    const code = (json as { code?: unknown } | null)?.code;
    if (status === 401) throw new SignedOut();
    throw new ApiError(status, typeof code === "string" ? code : "server");
  }
  return { get: (path) => call(path), post: (path, body) => call(path, body) };
}
