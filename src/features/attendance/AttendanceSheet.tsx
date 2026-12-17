"use client";

import { Check, X } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { RimCard } from "@/components/ui/RimCard";
import { fmt } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { AttendanceSheetDto, AttendanceStatus } from "@/server/dal/attendance.dal";
import { saveAttendanceAction } from "./actions";

type Marks = Record<string, AttendanceStatus | undefined>;

/**
 * The class register of one lesson. Built for a room with a weak connection: tapping only changes the screen,
 * one button saves just what changed, and a failed save leaves everything on the screen for another try.
 */
export function AttendanceSheet({ sheet, savedAt, openMin }: { sheet: AttendanceSheetDto; savedAt: string | null; openMin: number }) {
  const { t, locale } = useI18n();
  const a = t.mentor.attendance;
  const [saved, setSaved] = useState<Marks>(() => Object.fromEntries(sheet.students.map((s) => [s.id, s.status])));
  const [marks, setMarks] = useState<Marks>(saved);
  const [time, setTime] = useState<string | null>(savedAt);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const readOnly = sheet.locked !== null;

  const changes = useMemo(() => sheet.students.flatMap((s) => (marks[s.id] && marks[s.id] !== saved[s.id] ? [{ studentId: s.id, status: marks[s.id]! }] : [])), [sheet.students, marks, saved]);
  const present = sheet.students.filter((s) => marks[s.id] === "present").length;
  const absent = sheet.students.filter((s) => marks[s.id] === "absent").length;
  const left = sheet.students.length - present - absent;

  useEffect(() => {
    if (!changes.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changes.length]);

  const set = (id: string, status: AttendanceStatus) => {
    setError(null);
    setMarks((m) => ({ ...m, [id]: status }));
  };
  const markRest = () => setMarks((m) => Object.fromEntries(sheet.students.map((s) => [s.id, m[s.id] ?? "present"])));

  const save = () =>
    start(async () => {
      setError(null);
      const sent = changes;
      const res = await saveAttendanceAction(locale, sheet.session.id, sent);
      if (res.ok) {
        setSaved((prev) => ({ ...prev, ...Object.fromEntries(sent.map((c) => [c.studentId, c.status])) }));
        setTime(res.time);
      } else {
        setError(a.errors[res.error as keyof typeof a.errors] ?? a.errors.generic);
      }
    });

  const lockText = sheet.locked === "tooEarly" ? fmt(a.locked.tooEarly, { n: openMin }) : sheet.locked === "closed" ? a.locked.closed : sheet.locked === "cancelled" ? a.locked.cancelled : null;

  return (
    <div className="space-y-4 pb-24">
      {lockText && <Alert tone="info">{lockText}</Alert>}
      {error && <Alert tone="bad">{error}</Alert>}

      <RimCard className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink" aria-live="polite">
          {fmt(a.summary, { present, absent, left })}
        </p>
        {!readOnly && left > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={markRest}>
            {a.markRest}
          </Button>
        )}
      </RimCard>

      {sheet.students.length === 0 ? (
        <RimCard>
          <p className="text-sm text-muted">{a.noStudents}</p>
        </RimCard>
      ) : (
        <ul className="grid gap-2.5">
          <li><a className="text-sm underline" href={`${sheet.session.id}/parents`}>Подключить родителей (WhatsApp)</a></li>
          {sheet.students.map((s) => {
            const status = marks[s.id];
            return (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-raised p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={s.name} hue={s.hue} size="md" />
                  <span className="truncate text-[15px] font-semibold text-ink">{s.name}</span>
                </div>
                <div role="group" aria-label={s.name} className="flex shrink-0 gap-1.5">
                  <Toggle on={status === "present"} tone="ok" disabled={readOnly || pending} onClick={() => set(s.id, "present")} label={a.present}>
                    <Check className="size-4" aria-hidden="true" />
                  </Toggle>
                  <Toggle on={status === "absent"} tone="bad" disabled={readOnly || pending} onClick={() => set(s.id, "absent")} label={a.absent}>
                    <X className="size-4" aria-hidden="true" />
                  </Toggle>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}>
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm text-muted" aria-live="polite">
              {changes.length ? a.unsaved : time ? fmt(a.savedAt, { time }) : a.nothingYet}
            </p>
            <Button type="button" size="lg" disabled={pending || changes.length === 0} onClick={save}>
              {pending ? a.saving : changes.length ? fmt(a.saveN, { n: changes.length }) : a.save}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Toggle({ on, tone, label, disabled, onClick, children }: { on: boolean; tone: "ok" | "bad"; label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition disabled:cursor-not-allowed",
        on ? (tone === "ok" ? "border-transparent bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]" : "border-transparent bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]") : "border-line bg-surface text-ink-2",
        !on && !disabled && "hover:border-ink-2",
        disabled && !on && "opacity-60",
      )}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}
