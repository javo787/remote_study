import Link from "@/components/ui/Link";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#ff8a3d] to-[#ff5a2c] text-white shadow-[0_6px_16px_-6px_#ff6a3d]", className)}
    >
      <BookOpen className="size-[18px]" strokeWidth={2.25} />
    </span>
  );
}

export function Logo({ href, className, light }: { href: string; className?: string; light?: boolean }) {
  return (
    <Link href={href} aria-label="Learnio" className={cn("inline-flex items-center gap-2.5 font-bold tracking-tight", className)}>
      <LogoMark />
      <span className={cn("text-xl", light ? "text-white" : "text-ink")}>
        Learn<span className="text-brand">io</span>
      </span>
    </Link>
  );
}
