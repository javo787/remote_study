import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthSplitCard } from "@/features/auth/AuthSplitCard";
import { LoginForm } from "@/features/auth/LoginForm";
import { FirebaseLoginForm } from "@/features/auth/firebase/FirebaseLoginForm";
import { getDictionary, withLocale } from "@/lib/i18n";
import { homeForRole } from "@/lib/rbac";
import { demoDataEnabled } from "@/server/db";
import { DEMO_PASSWORD } from "@/server/db/seed";
import { getCurrentUser } from "@/server/auth";
import { getFirebaseWebConfig } from "@/server/firebase-config";
import { pageMetadata } from "@/lib/seo";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  return pageMetadata({ locale, path: "/auth/login", title: t.auth.login.title, description: t.meta.description, index: false });
}

export default async function LoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const locale = await resolveLocale(params);
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(withLocale(locale, homeForRole(user.role)));
  const t = getDictionary(locale);
  const firebase = await getFirebaseWebConfig();

  // Demo accounts are a development convenience: shown only while they exist, and never with DEMO_ACCOUNTS=off.
  const demo =
    process.env.DEMO_ACCOUNTS === "off" || !demoDataEnabled()
      ? undefined
      : {
          password: DEMO_PASSWORD,
          accounts: [
            { role: "student" as const, email: "student@anvil.test" },
            { role: "teacher" as const, email: "teacher@anvil.test" },
            { role: "senior" as const, email: "senior@anvil.test" },
            { role: "mentor" as const, email: "mentor@anvil.test" },
            { role: "admin" as const, email: "admin@anvil.test" },
          ],
        };

  return (
    <AuthSplitCard logoHref={withLocale(locale, "/")} sideTitle={t.auth.sideTitle} sideBody={t.auth.sideBody}>
      {firebase ? <FirebaseLoginForm config={firebase} next={next} /> : <LoginForm next={next} demo={demo} />}
    </AuthSplitCard>
  );
}
