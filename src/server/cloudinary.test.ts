import { afterEach, describe, expect, it, vi } from "vitest";
import { sweepUploads } from "./cloudinary";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sweepUploads", () => {
  it("deletes only old files of known users that nothing points to", async () => {
    vi.stubEnv("CLOUDINARY_URL", "cloudinary://1:s@demo");
    const old = "2026-01-01T00:00:00Z";
    const files = [
      { public_id: "anvil/video/u1/used", created_at: old },
      { public_id: "anvil/video/u1/orphan", created_at: old },
      { public_id: "anvil/video/u1/fresh", created_at: new Date().toISOString() },
      { public_id: "anvil/video/stranger/x", created_at: old },
    ];
    const fetch = vi.fn(async (url: string, init?: RequestInit) =>
      Response.json({ resources: !init?.method && url.includes("/video/") ? files : [] }),
    );
    vi.stubGlobal("fetch", fetch);
    const courses = [{ modules: [{ lessons: [{ youtubeId: "https://res.cloudinary.com/demo/video/upload/q_auto/anvil/video/u1/used.mp4" }] }] }];

    expect(await sweepUploads([{ id: "u1" }], courses)).toBe(1);
    const gone = fetch.mock.calls.filter(([, init]) => init?.method === "DELETE").map(([url]) => decodeURIComponent(url));
    expect(gone).toHaveLength(1);
    expect(gone[0]).toContain("public_ids[]=anvil/video/u1/orphan&invalidate");
  });
});
