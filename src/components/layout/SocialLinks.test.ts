import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SocialLink } from "@/config/social";
import { getDictionary, LOCALES } from "@/lib/i18n";
import type { Locale } from "@/types";
import { SocialLinks } from "./SocialLinks";

const FILLED: SocialLink[] = [
  { network: "instagram", href: "https://www.instagram.com/anvil.academy/" },
  { network: "youtube", href: "" },
  { network: "telegram", href: "https://t.me/anvil_academy" },
];

const render = (links: SocialLink[], locale: Locale = "en") => renderToStaticMarkup(createElement(SocialLinks, { locale, links }));
/** The opening tags of one kind of element, e.g. every `<a ...>`. */
const tags = (html: string, name: string) => html.match(new RegExp(`<${name}[ >][^>]*>`, "g")) ?? [];

describe("SocialLinks", () => {
  it("draws nothing, not even its heading, while no address is filled in", () => {
    expect(render([{ network: "instagram", href: "" }])).toBe("");
  });

  it("links to each filled address in the order of the list and skips the empty ones", () => {
    const hrefs = tags(render(FILLED), "a").map((tag) => /href="([^"]*)"/.exec(tag)?.[1]);
    expect(hrefs).toEqual(["https://www.instagram.com/anvil.academy/", "https://t.me/anvil_academy"]);
  });

  it("opens every link in a new tab that cannot reach back into the site", () => {
    const links = tags(render(FILLED), "a");
    expect(links).toHaveLength(2);
    for (const a of links) {
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener noreferrer"');
    }
  });

  it("gives each icon-only link a name a screen reader can say, in every language", () => {
    for (const locale of LOCALES) {
      const html = render(FILLED, locale);
      expect(html, locale).toContain('aria-label="Anvil Academy — Instagram"');
      expect(html, locale).toContain('aria-label="Anvil Academy — Telegram"');
    }
  });

  it("keeps the drawn logos out of the screen reader's way", () => {
    const logos = tags(render(FILLED), "svg");
    expect(logos).toHaveLength(2);
    for (const svg of logos) expect(svg).toContain('aria-hidden="true"');
  });

  it("titles the block in the visitor's language", () => {
    const english = getDictionary("en").public.footer.social;
    for (const locale of LOCALES) {
      const title = getDictionary(locale).public.footer.social;
      expect(render(FILLED, locale), locale).toContain(`>${title}</h2>`);
      if (locale !== "en") expect(title, `${locale} still shows the English title`).not.toBe(english);
    }
  });

  it("never links to an address that is not plain https", () => {
    const unsafe: SocialLink[] = [
      { network: "instagram", href: "javascript:alert(1)" },
      { network: "telegram", href: "http://t.me/anvil" },
    ];
    expect(render(unsafe)).toBe("");
  });
});
