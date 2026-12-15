import { afterEach, describe, expect, it, vi } from "vitest";
import { categoryName, getDictionary, LOCALES } from "./i18n";
import { clip, jsonLdText, languageAlternates, pageMetadata, siteUrl } from "./seo";

afterEach(() => vi.unstubAllEnvs());

describe("the public address of the site", () => {
  it("prefers the own domain, then Render's address, without a trailing slash", () => {
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://anvil-academy.onrender.com");
    expect(siteUrl()).toBe("https://anvil-academy.onrender.com");
    vi.stubEnv("SITE_URL", "https://school.tj/");
    expect(siteUrl()).toBe("https://school.tj");
  });
});

describe("what a search engine is told about a page", () => {
  it("lists every language and the language-neutral address", () => {
    vi.stubEnv("SITE_URL", "https://school.tj");
    expect(languageAlternates("")).toEqual({
      en: "https://school.tj/en",
      ru: "https://school.tj/ru",
      tg: "https://school.tj/tg",
      uz: "https://school.tj/uz",
      "x-default": "https://school.tj/",
    });
    expect(languageAlternates("/courses?category=english").tg).toBe("https://school.tj/tg/courses?category=english");
  });

  it("gives an indexed page a canonical address and keeps the others out", () => {
    vi.stubEnv("SITE_URL", "https://school.tj");
    const page = { locale: "ru" as const, path: "/courses", title: "Курсы", description: "…" };
    expect(pageMetadata(page).alternates?.canonical).toBe("https://school.tj/ru/courses");
    const hidden = pageMetadata({ ...page, index: false });
    expect(hidden.robots).toEqual({ index: false, follow: true });
    expect(hidden.alternates).toBeUndefined();
  });

  it("has its own title and description in every language", () => {
    const homes = LOCALES.map((l) => getDictionary(l).meta.title);
    expect(new Set(homes).size).toBe(LOCALES.length);
    for (const l of LOCALES) expect(getDictionary(l).meta.description.length).toBeLessThanOrEqual(160);
  });

  it("translates built-in categories and leaves others alone", () => {
    expect(categoryName(getDictionary("tg"), "english", "Английский язык")).toBe("Забони англисӣ");
    expect(categoryName(getDictionary("en"), "design", "Design")).toBe("Design");
    expect(categoryName(getDictionary("en"), "constructor", "Stored")).toBe("Stored");
  });

  it("cannot be broken out of by a course title", () => {
    const text = jsonLdText({ name: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("</script");
    expect(JSON.parse(text).name).toBe("</script><script>alert(1)</script>");
  });

  it("cuts long descriptions at a word", () => {
    expect(clip("short   text")).toBe("short text");
    const cut = clip("слово ".repeat(60));
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut.endsWith("слово…")).toBe(true);
  });
});
