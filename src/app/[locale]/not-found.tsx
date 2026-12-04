import { Compass } from "lucide-react";
import { cookies } from "next/headers";
import { Logo } from "@/components/layout/Logo";
import { ButtonLink } from "@/components/ui/Button";
import { DEFAULT_LOCALE, LOCALE_COOKIE, getDictionary, isLocale, withLocale } from "@/lib/i18n";

export default async function NotFound() {
  const stored = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(stored) ? stored : DEFAULT_LOCALE;
  const t = getDictionary(locale);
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
