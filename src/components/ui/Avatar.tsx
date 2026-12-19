import { cn } from "@/lib/cn";
import { avatarThumb } from "@/lib/media";

const SIZE = { xs: "size-6 text-[10px]", sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-14 text-lg", xl: "size-20 text-2xl" } as const;

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}

/** Generated avatar: initials on a hue derived from the user record (no external images). */
export function Avatar({ name, hue = 20, size = "md", className, src }: { src?: string; name: string; hue?: number; size?: keyof typeof SIZE; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- Cloudinary already resizes and picks the format
  if (src) return <img src={size === "xl" || size === "lg" ? src : avatarThumb(src)} alt={name} loading="lazy" decoding="async" className={cn("shrink-0 rounded-full object-cover ring-1 ring-black/5", SIZE[size], className)} />;
  return (
    <span
      role="img"
      aria-label={name}
      className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ring-1 ring-black/5", SIZE[size], className)}
      style={{ background: `linear-gradient(140deg, hsl(${hue} 62% 52%), hsl(${(hue + 36) % 360} 58% 40%))` }}
    >
      {initials(name)}
    </span>
  );
}
