"use client";

import { AlarmClock, Bell, CalendarClock, CalendarX2, CircleCheck, CircleX, ClipboardList, FileCheck2, Flame, Layers, Library, MessageSquare, PlayCircle, UserCheck, UserPlus, UserX } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/layout/Providers";
import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";
import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { withLocale } from "@/lib/i18n";
import { renderNotification } from "@/lib/notifications";
import type { NotificationDto } from "@/server/dal/notifications.dal";
import { markNotificationsReadAction } from "./actions";
import { listenForeground, syncPush } from "./push";

const ICON: Record<NotificationDto["kind"], ReactNode> = {
  message: <MessageSquare />,
  "course-approved": <CircleCheck />,
  "course-rejected": <CircleX />,
  "session-new": <CalendarClock />,
  "session-cancelled": <CalendarX2 />,
  "session-reminder": <AlarmClock />,
  "assignment-new": <ClipboardList />,
  "assignment-due": <AlarmClock />,
  "test-new": <FileCheck2 />,
  "student-joined": <UserPlus />,
  "attendance-absent": <UserX />,
  "mentor-assigned": <UserCheck />,
  "teacher-approved": <UserCheck />,
  "teacher-rejected": <CircleX />,
  "work-graded": <CircleCheck />,
  "work-returned": <ClipboardList />,
  "class-absences": <CircleX />,
  "nudge-idle": <PlayCircle />,
  "material-new": <Library />,
  "deck-new": <Layers />,
  "cards-remind": <Layers />,
  "cards-streak": <Flame />,
};

const POLL_MS = 60_000;

function ago(iso: string, locale: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (mins < 60) return rtf.format(-Math.max(mins, 0), "minute");
  if (mins < 60 * 24) return rtf.format(-Math.round(mins / 60), "hour");
  return rtf.format(-Math.round(mins / (60 * 24)), "day");
}

/** Top-bar bell: unread badge from the server, list fetched when opened, refreshed by polling and foreground push. */
export function NotificationBell({
  userId,
  initialUnread,
  firebase,
  className,
}: {
  userId: string;
  initialUnread: number;
  firebase: FirebaseWebConfig | null;
  className: string;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<NotificationDto[] | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { items: NotificationDto[]; unread: number };
      setItems(data.items);
      setUnread(data.unread);
    } catch {
      // offline — keep what we have
    }
  }, []);

  // Poll while the tab is visible, and catch up when it regains focus.
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void refresh();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  // Web Push: keep this browser's token fresh and refresh the bell when a push lands in an open tab.
  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    syncPush(firebase, locale, userId).catch(() => {});
    listenForeground(firebase, userId, () => void refresh())
      .then((unsub) => (cancelled ? unsub() : (stop = unsub)))
      .catch(() => {});
    return () => {
      cancelled = true;
      stop();
    };
  }, [firebase, locale, userId, refresh]);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, refresh]);

  const markAll = async () => {
    setItems((list) => list?.map((n) => ({ ...n, read: true })) ?? null);
    setUnread(0);
    await markNotificationsReadAction().catch(() => {});
  };
  const markOne = (n: NotificationDto) => {
    setOpen(false);
    if (n.read) return;
    setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
    setUnread((u) => Math.max(0, u - 1));
    void markNotificationsReadAction([n.id]).catch(() => {});
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className={className}
        aria-label={t.topbar.notifications}
        title={t.topbar.notifications}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell />
        {unread > 0 && (
          <span className="absolute -end-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-[var(--on-primary)]">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={t.notifications.title}
          className="absolute end-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl bg-surface shadow-soft ring-1 ring-line"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line/70 px-4 py-3">
            <p className="text-sm font-semibold text-ink">{t.notifications.title}</p>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="text-xs font-semibold text-brand-ink hover:underline">
                {t.notifications.markAll}
              </button>
            )}
          </div>
          <ul className="scroll-thin max-h-96 overflow-y-auto">
            {items === null ? (
              <li className="px-4 py-6 text-center text-sm text-muted">{t.common.loading}</li>
            ) : items.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-muted">{t.notifications.empty}</li>
            ) : (
              items.map((n) => {
                const { title, body } = renderNotification(t, n.kind, n.params);
                return (
                  <li key={n.id}>
                    <Link
                      href={withLocale(locale, n.url)}
                      onClick={() => markOne(n)}
                      className={cn("flex gap-3 px-4 py-3 transition hover:bg-raised", !n.read && "bg-brand-soft/50")}
                    >
                      <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-dim text-brand-ink [&>svg]:size-4" aria-hidden="true">
                        {ICON[n.kind]}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={cn("truncate text-sm text-ink", !n.read && "font-semibold")}>{title}</span>
                          <time dateTime={n.createdAt} className="shrink-0 text-[11px] text-muted">
                            {ago(n.createdAt, locale)}
                          </time>
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted">{body}</span>
                      </span>
                    </Link>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
