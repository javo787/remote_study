"use client";

import { Mail } from "lucide-react";
import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { subscribeAction } from "./actions";

export function NewsletterForm() {
  const { t } = useI18n();
  const [state, action] = useActionState(subscribeAction, null);
  const failed = state && !state.ok ? state : null;
  const f = t.public.footer;
  const code = failed?.fieldErrors?.email?.[0];
  const error = code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;

  if (state?.ok) {
    return (
      <p role="status" className="rounded-xl bg-white/10 px-4 py-3 text-sm font-medium text-white">
        {t.public.footer.subscribed}
      </p>
    );
  }

  return (
    <form action={action} noValidate>
      <label htmlFor="newsletter-email" className="sr-only">
        {f.email}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Mail className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-white/50" aria-hidden="true" />
          <input
            id="newsletter-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={f.email}
            defaultValue={failed?.values?.email}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "newsletter-error" : undefined}
            className="h-11 w-full rounded-full bg-white/10 ps-10 pe-4 text-sm text-white outline-none ring-1 ring-inset ring-white/15 placeholder:text-white/50 focus:ring-2 focus:ring-brand aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-400"
          />
        </div>
        <SubmitButton size="md" className="h-11 px-6" pendingLabel={t.common.loading}>
          {f.subscribe}
        </SubmitButton>
      </div>
      {error && (
        <p id="newsletter-error" className="mt-2 text-xs font-medium text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}
