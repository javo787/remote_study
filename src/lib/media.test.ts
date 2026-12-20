import { describe, expect, it } from "vitest";


describe("smaller pictures for lists", () => {
  it("asks Cloudinary for the small size of our own covers and avatars, and leaves other addresses alone", async () => {
    const { avatarThumb, coverThumb } = await import("./media");
    const cover = "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_fill,g_auto,w_960,h_540/anvil/cover/u1/abc";
    expect(coverThumb(cover)).toBe("https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_fill,g_auto,w_480,h_270/anvil/cover/u1/abc");
    const avatar = "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_fill,g_auto,w_256,h_256/anvil/avatar/u1/abc";
    expect(avatarThumb(avatar)).toContain("w_96,h_96");
    expect(coverThumb("https://example.com/own.jpg")).toBe("https://example.com/own.jpg");
    expect(avatarThumb("/avatars/a.png")).toBe("/avatars/a.png");
  });
});
