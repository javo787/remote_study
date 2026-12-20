"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/i18n";
import type { AttendanceSheetDto, AttendanceStatus } from "@/server/dal/attendance.dal";
import { saveAttendanceAction } from "./actions";

interface Mark {
  status?: AttendanceStatus;
  remark: string;
}
type Marks = Record<string, Mark>;

const TONE = {
  present: "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]",
  late: "bg-[var(--st-warn-bg)] text-[var(--st-warn-fg)]",
  excused: "bg-[var(--st-info-bg)] text-[var(--st-info-fg)]",
  absent: "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]",
} as const;

const same = (a: Mark | undefined, b: Mark | undefined) => a?.status === b?.status && (a?.remark ?? "") === (b?.remark ?? "");

/**
 * The class register of one lesson. Built for a room with a weak connection: tapping only changes the screen,
 * one button saves just what changed, and a failed save leaves everything on the screen for another try.
 * Present and absent are one tap; "late", "excused" and a note are under "More", so the common case stays fast.
 */
export function AttendanceSheet({ sheet, savedAt, openMin }: { sheet: AttendanceSheetDto; savedAt: string | null; openMin: number }) {
  const { t, locale } = useI18n();
  const a = t.mentor.attendance;
  const [saved, setSaved] = useState<Marks>(() => Object.fromEntries(sheet.students.map((s) => [s.id, { status: s.status, remark: s.remark ?? "" }])));
  const [marks, setMarks] = useState<Marks>(saved);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [time, setTime] = useState<string | null>(savedAt);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const readOnly = sheet.locked !== null;

  const changes = useMemo(
    () => sheet.students.flatMap((s) => (marks[s.id]?.status && !same(marks[s.id], saved[s.id]) ? [{ studentId: s.id, status: marks[s.id]!.status!, remark: marks[s.id]!.remark.trim() }] : [])),
    [sheet.students, marks, saved],
  );
  const count = (...list: AttendanceStatus[]) => sheet.students.filter((s) => list.includes(marks[s.id]?.status as AttendanceStatus)).length;
  const present = count("present", "late");
  const absent = count("absent");
  const excused = count("excused");
  const left = sheet.students.length - present - absent - excused;

  useEffect(() => {
    if (!changes.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changes.length]);

  const set = (id: string, patch: Partial<Mark>) => {
    setError(null);
    setMarks((m) => ({ ...m, [id]: { ...m[id], remark: m[id]?.remark ?? "", ...patch } }));
  };
  const markRest = () => setMarks((m) => Object.fromEntries(sheet.students.map((s) => [s.id, { remark: m[s.id]?.remark ?? "", status: m[s.id]?.status ?? ("present" as const) }])));

  const save = () =>
    start(async () => {
      setError(null);
      const sent = changes;
      const res = await saveAttendanceAction(locale, sheet.session.id, sent.map((c) => ({ studentId: c.studentId, status: c.status, ...(c.remark ? { remark: c.remark } : {}) })));
      if (res.ok) {
        setSaved((prev) => ({ ...prev, ...Object.fromEntries(sent.map((c) => [c.studentId, { status: c.status, remark: c.remark }])) }));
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
          {excused > 0 && <span className="font-normal text-muted"> · {fmt(a.excusedN, { n: excused })}</span>}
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
            const m = marks[s.id];
            const status = m?.status;
            const extra = status === "late" || status === "excused";
            const expanded = open[s.id] || extra || !!m?.remark;
            return (
              <li key={s.id} className="rounded-2xl bg-raised p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={s.name} hue={s.hue} size="md" />
                    <div className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-ink">{s.name}</span>
                      {extra && <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-semibold", TONE[status])}>{a[status]}</span>}
                    </div>
                  </div>
                  <div role="group" aria-label={s.name} className="flex shrink-0 gap-1.5">
                    <Toggle on={status === "present"} tone="present" disabled={readOnly || pending} onClick={() => set(s.id, { status: "present" })} label={a.present}>
                      <Check className="size-4" aria-hidden="true" />
                    </Toggle>
                    <Toggle on={status === "absent"} tone="absent" disabled={readOnly || pending} onClick={() => set(s.id, { status: "absent" })} label={a.absent}>
                      <X className="size-4" aria-hidden="true" />
                    </Toggle>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-label={a.more}
                      onClick={() => setOpen((o) => ({ ...o, [s.id]: !expanded }))}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface text-ink-2 transition hover:border-ink-2"
                    >
                      <ChevronDown className={cn("size-4 transition", expanded && "rotate-180")} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {expanded && (
                  <div className="mt-3 space-y-2.5 border-t border-line pt-3">
                    <div role="group" aria-label={a.more} className="flex flex-wrap gap-1.5">
                      <Toggle on={status === "late"} tone="late" disabled={readOnly || pending} onClick={() => set(s.id, { status: "late" })} label={a.late} />
                      <Toggle on={status === "excused"} tone="excused" disabled={readOnly || pending} onClick={() => set(s.id, { status: "excused" })} label={a.excused} />
                    </div>
                    <Input aria-label={a.remark} placeholder={a.remark} maxLength={200} disabled={readOnly || pending} value={m?.remark ?? ""} onChange={(e) => set(s.id, { remark: e.target.value })} />
                  </div>
                )}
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

function Toggle({ on, tone, label, disabled, onClick, children }: { on: boolean; tone: keyof typeof TONE; label: string; disabled: boolean; onClick: () => void; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition disabled:cursor-not-allowed",
        on ? `border-transparent ${TONE[tone]}` : "border-line bg-surface text-ink-2",
        !on && !disabled && "hover:border-ink-2",
        disabled && !on && "opacity-60",
      )}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}
