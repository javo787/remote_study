import { describe, expect, it } from "vitest";
import { EMPTY_MEMORY, parseMemory, resolveMode, shouldAutoOffer, type Environment, type InstallMemory } from "./install-logic";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
const env = (over: Partial<Environment>): Environment => ({ standalone: false, hasPrompt: false, userAgent: ANDROID, platform: "Linux armv8l", maxTouchPoints: 5, ...over });
const mem = (over: Partial<InstallMemory>): InstallMemory => ({ ...EMPTY_MEMORY, ...over });
const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

describe("resolveMode", () => {
  it("is installed when running as an app", () => expect(resolveMode(env({ standalone: true, hasPrompt: true }))).toBe("installed"));
  it("is native when the browser offered its install dialog", () => expect(resolveMode(env({ hasPrompt: true }))).toBe("native"));
  it("is none when nothing can be installed", () => expect(resolveMode(env({}))).toBe("none"));
  it("is ios for Safari on iPhone", () => expect(resolveMode(env({ userAgent: IPHONE, platform: "iPhone" }))).toBe("ios"));
  it("treats an iPad that looks like a Mac as ios", () =>
    expect(resolveMode(env({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 5 }))).toBe("ios"));
  it("does not mistake a real Mac for an iPad", () =>
    expect(resolveMode(env({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 0 }))).toBe("none"));
  it("spots a browser inside Instagram on iPhone", () =>
    expect(resolveMode(env({ userAgent: `${IPHONE} Instagram 320.0`, platform: "iPhone" }))).toBe("ios-inapp"));
});

describe("shouldAutoOffer", () => {
  it("offers right after registration", () => expect(shouldAutoOffer(mem({}), true, NOW)).toBe(true));
  it("offers after registration even if it was snoozed before", () => expect(shouldAutoOffer(mem({ dismissed: 3, lastDismissedAt: NOW }), true, NOW)).toBe(true));
  it("never offers once installed", () => expect(shouldAutoOffer(mem({ installed: true }), true, NOW)).toBe(false));
  it("waits for the second visit", () => {
    expect(shouldAutoOffer(mem({ visits: 1 }), false, NOW)).toBe(false);
    expect(shouldAutoOffer(mem({ visits: 2 }), false, NOW)).toBe(true);
  });
  it("does not repeat an offer that was shown but not answered", () => expect(shouldAutoOffer(mem({ visits: 5, offeredAt: NOW - DAY }), false, NOW)).toBe(false));
  it("stays quiet 7 days after the first 'not now', then 30 after the second", () => {
    expect(shouldAutoOffer(mem({ dismissed: 1, lastDismissedAt: NOW - 6 * DAY }), false, NOW)).toBe(false);
    expect(shouldAutoOffer(mem({ dismissed: 1, lastDismissedAt: NOW - 7 * DAY }), false, NOW)).toBe(true);
    expect(shouldAutoOffer(mem({ dismissed: 2, lastDismissedAt: NOW - 29 * DAY }), false, NOW)).toBe(false);
    expect(shouldAutoOffer(mem({ dismissed: 2, lastDismissedAt: NOW - 30 * DAY }), false, NOW)).toBe(true);
  });
  it("stops after the third 'not now'", () => expect(shouldAutoOffer(mem({ dismissed: 3, lastDismissedAt: NOW - 365 * DAY }), false, NOW)).toBe(false));
});

describe("parseMemory", () => {
  it("starts empty", () => expect(parseMemory(null)).toEqual(EMPTY_MEMORY));
  it("survives garbage", () => expect(parseMemory("{nope")).toEqual(EMPTY_MEMORY));
  it("ignores values of the wrong type", () => expect(parseMemory('{"dismissed":"x","visits":-4,"installed":"yes"}')).toEqual(EMPTY_MEMORY));
  it("reads what it wrote", () => {
    const m = mem({ dismissed: 2, lastDismissedAt: 5, visits: 7, offeredAt: 9, installed: true });
    expect(parseMemory(JSON.stringify(m))).toEqual(m);
  });
});
