import type { Metadata } from "next";
import type { Locale } from "@/types";
import { LOCALES, withLocale } from "./i18n";

export const SITE_NAME = "Anvil Academy";

/** Open Graph wants language_TERRITORY. The audience is in Tajikistan, whatever the language. */
const OG_LOCALE: Record<Locale, string> = { en: "en_US", ru: "ru_RU", tg: "tg_TJ", uz: "uz_UZ" };

/**
 * The public address of the site, without a trailing slash. Read on the server at run time (not inlined at build):
 * `SITE_URL` (own domain) → Render's own address → local development.
 */
export function siteUrl(): string {
  const raw = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
  return raw.trim().replace(/\/+$/, "");
}

export const absoluteUrl = (path: string) => `${siteUrl()}${path}`;

/** `path` without the locale prefix: "" for the home page, "/courses", "/courses?category=english". */
export function languageAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const l of LOCALES) languages[l] = absoluteUrl(`${withLocale(l, "/")}${path}`);
  // The address without a language: the middleware sends each visitor to their own.
  languages["x-default"] = absoluteUrl(path || "/");
  return languages;
}

export const localeUrl = (locale: Locale, path: string) => absoluteUrl(`${withLocale(locale, "/")}${path}`);

/**
 * Title, description, canonical, hreflang and link-preview tags of one public page. Next replaces (does not merge)
 * `openGraph` and `twitter` from the layout, so every public page gets the whole set from here.
 */
export function pageMetadata({
  locale,
  path,
  title,
  description,
  absoluteTitle = false,
  index = true,
}: {
  locale: Locale;
  path: string;
  title: string;
  description: string;
  /** The title already names the site. */
  absoluteTitle?: boolean;
  /** `false` for search results and empty lists: they stay out of search engines, their links are still followed. */
  index?: boolean;
}): Metadata {
  const fullTitle = absoluteTitle ? title : `${title} · ${SITE_NAME}`;
  const url = localeUrl(locale, path);
  const image = { url: absoluteUrl(`/og/${locale}.png`), width: 1200, height: 630, alt: SITE_NAME };
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    ...(index ? { alternates: { canonical: url, languages: languageAlternates(path) } } : { robots: { index: false, follow: true } }),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      url,
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      images: [image],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [image.url] },
  };
}

/** One line for a meta description: whitespace collapsed, cut at a word boundary. */
export function clip(text: string, max = 160): string {
  const one = text.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  const cut = one.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

/**
 * Text for a `<script type="application/ld+json">`. Course titles and summaries are typed by teachers, so `<` is
 * escaped: otherwise "</script>" inside one would end the block and run whatever follows.
 */
export const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
