import { Download, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, type Dictionary } from "@/lib/i18n";
import { formatBytes, isViewable } from "@/lib/library";
import type { LibraryCourse, ManagedMaterialDto } from "@/server/dal/library.dal";
import type { Locale } from "@/types";
import { ManageControls } from "./ManageControls";
import { fileHref, MaterialCover } from "./MaterialCard";

/** The list a teacher or an admin works with. `courses`: the ones they may attach material to. */
export function ManagedList({ materials, courses, t, locale }: { materials: ManagedMaterialDto[]; courses: LibraryCourse[]; t: Dictionary; locale: Locale }) {
  const l = t.library;
  return (
    <ul className="space-y-3">
      {materials.map((m) => (
        <RimCard as="li" key={m.id} pad="sm" className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 gap-3.5">
            <MaterialCover kind={m.kind} hue={m.courses[0]?.hue ?? 210} ext={m.ext} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="break-words text-sm font-semibold text-ink">{m.title}</h3>
                <Badge tone={m.published ? "ok" : "neutral"} dot>
                  {m.published ? l.status.published : l.status.hidden}
                </Badge>
              </div>
              <p className="mt-1 break-words text-xs text-muted">
                {l.kinds[m.kind]} · {formatBytes(m.size, l.units, locale)} · {m.courses.map((c) => c.title).join(", ")}
              </p>
              <p className="mt-0.5 text-xs text-muted">{fmt(l.opened, { opened: m.opened, total: m.audience })}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <a
              href={fileHref(m.id, !isViewable(m.ext))}
              target={isViewable(m.ext) ? "_blank" : undefined}
              rel="noopener"
              aria-label={`${isViewable(m.ext) ? t.common.open : t.common.download}: ${m.title}`}
              className={buttonClass({ size: "sm", variant: "soft" })}
            >
              {isViewable(m.ext) ? <ExternalLink className="size-3.5" aria-hidden="true" /> : <Download className="size-3.5" aria-hidden="true" />}
              {isViewable(m.ext) ? t.common.open : t.common.download}
            </a>
            {m.canEdit && <ManageControls material={m} courses={courses} />}
          </div>
        </RimCard>
      ))}
    </ul>
  );
}
