import type { ComponentPropsWithoutRef, ElementType } from "react";
import { cn } from "@/lib/cn";

type Props<T extends ElementType> = {
  as?: T;
  /** Inner padding preset */
  pad?: "none" | "sm" | "md" | "lg";
  /** Lit-accent hover border for clickable cards */
  interactive?: boolean;
} & Omit<ComponentPropsWithoutRef<T>, "as">;

const PAD = { none: "", sm: "p-4", md: "p-5 sm:p-6", lg: "p-6 sm:p-8" } as const;

/** Card with the gradient "rim" border used across the portal and the marketing site. */
export function RimCard<T extends ElementType = "div">({ as, pad = "md", interactive, className, ...rest }: Props<T>) {
  const Tag = (as ?? "div") as ElementType;
  return (
    <Tag
      className={cn(
        "rim-card",
        PAD[pad],
        interactive && "transition duration-200 hover:-translate-y-0.5 hover:shadow-glow focus-visible:-translate-y-0.5",
        className,
      )}
      {...rest}
    />
  );
}
