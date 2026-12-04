import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { cn } from "@/lib/cn";
import type { Category } from "@/server/db/schema";

/** Small generated course thumbnail (hue gradient + category glyph) for lists and tables. */
export function StudentCourseThumb({ hue, icon, className }: { hue: number; icon: Category["icon"]; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex size-12 shrink-0 items-center justify-center rounded-xl text-white shadow-sm", className)}
      style={{ background: `linear-gradient(135deg, hsl(${hue} 88% 62%) 0%, hsl(${(hue + 38) % 360} 82% 48%) 100%)` }}
    >
      <CategoryIcon icon={icon} className="size-5" strokeWidth={1.75} />
    </span>
  );
}
