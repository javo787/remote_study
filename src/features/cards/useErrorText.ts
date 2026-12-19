"use client";

import { useCallback } from "react";
import { useI18n } from "@/components/layout/Providers";

/** An error code of a cards action → a sentence in the user's language. */
export function useErrorText() {
  const { t } = useI18n();
  return useCallback(
    (code: string) => t.cards.errors[code as keyof typeof t.cards.errors] ?? t.auth.errors[code as keyof typeof t.auth.errors] ?? t.auth.errors.generic,
    [t],
  );
}
