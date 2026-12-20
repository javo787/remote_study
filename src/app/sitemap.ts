import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/i18n";
import { localeUrl } from "@/lib/seo";
import { listInstructors } from "@/server/dal/users.dal";
import { listPublicCourses } from "@/server/dal/courses.dal";

// Built on request, so a newly published course appears without a redeploy.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const courses = await listPublicCourses({ limit: 1000 });
  const categories = [...new Set(courses.map((c) => c.categoryId))];
  const paths = [
    "",
    // An empty catalogue says `noindex`, so it is not offered either.
    ...(courses.length ? ["/courses"] : []),
    "/instructors",
    ...(await listInstructors()).map((i) => `/instructors/${encodeURIComponent(i.id)}`),
    ...categories.map((id) => `/courses?category=${encodeURIComponent(id)}`),
    ...courses.map((c) => `/courses/${encodeURIComponent(c.id)}`),
  ];
  // A plain list of addresses. The other languages of a page are not written here: Next would add them as xhtml:link
  // elements, and Yandex Webmaster refuses a sitemap that has them. Each page names its other languages in its own <head>.
  return paths.flatMap((path) => LOCALES.map((locale) => ({ url: localeUrl(locale, path) })));
}
