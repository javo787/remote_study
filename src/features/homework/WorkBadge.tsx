import { Badge, type Tone } from "@/components/ui/Badge";
import { getDictionary } from "@/lib/i18n";
import type { WorkStatus } from "@/server/dal/homework.dal";
import type { Locale } from "@/types";

const TONE: Record<WorkStatus, Tone> = { assigned: "info", missing: "bad", submitted: "warn", graded: "ok", returned: "brand" };

/** The state of one piece of work, plus a "late" mark when it was handed in after the deadline. */
export function WorkBadge({ status, late, locale }: { status: WorkStatus; late?: boolean; locale: Locale }) {
  const h = getDictionary(locale).homework;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone={TONE[status]} dot>
        {h.status[status]}
      </Badge>
      {late && <Badge tone="bad">{h.late}</Badge>}
    </span>
  );
}
