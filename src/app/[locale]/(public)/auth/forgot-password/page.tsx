import type { Metadata } from "next";
import { AuthSplitCard } from "@/features/auth/AuthSplitCard";
import { ForgotPasswordForm } from "@/features/auth/ForgotPasswordForm";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).auth.forgot.title };
}

export default async function ForgotPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  return (
    <AuthSplitCard logoHref={withLocale(locale, "/")} sideTitle={t.auth.sideTitle} sideBody={t.auth.sideBody}>
      <ForgotPasswordForm />
    </AuthSplitCard>
  );
}
