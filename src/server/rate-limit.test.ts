import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/cache", () => ({ getRedis: async () => null }));

import { ipFromHeaders, rateLimit, resetRateLimits } from "./rate-limit";

beforeEach(() => resetRateLimits());

describe("rateLimit (in-memory)", () => {
  it("lets `limit` hits through and refuses the next one with a retry time", async () => {
    for (let i = 0; i < 3; i++) expect((await rateLimit("k", 3, 60)).ok).toBe(true);
    const blocked = await rateLimit("k", 3, 60);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.retryAfter).toBeLessThanOrEqual(60);
  });

  it("counts each key on its own", async () => {
    await rateLimit("a", 1, 60);
    expect((await rateLimit("a", 1, 60)).ok).toBe(false);
    expect((await rateLimit("b", 1, 60)).ok).toBe(true);
  });

  it("opens a new window once the old one has ended", async () => {
    vi.useFakeTimers();
    try {
      await rateLimit("w", 1, 10);
      expect((await rateLimit("w", 1, 10)).ok).toBe(false);
      vi.advanceTimersByTime(11_000);
      expect((await rateLimit("w", 1, 10)).ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ipFromHeaders", () => {
  it("prefers Cloudflare's header, then the first X-Forwarded-For hop", () => {
    expect(ipFromHeaders(new Headers({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(ipFromHeaders(new Headers({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" }))).toBe("2.2.2.2");
    expect(ipFromHeaders(new Headers())).toBe("unknown");
  });
});
