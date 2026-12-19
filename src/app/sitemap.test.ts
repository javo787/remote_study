import { describe, expect, it, vi } from "vitest";

// The sitemap reads the catalogue and the teachers; the test hands it both, so no database is needed.
vi.mock("@/server/dal/courses.dal", () => ({
  listPublicCourses: async () => [{ id: "c-abc123abc123", categoryId: "mmt" }],
}));
vi.mock("@/server/dal/users.dal", () => ({
  listInstructors: async () => [{ id: "u-teacher" }],
}));

import { LOCALES } from "@/lib/i18n";
import sitemap from "./sitemap";

describe("sitemap.xml", () => {
  it("lists every page once in every language", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    // The home page, the courses, the teachers, one teacher, one category and one course.
    expect(urls).toHaveLength(6 * LOCALES.length);
    expect(new Set(urls).size).toBe(urls.length);
    for (const locale of LOCALES) {
      for (const path of ["", "/courses", "/instructors", "/instructors/u-teacher", "/courses?category=mmt", "/courses/c-abc123abc123"]) {
        expect(urls.some((url) => url.endsWith(`/${locale}${path}`))).toBe(true);
      }
    }
  });

  it("is a plain list of addresses, without language alternates", async () => {
    // Next writes alternates as xhtml:link elements and adds xmlns:xhtml to <urlset>. Yandex Webmaster refuses such a file
    // ("The XML file doesn't match its XSD schema") and its help says language versions in a sitemap are no longer supported.
    // Every page already carries <link rel="alternate" hreflang> in its head, which Yandex and Google both read.
    for (const entry of await sitemap()) expect(entry).not.toHaveProperty("alternates");
  });
});
