import { describe, expect, it } from "vitest";
import { parseWorkLink } from "./safe-link";

describe("parseWorkLink", () => {
  it("accepts a plain https address", () => {
    expect(parseWorkLink(" https://docs.google.com/document/d/abc ")).toBe("https://docs.google.com/document/d/abc");
  });
  it("refuses anything else a teacher should not open", () => {
    for (const bad of ["http://example.com", "javascript:alert(1)", "data:text/html,hi", "ftp://x.test/a", "https://user:pw@example.com", "example.com", "", "   ", `https://x.test/${"a".repeat(500)}`]) {
      expect(parseWorkLink(bad), bad).toBeNull();
    }
    expect(parseWorkLink(undefined)).toBeNull();
  });
});
