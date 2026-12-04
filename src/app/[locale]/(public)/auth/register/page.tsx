import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthSplitCard } from "@/features/auth/AuthSplitCard";
import { RegisterForm } from "@/features/auth/RegisterForm";
import { getDictionary, withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { getCurrentUser } from "@/server/auth";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).auth.register.title };
}

export default async function RegisterPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ role?: string }> }) {
  const locale = await resolveLocale(params);
  const { role } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(withLocale(locale, homeForRole(user.role)));
  const t = getDictionary(locale);
  return (
    <AuthSplitCard logoHref={withLocale(locale, "/")} sideTitle={t.auth.sideTitle} sideBody={t.auth.sideBody}>
      <RegisterForm defaultRole={role === "teacher" ? "teacher" : "student"} />
    </AuthSplitCard>
  );
}
