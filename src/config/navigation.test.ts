import { describe, expect, it } from "vitest";
import { AREA_ROLES, can, ROLES } from "@/lib/rbac";
import { navFor } from "./navigation";

const ids = (groups: ReturnType<typeof navFor>) => groups.flatMap((g) => g.items.map((i) => i.id));
const items = (groups: ReturnType<typeof navFor>) => groups.flatMap((g) => g.items);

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

  it("gives everyone who may use the flashcards a way to them from the menu", () => {
    for (const role of ROLES) {
      const usesCards = can(role, "cards:study") || can(role, "cards:manage");
      expect(ids(navFor(role, true)).includes("cards"), role).toBe(usesCards);
    }
  });

  it("takes the admin to the deck pages of the instructor area, which admins may open", () => {
    const link = items(navFor("admin", false)).find((i) => i.id === "cards");
    expect(link?.href).toBe("/teacher/cards");
    expect(AREA_ROLES.teacher).toContain("admin");
  });
});
