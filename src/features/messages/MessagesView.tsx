import { ArrowLeft, MessageSquare, Search } from "lucide-react";
import Link from "@/components/ui/Link";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import { dayKey, formatDate, formatRelative, formatTime, todayKey } from "@/lib/date";
import { getDictionary } from "@/lib/i18n";
import { listConversations } from "@/server/dal/messages.dal";
import type { Locale } from "@/types";
import { MessageThread } from "./MessageThread";

/** Two-pane inbox shared by students and instructors. State lives in the URL (?c=, ?q=, ?tab=). */
export async function MessagesView({
  locale,
  basePath,
  searchParams,
  courseHref,
}: {
  locale: Locale;
  basePath: string;
  searchParams: Record<string, string | undefined>;
  courseHref: (courseId: string) => string;
}) {
  const t = getDictionary(locale);
  const q = searchParams.q?.trim() || undefined;
  const tab = searchParams.tab === "unread" ? "unread" : "all";
  const all = await listConversations(q, searchParams.c);
  const list = tab === "unread" ? all.filter((c) => c.unread > 0) : all;
  const active = all.find((c) => c.id === searchParams.c);
  const unreadTotal = all.reduce((n, c) => n + c.unread, 0);

  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q, tab: tab === "all" ? undefined : tab, c: active?.id, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  const today = todayKey();
  const stamp = (iso: string) => (dayKey(new Date(iso)) === today ? formatTime(iso, locale) : `${formatDate(iso, locale, { month: "short", day: "numeric" })}, ${formatTime(iso, locale)}`);

  return (
    <RimCard pad="none" className="grid h-[calc(100dvh-13rem)] min-h-[32rem] overflow-hidden lg:grid-cols-[22rem_minmax(0,1fr)]">
      <section aria-label={t.nav.items.messages} className={cn("flex min-h-0 flex-col border-line/70 lg:border-e", active && "hidden lg:flex")}>
        <div className="space-y-3 border-b border-line/70 p-4">
          <form method="get" action={basePath} role="search" className="relative">
            {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
            <label htmlFor="conv-q" className="sr-only">
              {t.messages.search}
            </label>
            <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              id="conv-q"
              name="q"
              type="search"
              defaultValue={q ?? ""}
              placeholder={t.messages.search}
              className="h-10 w-full rounded-xl bg-field ps-10 pe-3 text-sm text-ink outline-none ring-1 ring-inset ring-line placeholder:text-muted focus:ring-2 focus:ring-brand"
            />
          </form>
          <div className="flex gap-1 rounded-xl bg-raised p-1" role="group" aria-label={t.nav.items.messages}>
            {(["all", "unread"] as const).map((k) => (
              <Link
                key={k}
                href={href({ tab: k === "all" ? undefined : k, c: undefined })}
                aria-current={tab === k ? "true" : undefined}
                className={cn("flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-semibold transition", tab === k ? "bg-surface text-brand-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink")}
              >
                {t.messages.tabs[k]}
                {k === "unread" && unreadTotal > 0 && <span className="ms-1.5 rounded-full bg-brand px-1.5 py-0.5 text-[10px] text-[var(--on-primary)]">{unreadTotal}</span>}
              </Link>
            ))}
          </div>
        </div>
        <ul className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          {list.length === 0 && <li className="p-8 text-center text-sm text-muted">{t.messages.empty}</li>}
          {list.map((c) => (
            <li key={c.id}>
              <Link
                href={href({ c: c.id })}
                aria-current={c.id === active?.id ? "true" : undefined}
                className={cn("flex gap-3 border-b border-line/50 px-4 py-3.5 transition hover:bg-raised/70", c.id === active?.id && "bg-brand-dim/60")}
              >
                <Avatar src={c.other.avatar} name={c.other.name} hue={c.other.hue} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate text-sm text-ink", c.unread ? "font-bold" : "font-semibold")}>{c.other.name}</span>
                    <span className="shrink-0 text-[11px] text-muted">{formatRelative(c.lastAt, locale)}</span>
                  </span>
                  <span className="block truncate text-xs text-brand-ink">{c.course.title}</span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className={cn("block flex-1 truncate text-xs", c.unread ? "font-medium text-ink" : "text-muted")}>{c.preview}</span>
                    {c.unread > 0 && (
                      <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-[var(--on-primary)]">
                        {c.unread}
                        <span className="sr-only"> {t.messages.tabs.unread}</span>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={cn("flex min-h-0 flex-col", !active && "hidden lg:flex")} aria-label={active?.other.name ?? t.messages.select}>
        {active ? (
          <>
            <header className="flex items-center gap-3 border-b border-line/70 p-4">
              <Link href={href({ c: undefined })} aria-label={t.common.back} className="inline-flex size-9 items-center justify-center rounded-xl text-ink-2 hover:bg-raised lg:hidden">
                <ArrowLeft className="size-4 flip-rtl" />
              </Link>
              <Avatar src={active.other.avatar} name={active.other.name} hue={active.other.hue} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{active.other.name}</p>
                <Link href={courseHref(active.course.id)} className="block truncate text-xs text-brand-ink hover:underline">
                  {active.course.title}
                </Link>
              </div>
            </header>
            <MessageThread
              key={active.id}
              conversationId={active.id}
              unread={active.unread}
              messages={active.messages.map((m) => ({ id: m.id, mine: m.mine, text: m.text, time: stamp(m.sentAt) }))}
            />
          </>
        ) : (
          <EmptyState icon={<MessageSquare />} title={t.messages.select} />
        )}
      </section>
    </RimCard>
  );
}
