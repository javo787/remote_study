"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { leaveDevice } from "@/features/cards/offline/leave";
import { withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import type { Locale, Role } from "@/types";
import { ROLE_HINT_KEY } from "./RoleHint";

/** The desktop and the mobile header both ask; one request answers both. Short-lived so a sign-out is noticed. */
let pending: { at: number; promise: Promise<Role | null | undefined> } | null = null;

/** The role, `null` when nobody is signed in, `undefined` when the answer could not be had (offline: change nothing). */
function fetchRole(): Promise<Role | null | undefined> {
  if (pending && Date.now() - pending.at < 3000) return pending.promise;
  const promise = fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("session"))))
    .then((s: { user?: { role?: Role } } | null) => s?.user?.role ?? null)
    .catch(() => undefined);
  pending = { at: Date.now(), promise };
  return promise;
}

/**
 * Sign-in / sign-up buttons, or a link to the cabinet when the visitor is already signed in.
 *
 * It is resolved in the browser on purpose: this header sits on public pages that are cached and served
 * without running the server, so it cannot know who is looking. Everyone starts with the sign-in buttons in the
 * very first paint. Only a browser that has been inside the cabinet (it left a hint, see RoleHint) switches to the
 * cabinet link at once and then asks the server whether the session is still valid; a visitor who never signed in
 * here makes no extra request at all.
 */
export function HeaderAuth({ locale, labels }: { locale: Locale; labels: { signIn: string; signUp: string; dashboard: string } }) {
  const [role, setRole] = useState<Role | null>(null);

  useEffect(() => {
    let alive = true;
    let hint: Role | null = null;
    try {
      hint = window.localStorage.getItem(ROLE_HINT_KEY) as Role | null;
    } catch {
      /* storage blocked: nothing to go on */
    }
    if (!hint) return;
    setRole(hint);
    fetchRole().then((r) => {
      if (!alive || r === undefined) return;
      setRole(r);
      if (!r) void leaveDevice();
      try {
        if (r) window.localStorage.setItem(ROLE_HINT_KEY, r);
        else window.localStorage.removeItem(ROLE_HINT_KEY);
      } catch {
        /* ignore */
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  if (role) {
    return (
      <ButtonLink href={withLocale(locale, homeForRole(role))} size="md">
        {labels.dashboard}
        <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
      </ButtonLink>
    );
  }
  return (
    <>
      <ButtonLink href={withLocale(locale, "/auth/login")} variant="ghost">
        {labels.signIn}
      </ButtonLink>
      <ButtonLink href={withLocale(locale, "/auth/register")}>{labels.signUp}</ButtonLink>
    </>
  );
}
