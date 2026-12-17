"use client";

import { useCallback } from "react";
import { useI18n } from "@/components/layout/Providers";
import { fmt } from "@/lib/i18n";

/** An error code of a library action → a sentence in the user's language. */
export function useLibraryError() {
  const { t } = useI18n();
  return useCallback(
    (code: string, vars: Record<string, string> = {}) => {
      const errors = t.library.errors;
      return fmt(Object.hasOwn(errors, code) ? errors[code as keyof typeof errors] : errors.generic, vars);
    },
    [t],
  );
}
