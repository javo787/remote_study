import { describe, expect, it } from "vitest";
import { navigationTarget, type AnchorLike, type ClickLike } from "./nav-track";

const here = { origin: "https://anvil.test", pathname: "/ru/teacher" };
const click = (over: Partial<ClickLike> = {}): ClickLike => ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...over });
const link = (href: string, attrs: Record<string, string> = {}): AnchorLike => ({
  href,
  target: attrs.target,
  hasAttribute: (name) => name in attrs,
});

describe("navigationTarget", () => {
  it("returns the path of a link to another page of this site", () => {
    expect(navigationTarget(click(), link("https://anvil.test/ru/teacher/courses"), here)).toBe("/ru/teacher/courses");
    expect(navigationTarget(click(), link("/ru/teacher/courses?tab=live"), here)).toBe("/ru/teacher/courses");
  });

  it("ignores clicks the browser handles itself", () => {
    for (const over of [{ button: 1 }, { button: 2 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) {
      expect(navigationTarget(click(over), link("/ru/teacher/courses"), here)).toBeNull();
    }
    expect(navigationTarget(click(), link("/ru/teacher/courses", { target: "_blank" }), here)).toBeNull();
    expect(navigationTarget(click(), link("/ru/teacher/courses", { download: "" }), here)).toBeNull();
  });

  it("ignores links that do not replace the page: same page, hash, query only, other sites, API and file routes", () => {
    expect(navigationTarget(click(), link("/ru/teacher"), here)).toBeNull();
    expect(navigationTarget(click(), link("/ru/teacher#top"), here)).toBeNull();
    expect(navigationTarget(click(), link("/ru/teacher?page=2"), here)).toBeNull();
    expect(navigationTarget(click(), link("https://example.com/ru/teacher/courses"), here)).toBeNull();
    expect(navigationTarget(click(), link("/api/certificates/1/pdf"), here)).toBeNull();
    expect(navigationTarget(click(), link("/ru/teacher/courses", { "data-no-progress": "" }), here)).toBeNull();
  });

  it("copes with no link and with a broken address", () => {
    expect(navigationTarget(click(), null, here)).toBeNull();
    expect(navigationTarget(click(), link("http://[bad"), here)).toBeNull();
  });

  it("lets a target of _self count", () => {
    expect(navigationTarget(click(), link("/ru/teacher/courses", { target: "_self" }), here)).toBe("/ru/teacher/courses");
  });
});
