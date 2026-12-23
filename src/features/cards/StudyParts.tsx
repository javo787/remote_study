"use client";

import { Check, CloudOff, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Badge, type Tone } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/i18n";
import type { Counts, QueueKind } from "@/lib/srs/types";
import type { Snapshot } from "./offline/controller";

/** Whether the work is safe, on its way, or waiting for a connection: the one thing a student on a bad network wants to know. */
export function SyncChip({ snapshot }: { snapshot: Pick<Snapshot, "online" | "syncing" | "pending"> }) {
  const { t } = useI18n();
  const s = t.cards.study.sync;
  const { online, syncing, pending } = snapshot;

  let tone: Tone = "ok";
  let label = s.saved;
  let icon: ReactNode = <Check className="size-3.5" aria-hidden="true" />;
  if (!online) {
    tone = "warn";
    label = pending ? fmt(s.offlineSaved, { n: pending }) : s.offline;
    icon = <CloudOff className="size-3.5" aria-hidden="true" />;
  } else if (syncing) {
    tone = "info";
    label = s.sending;
    icon = <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />;
  } else if (pending > 0) {
    tone = "info";
    label = fmt(s.waiting, { n: pending });
    icon = null;
  }
  return (
    <span role="status" aria-live="polite">
      <Badge tone={tone}>
        {icon}
        {label}
      </Badge>
    </span>
  );
}

const KIND_COLOR: Record<QueueKind, string> = { new: "text-[var(--info)]", learning: "text-[var(--bad)]", review: "text-[var(--ok)]" };

/** What is left, the way Anki shows it: new, learning, to review. The kind of the card on the screen is underlined. */
export function KindCounts({ counts, current }: { counts: Counts; current?: QueueKind }) {
  const { t } = useI18n();
  return (
    <ul className="flex items-center justify-center gap-6 text-sm font-semibold tabular-nums">
      {(["new", "learning", "review"] as const).map((kind) => (
        <li key={kind} className={cn("flex items-baseline gap-1.5", KIND_COLOR[kind], current === kind && "underline decoration-2 underline-offset-[6px]")}>
          <span>{counts[kind]}</span>
          <span className="text-xs font-medium text-muted">{t.cards.kinds[kind]}</span>
        </li>
      ))}
    </ul>
  );
}

/** A screen with one thing to say: loading, no connection, signed out, done. */
export function Message({ icon, title, children, actions }: { icon: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-2 py-10 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-brand-dim text-brand-ink [&>svg]:size-7" aria-hidden="true">
        {icon}
      </div>
      <h1 className="mt-5 text-balance text-xl font-semibold text-ink sm:text-2xl">{title}</h1>
      {children && <div className="mt-2 max-w-sm space-y-1.5 text-sm text-muted">{children}</div>}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}
