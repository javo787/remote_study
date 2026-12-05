"use client";

import { useEffect, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { firebaseSignInAction } from "../actions";
import { getFirebaseAuth } from "./client";

/** Firebase error code → key of `auth.errors` / the login dictionary. Unknown codes become "generic". */
const ERROR_KEY: Record<string, string> = {
  "auth/invalid-credential": "invalidCredentials",
  "auth/invalid-login-credentials": "invalidCredentials",
  "auth/wrong-password": "invalidCredentials",
  "auth/user-not-found": "invalidCredentials",
  "auth/user-disabled": "suspended",
  "auth/email-already-in-use": "exists",
  "auth/weak-password": "passwordShort",
  "auth/invalid-email": "invalidEmail",
  "auth/too-many-requests": "tooMany",
  "auth/network-request-failed": "network",
  "auth/popup-blocked": "popupBlocked",
};
/** The person closed the Google window — not an error worth showing. */
const SILENT = new Set(["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"]);

export const errorCode = (err: unknown) => (typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "");

/**
 * Shared plumbing of the Firebase forms: busy state, error translation and the hand-off of a fresh
 * ID token to the server (`firebaseSignInAction`), which verifies it and starts the real session.
 */
export function useFirebaseFlow(config: FirebaseWebConfig, next?: string) {
  const { t, locale } = useI18n();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Warm the SDK up so the Google popup opens inside the click's user-activation window.
  useEffect(() => {
    getFirebaseAuth(config, locale).catch(() => {});
  }, [config, locale]);

  const errors = t.auth.errors as Record<string, string>;
  const errorText =
    error === null
      ? null
      : error === "invalidCredentials"
        ? t.auth.login.invalid
        : error === "suspended"
          ? t.auth.login.suspended
          : error === "exists"
            ? t.auth.register.exists
            : (errors[error] ?? t.auth.errors.generic);

  /** Runs a Firebase job; a thrown Firebase error becomes `error`, the Google-popup-closed case is ignored. */
  const run = (job: () => Promise<void>, onError?: (code: string) => boolean) => {
    setError(null);
    setBusy(true);
    startTransition(async () => {
      try {
        await job();
      } catch (err) {
        const code = errorCode(err);
        if (SILENT.has(code) || onError?.(code)) return;
        setError(ERROR_KEY[code] ?? "generic");
      } finally {
        setBusy(false);
      }
    });
  };

  /** On success the server redirects, so this only returns when something went wrong. */
  const finish = async (idToken: string, extra?: { role?: "student" | "teacher"; name?: string }) => {
    const res = await firebaseSignInAction({ locale, next, idToken, ...extra });
    if (!res.ok) setError(res.error);
  };

  return { t, locale, run, finish, error, setError, errorText, loading: busy || pending };
}
