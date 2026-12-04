import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/cn";

export function Alert({ tone, children, className }: { tone: "ok" | "bad" | "info"; children: React.ReactNode; className?: string }) {
  const Icon = tone === "ok" ? CircleCheck : CircleAlert;
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm font-medium",
        tone === "ok" && "bg-[var(--st-ok-bg)] text-[var(--st-ok-fg)]",
        tone === "bad" && "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)]",
        tone === "info" && "bg-[var(--st-info-bg)] text-[var(--st-info-fg)]",
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
