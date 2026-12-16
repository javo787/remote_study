"use client";

import { BellRing, Check, Maximize2, Share, SquarePlus, Zap } from "lucide-react";
import Image from "next/image";
import { useI18n } from "@/components/layout/Providers";
import { cn } from "@/lib/cn";

/** The app icon sitting in a dashed slot, like an empty place on a home screen. `drop` lets it settle into the slot once. */
export function AppTile({ drop = false, className }: { drop?: boolean; className?: string }) {
  return (
    <div className={cn("relative shrink-0 p-1.5", className)}>
      <span aria-hidden="true" className="absolute inset-0 rounded-[22px] border-2 border-dashed border-line" />
      <Image
        src="/icons/icon-192.png"
        alt=""
        width={56}
        height={56}
        unoptimized
        className={cn("relative size-14 rounded-[16px] shadow-md", drop && "motion-safe:animate-icon-drop")}
      />
    </div>
  );
}

/** Why bother: what changes for a student once the app is on the phone. */
export function Benefits() {
  const { t } = useI18n();
  const [fast, remind, full] = t.pwa.benefits;
  const rows = [
    { Icon: Zap, text: fast },
    { Icon: BellRing, text: remind },
    { Icon: Maximize2, text: full },
  ];
  return (
    <ul className="grid gap-3">
      {rows.map(({ Icon, text }) => (
        <li key={text} className="flex items-center gap-3 text-sm text-ink-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-dim text-brand-ink">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          {text}
        </li>
      ))}
    </ul>
  );
}

/** iPhone and iPad have no install button: the three taps in Safari are the install. The numbers are a real sequence. */
export function IosSteps({ className }: { className?: string }) {
  const { t } = useI18n();
  const icons = [Share, SquarePlus, Check];
  return (
    <div className={cn("rounded-2xl bg-raised p-4", className)}>
      <p className="text-sm font-medium text-ink">{t.pwa.ios.intro}</p>
      <ol className="mt-3 grid gap-3">
        {t.pwa.ios.steps.map((text, i) => {
          const Icon = icons[i] ?? Check;
          return (
            <li key={text} className="flex items-center gap-3 text-sm text-ink-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-[var(--on-primary)]">{i + 1}</span>
              <span className="min-w-0 flex-1">{text}</span>
              <Icon className="size-5 shrink-0 text-muted" aria-hidden="true" />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
