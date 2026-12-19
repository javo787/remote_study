import type { Metadata } from "next";
import { afterEach, describe, expect, it, vi } from "vitest";
import { categoryName, fmt, getDictionary, LOCALES } from "./i18n";
import { catalogIntro, clip, courseDescription, courseJsonLd, coverPreview, jsonLdText, languageAlternates, pageMetadata, SITE_NAME, siteUrl } from "./seo";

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

/** The title as a visitor's tab and a search result show it: the layout adds the site name to a plain string. */
const shownTitle = (m: Metadata) => (typeof m.title === "string" ? `${m.title} · ${SITE_NAME}` : (m.title as { absolute: string }).absolute);

describe("page titles", () => {
  const page = { locale: "en" as const, path: "/courses", description: "…" };

  it("keep the site name when the whole title fits a search result", () => {
    const m = pageMetadata({ ...page, title: "English: online courses in Tajikistan" });
    expect(m.title).toBe("English: online courses in Tajikistan");
    expect((m.openGraph as { title: string }).title).toBe("English: online courses in Tajikistan · Anvil Academy");
  });

  it("drop the site name instead of being cut off when it would not fit", () => {
    const title = "Physics, chemistry, biology: online courses in Tajikistan";
    const m = pageMetadata({ ...page, title });
    expect(m.title).toEqual({ absolute: title });
    expect((m.openGraph as { title: string }).title).toBe(title);
    expect((m.twitter as { title: string }).title).toBe(title);
  });

  it("stay within 60 characters on every category page in every language", () => {
    for (const l of LOCALES) {
      const t = getDictionary(l);
      for (const id of Object.keys(t.public.categories)) {
        const title = fmt(t.seo.category.title, { category: categoryName(t, id, id) });
        const shown = shownTitle(pageMetadata({ locale: l, path: `/courses?category=${id}`, title, description: "…" }));
        expect(shown.length, `${l}/${id}: ${shown}`).toBeLessThanOrEqual(60);
      }
    }
  });
});

describe("the link-preview picture of a page", () => {
  it("is the picture of the language unless the page has its own", () => {
    vi.stubEnv("SITE_URL", "https://school.tj");
    const m = pageMetadata({ locale: "ru", path: "", title: "Главная", description: "…" });
    expect((m.twitter as { images: string[] }).images).toEqual(["https://school.tj/og/ru.png"]);
  });

  it("can be the page's own", () => {
    const image = { url: "https://res.cloudinary.com/demo/image/upload/f_jpg/x", alt: "Python" };
    const m = pageMetadata({ locale: "en", path: "/courses/c-1", title: "Python", description: "…", image });
    expect((m.openGraph as { images: unknown[] }).images).toEqual([{ url: image.url, width: 1200, height: 630, alt: "Python" }]);
    expect((m.twitter as { images: string[] }).images).toEqual([image.url]);
  });

  it("is a course's own cover, cropped to the 1200×630 shape messengers expect", () => {
    const cover = "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_fill,g_auto,w_960,h_540/anvil/cover/u-1/abc-123";
    expect(coverPreview(cover)).toBe("https://res.cloudinary.com/demo/image/upload/f_jpg,q_auto,c_fill,g_auto,w_1200,h_630/anvil/cover/u-1/abc-123");
  });

  it("is made from an address without a transformation too, and keeps a version segment", () => {
    const wanted = "f_jpg,q_auto,c_fill,g_auto,w_1200,h_630";
    expect(coverPreview("https://res.cloudinary.com/demo/image/upload/anvil/cover/u-1/abc")).toBe(`https://res.cloudinary.com/demo/image/upload/${wanted}/anvil/cover/u-1/abc`);
    expect(coverPreview("https://res.cloudinary.com/demo/image/upload/v17/anvil/cover/u-1/abc")).toBe(`https://res.cloudinary.com/demo/image/upload/${wanted}/v17/anvil/cover/u-1/abc`);
  });

  it("is left out for a picture that is not ours to resize", () => {
    expect(coverPreview(undefined)).toBeUndefined();
    expect(coverPreview("https://example.com/cover.png")).toBeUndefined();
    expect(coverPreview("http://res.cloudinary.com/demo/image/upload/a/b")).toBeUndefined();
    expect(coverPreview("https://res.cloudinary.com/demo/video/upload/a/b.mp4")).toBeUndefined();
  });
});

describe("the description of a course page", () => {
  const sentence = "Python: online MMT preparation course in Tajikistan with Kim Chin. 3 lessons, live classes.";

  it("is the teacher's summary when it says enough", () => {
    const summary = "A live course that goes through every part of the MMT with weekly practice papers and feedback.";
    expect(courseDescription(summary, sentence)).toBe(summary);
  });

  it("explains the course itself when the summary is a few words or missing", () => {
    expect(courseDescription("Ekek", sentence)).toBe(sentence);
    expect(courseDescription("", sentence)).toBe(sentence);
  });

  it("puts a short but real summary after that explanation", () => {
    expect(courseDescription("Weekly practice papers.", sentence)).toBe(`${sentence} Weekly practice papers.`);
  });

  it("never runs past one line of a search result", () => {
    expect(courseDescription("word ".repeat(100), sentence).length).toBeLessThanOrEqual(160);
    expect(courseDescription("short", "x ".repeat(200)).length).toBeLessThanOrEqual(160);
  });

  it("has a ready sentence in every language that fits a search result", () => {
    for (const l of LOCALES) {
      const t = getDictionary(l);
      const own = fmt(t.seo.course.description, { title: "Python", category: categoryName(t, "mmt", "mmt"), teacher: "Kim Chin", format: t.seo.course.live });
      const text = courseDescription("", own);
      expect(text.length, `${l}: ${text}`).toBeGreaterThanOrEqual(70);
      expect(text.length, `${l}: ${text}`).toBeLessThanOrEqual(160);
      expect(text, l).not.toMatch(/\{\w+\}/);
      expect(t.seo.course.recorded, l).not.toBe(t.seo.course.live);
    }
  });
});

describe("structured data of a course", () => {
  const course = { name: "Python", description: "Learn Python.", url: "https://school.tj/en/courses/c-1", level: "beginner" as const, minutes: 180, teacher: "Kim Chin" };

  it("says that the course is online, who teaches it and how much work it is", () => {
    vi.stubEnv("SITE_URL", "https://school.tj");
    expect(courseJsonLd(course)).toMatchObject({
      "@type": "Course",
      name: "Python",
      url: course.url,
      educationalLevel: "Beginner",
      provider: { "@type": "EducationalOrganization", "@id": "https://school.tj/#organization", name: SITE_NAME },
      hasCourseInstance: { "@type": "CourseInstance", courseMode: "Online", courseWorkload: "PT3H", instructor: { "@type": "Person", name: "Kim Chin" } },
    });
  });

  it("does not invent a workload for a course without lesson times", () => {
    expect(courseJsonLd({ ...course, minutes: 0 }).hasCourseInstance).not.toHaveProperty("courseWorkload");
  });

  it("mentions a price only when the site shows prices", () => {
    expect(courseJsonLd(course)).not.toHaveProperty("offers");
    expect(courseJsonLd({ ...course, price: 0 })).toMatchObject({ offers: { price: 0, priceCurrency: "TJS", category: "Free", url: course.url } });
    expect(courseJsonLd({ ...course, price: 120 })).toMatchObject({ offers: { price: 120, category: "Paid" } });
  });
});

describe("the text under a course list", () => {
  it("exists in every language for all courses, for the MMT and for any other category", () => {
    for (const l of LOCALES) {
      const t = getDictionary(l);
      for (const intro of [catalogIntro(t), catalogIntro(t, { id: "mmt", name: "MMT" }), catalogIntro(t, { id: "math", name: "Math" })]) {
        expect(intro.title.length, l).toBeGreaterThan(15);
        expect(intro.body.length, l).toBeGreaterThanOrEqual(2);
        for (const p of intro.body) expect(p.length, `${l}: ${p}`).toBeGreaterThan(100);
        expect(JSON.stringify(intro), l).not.toMatch(/\{\w+\}/);
      }
    }
  });

  it("is about the MMT for the MMT category and names any other category", () => {
    const en = getDictionary("en");
    expect(catalogIntro(en, { id: "mmt", name: "MMT preparation" }).body.join(" ")).toContain("MMT");
    const generic = catalogIntro(en, { id: "math", name: "Mathematics" });
    expect(generic.title).toContain("Mathematics");
    expect(generic.body.join(" ")).toContain("Mathematics");
  });

  it("does not take a category whose id is called like a text for that text", () => {
    const en = getDictionary("en");
    for (const id of ["all", "generic", "byCategory", "constructor"]) expect(catalogIntro(en, { id, name: "Chess" }).title, id).toContain("Chess");
  });
});
