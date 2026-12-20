import { Check, X } from "lucide-react";
import { notFound } from "next/navigation";
import { Badge, type Tone } from "@/components/ui/Badge";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import type { ReviewQuestion } from "@/server/dal/tests.dal";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import type { ReactNode } from "react";

/** For pages: somebody else's or a missing test is simply "not found". */
export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}

export const STATUS_TONES: Record<string, Tone> = {
  draft: "neutral",
  published: "info",
  closed: "neutral",
  notStarted: "neutral",
  open: "info",
  inProgress: "info",
  finished: "ok",
  stopped: "bad",
};

export function ResultBadge({ t, percent, passed, pending }: { t: Dictionary["tests"]["results"]; percent: number | null; passed: boolean | null; pending: boolean }) {
  if (pending) return <Badge tone="warn">{t.waiting}</Badge>;
  if (percent === null) return <span className="text-muted">–</span>;
  return (
    <Badge tone={passed === null ? "neutral" : passed ? "ok" : "bad"}>
      {percent}%{passed !== null && ` · ${passed ? t.passed : t.failed}`}
    </Badge>
  );
}

/** The questions of one attempt with what was answered; right answers appear only if the server sent them. */
export function AnswerList({ t, questions, grading }: { t: Dictionary["tests"]["results"]; questions: ReviewQuestion[]; grading?: (q: ReviewQuestion) => ReactNode }) {
  return (
    <ol className="space-y-4">
      {questions.map((q, i) => (
        <RimCard as="li" key={q.id} className="motion-safe:animate-rise-in" style={{ animationDelay: `${Math.min(i, 6) * 80}ms` }}>
          <p className="whitespace-pre-wrap break-words font-medium text-ink">
            {i + 1}. {q.text}
          </p>
          {q.kind === "choice" ? (
            <ul className="mt-3 space-y-1.5">
              {q.options.map((option, j) => {
                const right = q.correct === j;
                const chosen = q.chosen === j;
                return (
                  <li key={j} className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-sm", right ? "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]" : chosen && q.correct !== undefined ? "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]" : chosen ? "bg-raised text-ink" : "text-muted")}>
                    <span className="mt-0.5 w-4 shrink-0" aria-hidden="true">{right ? <Check className="size-4 motion-safe:animate-icon-drop" style={{ animationDelay: `${Math.min(i, 6) * 80 + 300}ms` }} /> : chosen ? <X className="size-4" /> : null}</span>
                    <span className="min-w-0 flex-1 break-words">{option}</span>
                    {(chosen || right) && <span className="shrink-0 text-xs font-semibold">{[chosen && t.chosen, right && t.rightOption].filter(Boolean).join(", ")}</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-3 space-y-2 text-sm">
              <p className="whitespace-pre-wrap break-words rounded-xl bg-raised px-3 py-2 text-ink">{q.answer?.trim() ? q.answer : t.noAnswer}</p>
              {q.reference && (
                <p className="whitespace-pre-wrap break-words text-muted">
                  <span className="font-semibold">{t.reference}:</span> {q.reference}
                </p>
              )}
              {!grading && q.points !== undefined && <Badge tone={q.points === 1 ? "ok" : q.points === 0 ? "bad" : "warn"}>{q.points === 1 ? t.full : q.points === 0 ? t.zero : t.half}</Badge>}
              {!grading && q.comment && <p className="text-ink-2">{q.comment}</p>}
              {grading?.(q)}
            </div>
          )}
        </RimCard>
      ))}
    </ol>
  );
}
