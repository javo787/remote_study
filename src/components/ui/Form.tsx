import { ChevronDown } from "lucide-react";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "@/lib/cn";

export const controlClass =
  "h-11 w-full rounded-xl bg-field px-3.5 text-sm text-ink placeholder:text-muted ring-1 ring-inset ring-line outline-none " +
  "transition focus:ring-2 focus:ring-brand disabled:opacity-60 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-[var(--bad)]";

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
        {required && <span className="ms-0.5 text-[var(--bad)]" aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-xs font-medium text-[var(--bad)]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = ComponentPropsWithoutRef<"input"> & { icon?: ReactNode; invalid?: boolean; endSlot?: ReactNode };

export function Input({ icon, invalid, endSlot, className, id, ...rest }: InputProps) {
  return (
    <div className="relative">
      {icon && (
        <span className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-muted [&>svg]:size-4" aria-hidden="true">
          {icon}
        </span>
      )}
      <input
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid && id ? `${id}-error` : undefined}
        className={cn(controlClass, icon && "ps-10", endSlot && "pe-11", className)}
        {...rest}
      />
      {endSlot && <span className="absolute inset-y-0 end-1.5 flex items-center">{endSlot}</span>}
    </div>
  );
}

export function Select({ className, children, invalid, ...rest }: ComponentPropsWithoutRef<"select"> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <select aria-invalid={invalid || undefined} className={cn(controlClass, "appearance-none pe-10", className)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
    </div>
  );
}

export function Textarea({ className, invalid, ...rest }: ComponentPropsWithoutRef<"textarea"> & { invalid?: boolean }) {
  return <textarea aria-invalid={invalid || undefined} className={cn(controlClass, "h-auto min-h-28 py-3 leading-relaxed", className)} {...rest} />;
}
