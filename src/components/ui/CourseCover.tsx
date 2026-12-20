import { cn } from "@/lib/cn";
import { coverThumb } from "@/lib/media";
import { CategoryIcon } from "./CategoryIcon";
import type { Category } from "@/server/db/schema";

/** Generated cover art (no remote images): hue-driven gradient, soft orbs and the category glyph. */
export function CourseCover({ hue, icon, className, children, src, thumb = false }: { src?: string; hue: number; icon: Category["icon"]; className?: string; children?: React.ReactNode; /** A small cover in a list: a quarter of the bytes of the full-page one. */ thumb?: boolean }) {
  return (
    <div
      className={cn("relative isolate overflow-hidden", className)}
      style={{ background: `linear-gradient(135deg, hsl(${hue} 88% 62%) 0%, hsl(${(hue + 38) % 360} 82% 48%) 100%)` }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb ? coverThumb(src) : src} alt="" loading="lazy" decoding="async" className="absolute inset-0 -z-10 size-full object-cover" />
      ) : (
        <>
      <span aria-hidden="true" className="absolute -end-10 -top-12 size-44 rounded-full bg-white/15" />
      <span aria-hidden="true" className="absolute -bottom-16 start-4 size-40 rounded-full bg-black/10" />
      <span aria-hidden="true" className="dot-grid absolute end-4 bottom-4 h-16 w-16 text-white/40" />
      <CategoryIcon icon={icon} className="absolute start-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2 text-white/85 drop-shadow rtl:translate-x-1/2" strokeWidth={1.5} />
        </>
      )}
      {children}
    </div>
  );
}
