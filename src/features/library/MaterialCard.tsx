import { BookOpen, Download, ExternalLink, FileText, Headphones, Presentation, type LucideIcon } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import { formatBytes, isViewable, type MaterialKind } from "@/lib/library";
import type { LibraryCourse, MaterialDto } from "@/server/dal/library.dal";
import type { Locale } from "@/types";

export const KIND_ICON: Record<MaterialKind, LucideIcon> = { book: BookOpen, presentation: Presentation, handout: FileText, audio: Headphones };

/** Our own address, never the storage one: access is checked each time it is followed. */
export const fileHref = (id: string, download = false) => `/api/materials/${id}/file${download ? "?download" : ""}`;

/** A generated cover: the course colour, the kind of material and the file format. No image to download. */
export function MaterialCover({ kind, hue, ext }: { kind: MaterialKind; hue: number; ext: string }) {
  const Icon = KIND_ICON[kind];
  return (
    <span
      aria-hidden="true"
      className="relative flex h-20 w-16 shrink-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg text-white shadow-sm"
      style={{ background: `linear-gradient(150deg, hsl(${hue} 75% 50%), hsl(${(hue + 38) % 360} 72% 36%))` }}
    >
      <span className="absolute inset-y-0 start-1.5 w-px bg-white/35" />
      <Icon className="size-6" strokeWidth={1.75} />
      <span className="text-[10px] font-bold uppercase leading-none tracking-wide">{ext}</span>
    </span>
  );
}

export function MaterialCard({ material: m, hue, t, locale }: { material: MaterialDto; hue: number; t: Dictionary; locale: Locale }) {
  const l = t.library;
  const audio = m.ext === "mp3" || m.ext === "m4a";
  const openable = isViewable(m.ext) && !audio;
  return (
    <RimCard as="li" pad="sm" className="flex min-w-0 flex-col gap-3">
      <div className="flex gap-3.5">
        <MaterialCover kind={m.kind} hue={hue} ext={m.ext} />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-3 break-words text-sm font-semibold leading-snug text-ink">{m.title}</h3>
          {m.author && <p className="mt-0.5 truncate text-[13px] text-ink-2">{m.author}</p>}
          <p className="mt-1 text-xs text-muted">
            {l.kinds[m.kind]} · {formatBytes(m.size, l.units, locale)}
          </p>
        </div>
      </div>
      {m.description && <p className="line-clamp-3 break-words text-[13px] text-muted">{m.description}</p>}
      {/* preload="none": nothing is downloaded until the student presses play. */}
      {audio && <audio controls preload="none" src={fileHref(m.id)} aria-label={m.title} className="w-full" />}
      <div className="mt-auto flex gap-2">
        {openable && (
          <a href={fileHref(m.id)} target="_blank" rel="noopener" aria-label={`${t.common.open}: ${m.title}`} className={buttonClass({ size: "sm", className: "flex-1" })}>
            <ExternalLink className="size-3.5" aria-hidden="true" />
            {t.common.open}
          </a>
        )}
        <a href={fileHref(m.id, true)} aria-label={`${t.common.download}: ${m.title}`} className={buttonClass({ size: "sm", variant: openable || audio ? "outline" : "solid", className: "flex-1" })}>
          <Download className="size-3.5" aria-hidden="true" />
          {t.common.download}
        </a>
      </div>
    </RimCard>
  );
}

export function MaterialGrid({ materials, hue, t, locale, className }: { materials: MaterialDto[]; hue: number; t: Dictionary; locale: Locale; className?: string }) {
  return (
    <ul className={cn("grid gap-4 sm:grid-cols-2", className)}>
      {materials.map((m) => (
        <MaterialCard key={m.id} material={m} hue={hue} t={t} locale={locale} />
      ))}
    </ul>
  );
}

/** Material grouped by course, so "the books of this course" reads at a glance. */
export function MaterialShelf({ courses, materials, t, locale }: { courses: LibraryCourse[]; materials: MaterialDto[]; t: Dictionary; locale: Locale }) {
  return (
    <div className="space-y-8">
      {courses.map((course) => {
        const rows = materials.filter((m) => m.courses.some((c) => c.id === course.id));
        return rows.length ? (
          <section key={course.id} aria-label={course.title}>
            <SectionTitle title={course.title} />
            <MaterialGrid materials={rows} hue={course.hue} t={t} locale={locale} className="xl:grid-cols-3" />
          </section>
        ) : null;
      })}
    </div>
  );
}
