import { describe, expect, it } from "vitest";
import { en } from "./en";
import { ru } from "./ru";
import { tg } from "./tg";
import { uz } from "./uz";

/** Every string of a nested dictionary section, by its path. */
function strings(node: unknown, path = ""): Array<[string, string]> {
  if (typeof node === "string") return [[path, node]];
  if (node && typeof node === "object") return Object.entries(node).flatMap(([key, value]) => strings(value, path ? `${path}.${key}` : key));
  return [];
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("the flashcards dictionary", () => {
  const english = new Map(strings(en.cards));

  it("is large enough to be the real thing", () => {
    expect(english.size).toBeGreaterThan(150);
  });

  for (const [name, dictionary] of [["ru", ru], ["tg", tg], ["uz", uz]] as const) {
    it(`${name} has every string, with the same placeholders`, () => {
      const own = new Map(strings(dictionary.cards));
      expect([...own.keys()].sort()).toEqual([...english.keys()].sort());
      for (const [key, text] of own) {
        expect(text.trim(), key).not.toBe("");
        expect(placeholders(text), key).toEqual(placeholders(english.get(key)!));
      }
    });
  }

  it("never puts a number in front of a counted word, which would need agreement in other languages", () => {
    // "{n} cards" breaks in Russian, Tajik and Uzbek for some numbers; a label and then the number does not.
    for (const [key, text] of english) {
      expect(text, key).not.toMatch(/\{n\}\s+(cards|answers|students|days|minutes)\b/i);
    }
  });
});
