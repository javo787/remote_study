"use client";

import { useEffect } from "react";
import { rememberUid } from "@/features/cards/offline/identity";
import type { Role } from "@/types";

/** Where the browser remembers that someone is signed in on this device; read by HeaderAuth on the public pages. */
export const ROLE_HINT_KEY = "anvil:role";

/**
 * Rendered inside the cabinet: remembers the role so the public header can show "My cabinet" without asking the server
 * every time, and who is signed in so the study screen can find that person's cards when there is no connection.
 * Visitors who never signed in on this device have no hint and cause no extra request.
 */
export function RoleHint({ role, uid }: { role: Role; uid: string }) {
  useEffect(() => {
    try {
      window.localStorage.setItem(ROLE_HINT_KEY, role);
    } catch {
      /* storage blocked: the public header then just shows the sign-in buttons */
    }
    rememberUid(uid);
  }, [role, uid]);
  return null;
}
