"use client";

import { useI18n } from "@/components/layout/Providers";

/** Turns an action's error code into text: the senior area's own codes first, then the common ones. */
export function useTeamError() {
  const { t } = useI18n();
  const own = t.senior.errors as Record<string, string>;
  const common = t.auth.errors as Record<string, string>;
  return (code: string | undefined) => (code ? (own[code] ?? common[code] ?? common.generic!) : common.generic!);
}
