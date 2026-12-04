"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { buttonClass } from "./Button";
import { cn } from "@/lib/cn";

/**
 * Button + native <dialog>. The browser provides the focus trap, Escape handling and inert
 * background; we only add the open/close state and a backdrop click.
 */
export function ModalButton({
  label,
  title,
  description,
  children,
  closeLabel = "Close",
  variant = "ghost",
  size = "sm",
  triggerClassName,
  icon,
}: {
  label: ReactNode;
  title: string;
  description?: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  closeLabel?: string;
  variant?: "solid" | "soft" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  triggerClassName?: string;
  icon?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => setOpen(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(buttonClass({ variant, size }), triggerClassName)}>
        {icon}
        {label}
      </button>
      <dialog
        ref={ref}
        onClose={close}
        onClick={(e) => {
          if (e.target === ref.current) close();
        }}
        className="m-auto w-[min(92vw,30rem)] rounded-3xl bg-surface p-0 text-ink shadow-2xl ring-1 ring-line backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        {open && (
          <div className="p-6">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">{title}</h2>
                {description && <p className="mt-1 text-sm text-muted">{description}</p>}
              </div>
              <button type="button" onClick={close} aria-label={closeLabel} className="rounded-lg p-1.5 text-muted transition hover:bg-raised hover:text-ink">
                <X className="size-4" />
              </button>
            </div>
            {typeof children === "function" ? children(close) : children}
          </div>
        )}
      </dialog>
    </>
  );
}
