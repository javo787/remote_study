import type { Metadata } from "next";
import type { Locale } from "@/types";
import { fmt, LOCALES, withLocale, type Dictionary } from "./i18n";

export const SITE_NAME = "Anvil Academy";

/** A search result shows about this many characters of a title; a longer one is cut off in the middle of a word. */
const TITLE_MAX = 60;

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
  image: own,
}: {
  locale: Locale;
  path: string;
  title: string;
  description: string;
  /** The title already names the site. */
  absoluteTitle?: boolean;
  /** `false` for search results and empty lists: they stay out of search engines, their links are still followed. */
  index?: boolean;
  /** The page's own link-preview picture (1200×630). Without it the picture of the language is shown. */
  image?: { url: string; alt: string };
}): Metadata {
  // The layout adds the site name to a title. When that would make it too long for a search result, the title stands alone.
  const branded = `${title} · ${SITE_NAME}`;
  const withBrand = !absoluteTitle && branded.length <= TITLE_MAX;
  const fullTitle = withBrand ? branded : title;
  const url = localeUrl(locale, path);
  const image = { url: own?.url ?? absoluteUrl(`/og/${locale}.png`), width: 1200, height: 630, alt: own?.alt ?? SITE_NAME };
  return {
    title: withBrand ? title : { absolute: title },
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

const CLOUDINARY_IMAGE = /^(https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/)(?:[a-z]{1,3}_[^/,]+(?:,[a-z]{1,3}_[^/,]+)*\/)?(.+)$/;

/**
 * A course's own cover as a link preview: a JPEG cropped to the 1200×630 shape that messengers and search engines show.
 * Only our Cloudinary pictures can be resized this way; anything else gets the picture of the language instead.
 */
export function coverPreview(cover: string | undefined): string | undefined {
  const m = cover?.match(CLOUDINARY_IMAGE);
  return m ? `${m[1]}f_jpg,q_auto,c_fill,g_auto,w_1200,h_630/${m[2]}` : undefined;
}

/**
 * Meta description of a course. The summary is typed by the teacher and may be a few words, which say nothing in a
 * search result: then the page explains the course itself (`fallback`: subject, teacher, format) and the summary,
 * if it is a real sentence, follows.
 */
export function courseDescription(summary: string, fallback: string): string {
  const own = summary.replace(/\s+/g, " ").trim();
  if (own.length >= 60) return clip(own);
  return clip(own.length >= 20 ? `${fallback} ${own}` : fallback);
}

const LEVEL_NAME = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" } as const;

/**
 * The `Course` node of a course page: what it is, who runs it, that it is taught online, by whom and for how long.
 * `price` is given only where the site shows prices (0 is a free course). Ratings are left out until real students can
 * leave reviews.
 */
export function courseJsonLd(c: { name: string; description: string; url: string; level: keyof typeof LEVEL_NAME; minutes: number; teacher: string; price?: number }): Record<string, unknown> {
  return {
    "@type": "Course",
    name: c.name,
    description: c.description,
    url: c.url,
    educationalLevel: LEVEL_NAME[c.level],
    provider: { "@type": "EducationalOrganization", "@id": absoluteUrl("/#organization"), name: SITE_NAME, url: absoluteUrl("/") },
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "Online",
      ...(c.minutes > 0 ? { courseWorkload: `PT${Math.max(1, Math.round(c.minutes / 60))}H` } : {}),
      ...(c.teacher ? { instructor: { "@type": "Person", name: c.teacher } } : {}),
    },
    ...(c.price === undefined ? {} : { offers: { "@type": "Offer", price: c.price, priceCurrency: "TJS", category: c.price === 0 ? "Free" : "Paid", url: c.url } }),
  };
}

/**
 * The text under a course list: a few lines about what the visitor is looking at. A catalogue page is mostly cards, and a
 * page of cards gives a search engine almost nothing to read. The MMT has a text of its own; any other category gets the
 * general one with its name filled in.
 */
export function catalogIntro(t: Dictionary, category?: { id: string; name: string }): { title: string; body: string[] } {
  if (!category) return t.seo.intro.all;
  const { byCategory, generic } = t.seo.intro;
  if (Object.hasOwn(byCategory, category.id)) return (byCategory as Record<string, { title: string; body: string[] }>)[category.id]!;
  return { title: fmt(generic.title, { category: category.name }), body: generic.body.map((p) => fmt(p, { category: category.name })) };
}

/**
 * Text for a `<script type="application/ld+json">`. Course titles and summaries are typed by teachers, so `<` is
 * escaped: otherwise "</script>" inside one would end the block and run whatever follows.
 */
export const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
