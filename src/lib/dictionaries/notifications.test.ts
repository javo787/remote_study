import { describe, expect, it } from "vitest";
import { getDictionary, LOCALES } from "@/lib/i18n";
import { renderNotification } from "@/lib/notifications";
import { en } from "./en";
import { ru } from "./ru";
import { tg } from "./tg";
import { uz } from "./uz";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

type Texts = Record<string, { title?: string; body?: string } | undefined>;
/** What a language words itself: the translations are partial, a missing text is shown in English. */
const kindsOf = (dictionary: { notifications?: { kinds?: unknown } }) => (dictionary.notifications?.kinds ?? {}) as Texts;

describe("the notification texts", () => {
  const english = kindsOf(en);

  for (const [name, dictionary] of [["ru", ru], ["tg", tg], ["uz", uz]] as const) {
    it(`${name} words every kind itself, with the same placeholders as English`, () => {
      const own = kindsOf(dictionary);
      expect(Object.keys(own).sort()).toEqual(Object.keys(english).sort());
      for (const kind of Object.keys(english)) {
        expect(own[kind]?.title?.trim(), `${kind} title`).toBeTruthy();
        expect(own[kind]?.body?.trim(), `${kind} body`).toBeTruthy();
        expect(placeholders(own[kind]?.title ?? ""), `${kind} title`).toEqual(placeholders(english[kind]?.title ?? ""));
        expect(placeholders(own[kind]?.body ?? ""), `${kind} body`).toEqual(placeholders(english[kind]?.body ?? ""));
      }
    });
  }

  it("names the number of cards in a card reminder, and the days as well when the streak is at risk", () => {
    for (const dictionary of [en, ru, tg, uz]) {
      const kinds = kindsOf(dictionary);
      expect(placeholders(kinds["cards-remind"]?.body ?? "")).toEqual(["count"]);
      expect(placeholders(kinds["cards-streak"]?.body ?? "")).toEqual(["count", "days"]);
    }
  });

  it("fills the numbers in, in every language, and leaves no placeholder behind", () => {
    for (const locale of LOCALES) {
      const t = getDictionary(locale);
      for (const [kind, params] of [["cards-remind", { count: "12" }], ["cards-streak", { count: "12", days: "5" }]] as const) {
        const { title, body } = renderNotification(t, kind, params);
        expect(`${title} ${body}`, `${locale} ${kind}`).not.toMatch(/[{}]/);
        expect(body, `${locale} ${kind}`).toContain("12");
        if (kind === "cards-streak") expect(body, `${locale} ${kind}`).toContain("5");
      }
    }
  });
});
