import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { PUBLIC_NAV } from "@/config/navigation";
import { getDictionary, withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { getCurrentUser } from "@/server/auth";
import type { Locale } from "@/types";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Logo } from "./Logo";
import { MobileNav } from "./MobileNav";
import { PublicNav } from "./PublicNav";

export async function PublicHeader({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const user = await getCurrentUser();
  const items = PUBLIC_NAV.map((i) => ({
    href: withLocale(locale, i.href),
    label: t.public.nav[i.id],
    exact: i.href === "/",
  }));

  const auth = user ? (
    <ButtonLink href={withLocale(locale, homeForRole(user.role))} size="md">
      {t.public.footer.dashboard}
      <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
    </ButtonLink>
  ) : (
    <>
      <ButtonLink href={withLocale(locale, "/auth/login")} variant="ghost">
        {t.common.signIn}
      </ButtonLink>
      <ButtonLink href={withLocale(locale, "/auth/register")}>{t.common.signUp}</ButtonLink>
    </>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-background/85 backdrop-blur-md">
      <div className="relative mx-auto flex h-[72px] max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Logo href={withLocale(locale, "/")} />
        <PublicNav items={items} className="ms-6 hidden md:flex" />
        <div className="ms-auto hidden items-center gap-2 md:flex">
          <LanguageSwitcher />
          <ThemeToggle label={t.common.theme.toggle} />
          <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
          {auth}
        </div>
        <div className="ms-auto flex items-center gap-2 md:hidden">
          <ThemeToggle label={t.common.theme.toggle} className="size-10" />
          <MobileNav openLabel={t.topbar.openMenu} closeLabel={t.topbar.closeMenu}>
            <PublicNav items={items} className="flex-col items-stretch [&_a]:py-3" />
            <div className="flex flex-wrap items-center gap-2">
              <LanguageSwitcher />
              {auth}
            </div>
          </MobileNav>
        </div>
      </div>
    </header>
  );
}

