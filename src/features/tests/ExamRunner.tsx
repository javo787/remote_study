"use client";

import { LayoutGrid, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import type { GuardReason } from "@/lib/exam/guard";
import { LIMITS } from "@/lib/exam/limits";
import { AnswerSaver, type SaveState } from "@/lib/exam/saver";
import { fmt } from "@/lib/i18n";
import type { OpenedAttempt } from "@/server/dal/tests.dal";
import { ExamShield, ExamWatermark } from "./ExamShield";
import { useProctoring } from "./useProctoring";

type Running = Extract<OpenedAttempt, { finished: false }>;

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The screen of a running test. It only collects answers: the server holds the right ones, the clock and the
 * violation log, and works out the score.
 */
export function ExamRunner({ attemptId, title, watermark }: { attemptId: string; title: string; watermark: string }) {
  const { t } = useI18n();
  const r = t.tests.runner;
  const router = useRouter();

  const [data, setData] = useState<Running | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadRound, setLoadRound] = useState(0);
  /** question id → shown option position (as text) or typed answer. */
  const [values, setValues] = useState<Record<string, string>>({});
  const valuesRef = useRef<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [dialog, setDialog] = useState<"navigator" | "confirm" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [sending, setSending] = useState(false);
  const saverRef = useRef<AnswerSaver | null>(null);
  const sendingRef = useRef(false);
  const violationsRef = useRef(0);

  const post = useCallback(
    async <T,>(body: object): Promise<T> => {
      const payload = JSON.stringify(body);
      const res = await fetch(`/api/tests/attempts/${attemptId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        // Lets a save outlive the page. Browsers refuse keepalive above 64 KB, so long answers go without it.
        keepalive: payload.length < 8_000,
        signal: AbortSignal.timeout?.(20_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    },
    [attemptId],
  );

  /** The server says the attempt is over: show the result page (the same URL renders it). */
  const leave = useCallback(() => {
    saverRef.current?.pause();
    setEnded(true);
    router.refresh();
  }, [router]);

  const toWire = useCallback((questions: Running["questions"], source: Record<string, string>) => {
    const out: Record<string, number | string> = {};
    for (const q of questions) {
      const value = source[q.id];
      if (value !== undefined) out[q.id] = q.kind === "choice" ? Number(value) : value;
    }
    return out;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadFailed(false);
    post<OpenedAttempt>({ op: "open" })
      .then((opened) => {
        if (cancelled) return;
        if (opened.finished) return leave();
        const initial: Record<string, string> = { ...opened.texts };
        for (const [id, position] of Object.entries(opened.answers)) initial[id] = String(position);
        valuesRef.current = initial;
        setValues(initial);
        violationsRef.current = opened.violations;
        const saver = new AnswerSaver({
          write: async (questionId, value) => {
            const res = await post<{ finished: boolean }>({ op: "save", values: toWire(opened.questions, { [questionId]: value }) });
            if (res.finished) leave();
          },
          onState: setSaveState,
        });
        saver.seed(initial);
        saverRef.current?.dispose();
        saverRef.current = saver;
        setDeadline(Date.now() + opened.remainingMs);
        setData(opened);
        void post({ op: "seen" }).catch(() => {});
        if (opened.violations > 0) setNotice(fmt(r.warning, { count: opened.violations, max: opened.maxViolations }));
      })
      .catch(() => !cancelled && setLoadFailed(true));
    return () => {
      cancelled = true;
    };
    // The texts only change with the language, which must not reopen the attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId, loadRound]);

  useEffect(() => () => saverRef.current?.dispose(), []);

  const submit = useCallback(async () => {
    if (!data || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setDialog(null);
    saverRef.current?.pause();
    try {
      await post({ op: "submit", values: toWire(data.questions, valuesRef.current) });
      leave();
    } catch {
      saverRef.current?.resume();
      setNotice(r.submitFailed);
      sendingRef.current = false;
      setSending(false);
    }
  }, [data, post, toWire, leave, r.submitFailed]);

  useEffect(() => {
    if (deadline === null || ended) return;
    let lastTry = 0;
    const tick = () => {
      const left = deadline - Date.now();
      setTimeLeft(left);
      // Time is up: send, and keep trying while offline (the server closes the attempt by itself anyway).
      if (left <= 0 && Date.now() - lastTry > 5000) {
        lastTry = Date.now();
        void submit();
      }
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [deadline, ended, submit]);

  /** A violation must reach the server even on a bad connection, so it is retried until it does. */
  const report = useCallback(
    async (reason: GuardReason) => {
      // The same key on every retry: a lost response does not count the violation twice.
      const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      // What was typed goes first, in case this violation is the one that stops the test.
      await saverRef.current?.flush();
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await post<{ count: number; finished: boolean }>({ op: "violation", reason, key });
          if (res.finished) leave();
          return;
        } catch {
          await wait(Math.min(2000 * 2 ** attempt, 15_000));
        }
      }
    },
    [post, leave],
  );

  const onViolation = useCallback(
    (reason: GuardReason) => {
      if (!data) return;
      violationsRef.current += 1;
      setNotice(fmt(r.warning, { count: violationsRef.current, max: data.maxViolations }));
      // At the limit the questions go away at once, whether or not the server has answered yet.
      if (violationsRef.current >= data.maxViolations) setEnded(true);
      void report(reason);
    },
    [data, r.warning, report],
  );
  const onBlocked = useCallback(() => setNotice(r.copyBlocked), [r.copyBlocked]);

  const proctored = !!data?.proctored && !ended;
  const guard = useProctoring({ active: proctored, onViolation, onBlocked });

  useEffect(() => {
    if (!data || ended) return;
    const flush = () => void saverRef.current?.flush();
    const retry = () => saverRef.current?.retryNow();
    const warn = (event: BeforeUnloadEvent) => {
      flush();
      event.preventDefault();
      event.returnValue = "";
    };
    const hidden = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", flush);
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [data, ended]);

  const answer = (id: string, value: string, now: boolean) => {
    valuesRef.current = { ...valuesRef.current, [id]: value };
    setValues(valuesRef.current);
    saverRef.current?.change(id, value);
    if (now) void saverRef.current?.flush();
  };
  const goTo = (next: number) => {
    void saverRef.current?.flush();
    setIndex(next);
    setDialog(null);
  };

  if (!data || ended) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <p role="status" className="text-sm text-muted">{loadFailed ? r.loadFailed : ended ? t.common.loading : r.loading}</p>
        {loadFailed && <Button onClick={() => setLoadRound((n) => n + 1)}>{r.retry}</Button>}
      </div>
    );
  }

  const total = data.questions.length;
  const q = data.questions[index]!;
  const done = (id: string) => (values[id] ?? "").trim() !== "";
  const answered = data.questions.filter((x) => done(x.id)).length;
  const last = index === total - 1;

  return (
    <>
      <div className="fixed inset-0 z-50 flex select-none flex-col bg-background text-ink [-webkit-touch-callout:none] print:hidden" style={{ visibility: guard.covered ? "hidden" : undefined }}>
        <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="text-xs text-muted">
              {fmt(r.counter, { current: index + 1, total })}
              <span role="status" className={cn("ms-2", saveState === "offline" ? "text-[var(--st-bad-fg)]" : "text-muted")}>· {r[saveState]}</span>
            </p>
          </div>
          <p className={cn("text-xl font-bold tabular-nums", timeLeft !== null && timeLeft <= 60_000 && "text-[var(--st-bad-fg)]")}>{timeLeft === null ? "--:--" : clock(timeLeft)}</p>
        </header>
        <div className="h-1 bg-line">
          <div className="h-full bg-brand transition-all" style={{ width: `${(answered / total) * 100}%` }} />
        </div>
        {notice && (
          <button type="button" role="alert" onClick={() => setNotice(null)} className="flex items-center justify-center gap-2 bg-[var(--st-warn-bg)] px-4 py-2 text-sm font-semibold text-[var(--st-warn-fg)]">
            {notice}
            <X className="size-4" aria-hidden="true" />
          </button>
        )}

        <div className="scroll-thin flex-1 overflow-y-auto px-4 py-6">
          <RimCard className="mx-auto max-w-2xl">
            <h1 id="exam-question" className="whitespace-pre-wrap break-words text-lg font-medium leading-relaxed">{q.text}</h1>
            {q.kind === "open" ? (
              <Textarea
                key={q.id}
                className="mt-5 min-h-48 select-text text-base"
                aria-labelledby="exam-question"
                placeholder={r.openHint}
                maxLength={LIMITS.answer}
                value={values[q.id] ?? ""}
                onChange={(e) => answer(q.id, e.target.value, false)}
              />
            ) : (
              <fieldset className="mt-5 space-y-3" aria-labelledby="exam-question">
                {q.options.map((option, i) => {
                  const picked = values[q.id] === String(i);
                  return (
                    <label key={i} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl p-3 ring-1 ring-inset transition focus-within:ring-2 focus-within:ring-brand", picked ? "bg-brand-dim ring-2 ring-brand" : "ring-line hover:bg-raised")}>
                      <input type="radio" name={q.id} className="sr-only" checked={picked} onChange={() => answer(q.id, String(i), true)} />
                      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold", picked ? "bg-brand text-[var(--on-primary)]" : "bg-raised text-muted")}>{String.fromCharCode(65 + i)}</span>
                      <span className="min-w-0 flex-1 break-words">{option}</span>
                    </label>
                  );
                })}
              </fieldset>
            )}
          </RimCard>
        </div>

        <footer className="border-t border-line bg-surface px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <Button variant="outline" className="flex-1" disabled={index === 0} onClick={() => goTo(index - 1)}>{r.prev}</Button>
            <Button variant="outline" size="icon" aria-label={r.navigator} onClick={() => setDialog("navigator")}><LayoutGrid className="size-4" /></Button>
            <Button className="flex-1" disabled={sending} onClick={() => (last ? setDialog("confirm") : goTo(index + 1))}>{last ? r.finish : r.next}</Button>
          </div>
        </footer>

        {dialog && (
          <div className="absolute inset-0 z-10 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={() => setDialog(null)}>
            <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-t-3xl bg-surface p-6 shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-lg font-semibold">{dialog === "confirm" ? r.confirmTitle : r.navigator}</h2>
              <p className="mt-1 text-sm text-muted">{fmt(r.confirmBody, { answered, total })}</p>
              {dialog === "navigator" && (
                <div className="scroll-thin mt-4 grid max-h-[45vh] grid-cols-6 gap-2 overflow-y-auto p-1">
                  {data.questions.map((x, i) => (
                    <button
                      key={x.id}
                      type="button"
                      onClick={() => goTo(i)}
                      aria-current={i === index ? "step" : undefined}
                      className={cn("flex aspect-square items-center justify-center text-sm font-semibold", x.kind === "open" ? "rounded-lg" : "rounded-full", i === index ? "ring-2 ring-brand" : "ring-1 ring-line", done(x.id) && "bg-brand text-[var(--on-primary)]")}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-5 flex flex-col gap-2">
                <Button disabled={sending} onClick={() => (dialog === "confirm" ? void submit() : setDialog("confirm"))}>{r.finish}</Button>
                <Button variant="ghost" onClick={() => setDialog(null)}>{r.keep}</Button>
              </div>
            </div>
          </div>
        )}
      </div>
      {data.proctored && <ExamWatermark text={watermark} />}
      {guard.covered && <ExamShield t={t.tests.guard} reason={guard.reason} onResume={guard.recheck} />}
    </>
  );
}
