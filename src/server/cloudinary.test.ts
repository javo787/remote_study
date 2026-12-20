import { afterEach, describe, expect, it, vi } from "vitest";
import { deliveryUrl, sweepUploads, workPhotoUrl } from "./cloudinary";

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

describe("photos of student work", () => {
  it("are delivered large enough to read handwriting, and only from the owner's folder", () => {
    vi.stubEnv("CLOUDINARY_URL", "cloudinary://1:s@demo");
    const url = deliveryUrl("work", "u1", "anvil/work/u1/abc");
    expect(url).toBe("https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1600/anvil/work/u1/abc");
    expect(deliveryUrl("work", "u1", "anvil/work/u2/abc")).toBeUndefined();
    expect(workPhotoUrl("u1", url)).toBe(url);
    expect(workPhotoUrl("u2", url)).toBeUndefined();
    expect(workPhotoUrl("u1", 42)).toBeUndefined();
  });

  it("are kept by the clean-up while a submission points to them, and swept when nothing does", async () => {
    vi.stubEnv("CLOUDINARY_URL", "cloudinary://1:s@demo");
    const old = "2026-01-01T00:00:00Z";
    const files = [
      { public_id: "anvil/work/u1/kept", created_at: old },
      { public_id: "anvil/work/u1/replaced", created_at: old },
      { public_id: "anvil/work/u1/draft", created_at: new Date().toISOString() },
    ];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => Response.json({ resources: !init?.method && url.includes("/image/") ? files : [] }));
    vi.stubGlobal("fetch", fetch);
    const submissions = [{ images: ["https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1600/anvil/work/u1/kept"] }];
    expect(await sweepUploads([{ id: "u1" }], [[], submissions])).toBe(1);
    const gone = fetch.mock.calls.filter(([, init]) => init?.method === "DELETE").map(([url]) => decodeURIComponent(url));
    expect(gone[0]).toContain("public_ids[]=anvil/work/u1/replaced&invalidate");
    expect(gone[0]).not.toContain("kept");
    expect(gone[0]).not.toContain("draft"); // a photo uploaded an hour ago may belong to a form that is still open
  });
});
