import { describe, expect, it } from "vitest";
import * as site from "../../src/lib/date";
import * as phone from "../src/shims/date";

describe("the phone's date helpers answer as the site's do", () => {
  it("for days around midnight and the year's end", () => {
    for (const iso of ["2026-03-01T18:59:59Z", "2026-03-01T19:00:00Z", "2026-03-02T00:00:00Z", "2026-12-31T19:30:00Z", "2028-02-28T20:00:00Z"]) {
      const at = new Date(iso);
      expect(phone.dayKey(at)).toBe(site.dayKey(at));
      expect(phone.addDays(phone.dayKey(at), 1)).toBe(site.addDays(site.dayKey(at), 1));
      expect(phone.zonedToInstant(phone.dayKey(at), 5, 0)).toEqual(site.zonedToInstant(site.dayKey(at), 5, 0));
    }
  });
});
