import { expect, it } from "vitest";
import { makeCode, noFinalDot, onlyKnownNumbers, readCode } from "./guardian-code";

it("accepts its own code, rejects forged and expired ones", () => {
  const code = makeCode("u_1", "s", 0);
  expect(readCode(code, "s", 0)).toBe("u_1");
  expect(readCode(code.replace("u_1", "u_2"), "s", 0)).toBeNull();
  expect(readCode(code, "s", 8 * 86_400_000)).toBeNull();
});

it("rejects invented numbers", () => {
  expect(onlyKnownNumbers("был на 3 из 4", "Уроки: 3 из 4")).toBe(true);
  expect(onlyKnownNumbers("оценка 5", "Уроки: 3 из 4")).toBe(false);
});

it("drops only a single final full stop", () => {
  expect(noFinalDot("Да, был.\n")).toBe("Да, был");
  expect(noFinalDot("Посмотрим...")).toBe("Посмотрим...");
});
