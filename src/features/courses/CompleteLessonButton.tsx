"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { fmt } from "@/lib/i18n";
import { completeLessonAction } from "./lesson-actions";

/**
 * "I finished this lesson": moves the student to the next one and updates progress, streak and the teacher's numbers.
 * It opens after about half the lesson's length (the server enforces it; the screen only counts down so the button is
 * never a surprise): a tap-through of the whole course in a minute would make every number a lie.
 */
export function CompleteLessonButton({ courseId, lessonId, waitMin = 0, className }: { courseId: string; lessonId: string; waitMin?: number; className?: string }) {
  const { t, locale } = useI18n();
  const c = t.student.course;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(waitMin);

  // The server said how long is left when the page was drawn; count down from there, one minute at a time.
  useEffect(() => {
    setLeft(waitMin);
    if (waitMin <= 0) return;
    const id = setInterval(() => setLeft((n) => (n > 0 ? n - 1 : 0)), 60_000);
    return () => clearInterval(id);
  }, [waitMin, lessonId]);

  const waiting = left > 0;
  return (
    <>
      <Button
        className={className}
        disabled={pending || waiting}
        onClick={() =>
          start(async () => {
            const res = await completeLessonAction(courseId, lessonId, locale);
            if (res.ok) setError(null);
            else if (res.error === "tooFast") {
              setLeft(1); // the clock on the phone ran ahead of the server's: wait a little more
              setError(c.tooFast);
            } else setError(t.auth.errors.generic);
          })
        }
      >
        <CircleCheck className="size-4" aria-hidden="true" />
        {waiting ? fmt(c.markDoneIn, { n: left }) : c.markDone}
      </Button>
      {waiting && <p className="mt-2 text-xs text-muted">{c.watchFirst}</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs text-[var(--st-bad-fg)]">
          {error}
        </p>
      )}
    </>
  );
}
