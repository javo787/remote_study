import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthSplitCard } from "@/features/auth/AuthSplitCard";
import { LoginForm } from "@/features/auth/LoginForm";
import { getDictionary, withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { DEMO_PASSWORD } from "@/server/db/seed";
import { getCurrentUser } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).auth.login.title };
}

export default async function LoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const locale = await resolveLocale(params);
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(withLocale(locale, homeForRole(user.role)));
  const t = getDictionary(locale);

  // Demo accounts are a development convenience; disabled when DEMO_ACCOUNTS=off.
  const demo =
    process.env.DEMO_ACCOUNTS === "off"
      ? undefined
      : {
          password: DEMO_PASSWORD,
          accounts: [
            { role: "student" as const, email: "student@learnio.dev" },
            { role: "teacher" as const, email: "teacher@learnio.dev" },
            { role: "admin" as const, email: "admin@learnio.dev" },
          ],
        };

  return (
    <AuthSplitCard logoHref={withLocale(locale, "/")} sideTitle={t.auth.sideTitle} sideBody={t.auth.sideBody}>
      <LoginForm next={next} demo={demo} />
    </AuthSplitCard>
  );
}
