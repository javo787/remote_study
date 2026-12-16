"use client";

import { CircleCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { completeLessonAction } from "./lesson-actions";

/** "I finished this lesson": moves the student to the next one and updates progress, streak and the teacher's numbers. */
export function CompleteLessonButton({ courseId, lessonId, className }: { courseId: string; lessonId: string; className?: string }) {
  const { t, locale } = useI18n();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        className={className}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await completeLessonAction(courseId, lessonId, locale);
            setFailed(!res.ok);
          })
        }
      >
        <CircleCheck className="size-4" aria-hidden="true" />
        {t.student.course.markDone}
      </Button>
      {failed && (
        <p role="alert" className="mt-2 text-xs text-[var(--st-bad-fg)]">
          {t.auth.errors.generic}
        </p>
      )}
    </>
  );
}
