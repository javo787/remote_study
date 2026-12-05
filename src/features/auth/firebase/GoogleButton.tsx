"use client";

import { LogIn } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/Button";

/** "Continue with Google" + the "or" divider that separates it from the email form. */
export function GoogleButton({ label, ...props }: Omit<ComponentProps<typeof Button>, "children"> & { label: string }) {
  return (
    <Button variant="outline" size="lg" className="w-full" {...props}>
      <LogIn className="size-4" aria-hidden="true" />
      {label}
    </Button>
  );
}

export function OrDivider({ label }: { label: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-muted" role="separator">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
