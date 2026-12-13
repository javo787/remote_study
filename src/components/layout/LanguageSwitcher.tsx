"use client";

import { Check, Languages } from "lucide-react";
import { Suspense } from "react";
import Link from "@/components/ui/Link";
import { usePathname, useSearchParams } from "next/navigation";
import { Dropdown, dropdownItemClass } from "@/components/ui/Dropdown";
import { cn } from "@/lib/cn";
import { LOCALES, LOCALE_META, splitLocale, withLocale } from "@/lib/i18n";
import { useI18n } from "./Providers";

/**
 * Keeps the query string when the language changes. Reading it makes a page depend on the request, so it sits behind
 * Suspense: a cached page ships the switcher without the query, and the browser fills it in once it is running.
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  return (
    <Suspense fallback={<Switcher className={className} search="" />}>
      <SwitcherWithQuery className={className} />
    </Suspense>
  );
}

function SwitcherWithQuery({ className }: { className?: string }) {
  return <Switcher className={className} search={useSearchParams().toString()} />;
}

function Switcher({ className, search }: { className?: string; search: string }) {
  const { locale, t } = useI18n();
  const pathname = usePathname();
  const { rest } = splitLocale(pathname);

  return (
    <Dropdown
      label={t.common.language}
      triggerClassName={cn(
        "inline-flex h-10 items-center gap-2 rounded-full bg-control px-3.5 text-sm font-semibold text-ink-2 ring-1 ring-line transition hover:text-brand",
        className,
      )}
      trigger={
        <>
          <Languages className="size-[18px]" aria-hidden="true" />
          <span>{LOCALE_META[locale].short}</span>
        </>
      }
    >
      {LOCALES.map((l) => (
        <Link
          key={l}
          role="menuitem"
          hrefLang={l}
          lang={l}
          href={`${withLocale(l, rest)}${search ? `?${search}` : ""}`}
          className={cn(dropdownItemClass, l === locale && "text-brand-ink")}
        >
          <span className="flex-1">{LOCALE_META[l].native}</span>
          {l === locale && <Check aria-hidden="true" />}
        </Link>
      ))}
    </Dropdown>
  );
}
