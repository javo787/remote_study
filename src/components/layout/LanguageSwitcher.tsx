"use client";

import { Check, Languages } from "lucide-react";
import Link from "@/components/ui/Link";
import { usePathname, useSearchParams } from "next/navigation";
import { Dropdown, dropdownItemClass } from "@/components/ui/Dropdown";
import { cn } from "@/lib/cn";
import { LOCALES, LOCALE_META, splitLocale, withLocale } from "@/lib/i18n";
import { useI18n } from "./Providers";

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, t } = useI18n();
  const pathname = usePathname();
  const search = useSearchParams().toString();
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
