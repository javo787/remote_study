import Link from "@/components/ui/Link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "solid" | "soft" | "outline" | "ghost" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all duration-150 " +
  "disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [.lms-public_&]:rounded-full";

const VARIANT: Record<Variant, string> = {
  solid:
    "bg-brand text-[var(--on-primary)] shadow-sm hover:bg-brand-strong hover:shadow-md",
  soft: "bg-brand-dim text-brand-ink ring-1 ring-inset ring-brand/25 hover:bg-brand/20",
  outline: "bg-surface text-ink ring-1 ring-inset ring-line hover:bg-raised",
  ghost: "text-ink-2 hover:bg-raised hover:text-ink",
  danger: "bg-[var(--st-bad-bg)] text-[var(--st-bad-fg)] ring-1 ring-inset ring-[var(--st-bad-fg)]/25 hover:brightness-95",
};

const SIZE: Record<Size, string> = {
  sm: "h-8 rounded-lg px-3 text-[13px]",
  md: "h-10 rounded-xl px-4 text-sm",
  lg: "h-12 rounded-xl px-6 text-[15px]",
  icon: "size-10 rounded-xl",
};

interface Common {
  variant?: Variant;
  size?: Size;
  className?: string;
  children?: ReactNode;
}

export function buttonClass({ variant = "solid", size = "md", className }: Omit<Common, "children">) {
  return cn(BASE, VARIANT[variant], SIZE[size], className);
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...rest
}: Common & ComponentPropsWithoutRef<"button">) {
  return <button type={type} className={buttonClass({ variant, size, className })} {...rest} />;
}

export function ButtonLink({
  variant,
  size,
  className,
  ...rest
}: Common & ComponentPropsWithoutRef<typeof Link>) {
  return <Link className={buttonClass({ variant, size, className })} {...rest} />;
}
