"use client";

import { Compass } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { useI18n } from "@/components/layout/Providers";
import { ButtonLink } from "@/components/ui/Button";
import { withLocale } from "@/lib/i18n";

/**
 * A client component on purpose: the language comes from the page's own <Providers>, not from the request's cookies.
 * Reading cookies here would make every page under [locale] depend on the request (Next renders this file as part of
 * the layout tree), and nothing could then be cached.
 */
export default function NotFound() {
  const { locale, t } = useI18n();
  return (
    <div className="lms-public flex min-h-dvh flex-col items-center justify-center bg-background px-6 text-center text-foreground">
      <Logo href={withLocale(locale, "/")} />
      <div className="relative mt-12">
        <p className="text-gradient-brand select-none text-[8rem] font-black leading-none tracking-tighter sm:text-[11rem]" aria-hidden="true">
          404
        </p>
        <Compass className="absolute -end-2 top-2 size-10 text-brand" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-2xl font-bold text-ink sm:text-3xl">{t.common.notFoundTitle}</h1>
      <p className="mt-2 max-w-md text-muted">{t.common.notFoundBody}</p>
      <ButtonLink href={withLocale(locale, "/")} size="lg" className="mt-8">
        {t.common.goHome}
      </ButtonLink>
    </div>
  );
}
