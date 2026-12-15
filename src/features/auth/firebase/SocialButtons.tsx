"use client";

import { Apple, LogIn } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

type SocialButtonProps = Omit<ComponentProps<typeof Button>, "children"> & { label: string };

/** "Continue with Google". */
export function GoogleButton({ label, ...props }: SocialButtonProps) {
  return (
    <Button variant="outline" size="lg" className="w-full" {...props}>
      <LogIn className="size-4" aria-hidden="true" />
      {label}
    </Button>
  );
}

/** "Continue with Apple": black on the light theme, white on the dark one (the two looks Apple's button rules allow). */
export function AppleButton({ label, className, ...props }: SocialButtonProps) {
  return (
    <Button variant="outline" size="lg" className={cn("w-full bg-ink text-surface ring-0 hover:bg-ink-2", className)} {...props}>
      <Apple className="size-4 fill-current" aria-hidden="true" />
      {label}
    </Button>
  );
}

/** The "or" divider that separates the social buttons from the email form. */
export function OrDivider({ label }: { label: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-muted" role="separator">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
