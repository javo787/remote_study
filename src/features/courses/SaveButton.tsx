"use client";

import { Bookmark } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { cn } from "@/lib/cn";
import { toggleSavedAction } from "./save-action";

/** Bookmark toggle. Flips instantly (optimistic) and rolls back if the server refuses. */
export function SaveButton({ courseId, initialSaved, className }: { courseId: string; initialSaved: boolean; className?: string }) {
  const { t, locale } = useI18n();
  const [confirmed, setConfirmed] = useState(initialSaved);
  const [saved, setSaved] = useOptimistic(confirmed);
  const [pending, start] = useTransition();

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={t.topbar.saved}
      title={t.topbar.saved}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setSaved(!confirmed);
          const res = await toggleSavedAction(courseId, locale);
          if (res.ok && res.data) setConfirmed(res.data.saved);
        })
      }
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-full bg-white/90 text-[#1f2937] shadow-sm backdrop-blur transition hover:scale-105 hover:text-brand disabled:opacity-70",
        saved && "text-brand",
        className,
      )}
    >
      <Bookmark className={cn("size-[18px]", saved && "fill-current")} aria-hidden="true" />
    </button>
  );
}
