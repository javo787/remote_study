import { describe, expect, it } from "vitest";
import { currencyLabel, formatCurrency } from "./date";

describe("money is written in Tajik somoni", () => {
  it("puts the unit after the number, with a non-breaking space", () => {
    expect(formatCurrency(149.99, "ru")).toBe("149,99 смн");
    expect(formatCurrency(150, "ru")).toBe("150 смн");
    expect(formatCurrency(89.9, "tg")).toMatch(/^89[.,]90 смн$/);
    expect(formatCurrency(1200, "uz")).toMatch(/^1\D?200 smn$/);
    expect(formatCurrency(0.5, "en")).toBe("0.50 TJS");
  });

  it("never shows a dollar sign", () => {
    for (const l of ["en", "ru", "tg", "uz"] as const) {
      expect(formatCurrency(1234.5, l)).not.toMatch(/[$]|USD/);
      expect(currencyLabel(l)).not.toMatch(/[$]|USD/);
    }
  });
});
