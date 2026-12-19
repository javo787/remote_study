import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "../globals.css";
import { NavProgress } from "@/components/layout/NavProgress";
import { Providers } from "@/components/layout/Providers";
import { PwaBoot } from "@/features/pwa/PwaBoot";
import { CAPTURE_SCRIPT } from "@/features/pwa/useInstall";
import { getDictionary, isLocale } from "@/lib/i18n";
import { SITE_NAME, siteUrl } from "@/lib/seo";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t.meta.title, template: `%s · ${SITE_NAME}` },
    description: t.meta.description,
    applicationName: SITE_NAME,
    // Ownership proof for Google Search Console and Yandex Webmaster; nothing is printed while unset.
    verification: { google: process.env.GOOGLE_SITE_VERIFICATION, yandex: process.env.YANDEX_VERIFICATION },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fb" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/* The browser fires its install event once, often before React is ready: catch it here. */}
        <script dangerouslySetInnerHTML={{ __html: CAPTURE_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <PwaBoot />
        <NavProgress />
        <Providers locale={locale} dictionary={getDictionary(locale)}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
