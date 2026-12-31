import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { SessionUser } from "@/server/auth";

/**
 * Who is asking, for requests that carry no cookie session: the mobile app signs each request with a Firebase ID token.
 * Only `mobileRoute` (server/mobile.ts) sets this, so a Bearer token opens nothing outside /api/mobile.
 */
const g = globalThis as unknown as { __anvilActor?: AsyncLocalStorage<SessionUser> };

export const actorStore = (g.__anvilActor ??= new AsyncLocalStorage<SessionUser>());
