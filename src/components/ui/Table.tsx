import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { RimCard } from "./RimCard";

/** Card-wrapped, horizontally scrollable table shell. */
export function TableShell({ children, className, footer }: { children: ReactNode; className?: string; footer?: ReactNode }) {
  return (
    <RimCard pad="none" className={cn("overflow-hidden", className)}>
      <div className="scroll-thin overflow-x-auto">{children}</div>
      {footer}
    </RimCard>
  );
}

export function Table({ className, ...rest }: ComponentPropsWithoutRef<"table">) {
  return <table className={cn("w-full min-w-[640px] border-collapse text-start text-sm", className)} {...rest} />;
}

export function THead({ className, ...rest }: ComponentPropsWithoutRef<"thead">) {
  return <thead className={cn("bg-raised/80 text-muted", className)} {...rest} />;
}

export function TH({ className, ...rest }: ComponentPropsWithoutRef<"th">) {
  return <th scope="col" className={cn("whitespace-nowrap px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide first:ps-6 last:pe-6", className)} {...rest} />;
}

export function TR({ className, ...rest }: ComponentPropsWithoutRef<"tr">) {
  return <tr className={cn("sheen-hover border-t border-line/70 first:border-t-0", className)} {...rest} />;
}

export function TD({ className, ...rest }: ComponentPropsWithoutRef<"td">) {
  return <td className={cn("px-4 py-3.5 align-middle text-ink-2 first:ps-6 last:pe-6", className)} {...rest} />;
}

export function TableEmpty({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-6 py-14 text-center text-sm text-muted">
        {children}
      </td>
    </tr>
  );
}
