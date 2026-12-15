import type { Metadata } from "next";
import { AuthSplitCard } from "@/features/auth/AuthSplitCard";
import { ForgotPasswordForm } from "@/features/auth/ForgotPasswordForm";
import { FirebaseForgotPasswordForm } from "@/features/auth/firebase/FirebaseForgotPasswordForm";
import { getDictionary, withLocale } from "@/lib/i18n";
import { getFirebaseWebConfig } from "@/server/firebase-config";
import { pageMetadata } from "@/lib/seo";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  return pageMetadata({ locale, path: "/auth/forgot-password", title: t.auth.forgot.title, description: t.meta.description, index: false });
}

export default async function ForgotPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  const firebase = await getFirebaseWebConfig();
  return (
    <AuthSplitCard logoHref={withLocale(locale, "/")} sideTitle={t.auth.sideTitle} sideBody={t.auth.sideBody}>
      {firebase ? <FirebaseForgotPasswordForm config={firebase} /> : <ForgotPasswordForm />}
    </AuthSplitCard>
  );
}
