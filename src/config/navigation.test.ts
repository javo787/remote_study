import { describe, expect, it } from "vitest";
import { navFor } from "./navigation";

const ids = (groups: ReturnType<typeof navFor>) => groups.flatMap((g) => g.items.map((i) => i.id));

describe("navFor", () => {
  it("hides the finance page and its empty group while payments are off", () => {
    const off = navFor("admin", false);
    expect(ids(off)).not.toContain("finance");
    expect(off.some((g) => g.id === "finance")).toBe(false);
    expect(ids(off)).toContain("certificates");
  });

  it("brings finance back when payments are on", () => {
    expect(ids(navFor("admin", true))).toContain("finance");
  });

  it("leaves the menus of the other roles alone", () => {
    for (const role of ["student", "teacher", "senior", "mentor"] as const) {
      expect(navFor(role, false)).toEqual(navFor(role, true));
    }
  });
});
