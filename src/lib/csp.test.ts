import { describe, expect, it } from "vitest";
import { buildCsp } from "./csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("buildCsp", () => {
  it("forbids framing, plugins and <base> tricks", () => {
    const csp = buildCsp();
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "base-uri")).toBe("base-uri 'self'");
  });

  it("allows eval only in development", () => {
    expect(directive(buildCsp(), "script-src")).not.toContain("unsafe-eval");
    expect(directive(buildCsp({ dev: true }), "script-src")).toContain("'unsafe-eval'");
  });

  it("leaves form-action out so the Meet/Zoom redirect after \"Start broadcast\" still works", () => {
    expect(buildCsp()).not.toContain("form-action");
  });

  it("adds the configured storage endpoint and a custom Firebase auth domain", () => {
    const csp = buildCsp({ env: { S3_ENDPOINT: "https://s3.example-storage.com/bucket", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "login.anvil.tj" } });
    expect(directive(csp, "connect-src")).toContain("https://s3.example-storage.com");
    expect(directive(csp, "frame-src")).toContain("https://login.anvil.tj");
  });

  it("ignores a hostile or malformed environment value instead of widening the policy", () => {
    const csp = buildCsp({ env: { S3_ENDPOINT: "http://insecure.test", NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "x.com; script-src *" } });
    expect(csp).not.toContain("insecure.test");
    expect(csp).not.toContain("script-src *");
  });

  it("keeps Firebase sign-in, YouTube and Cloudinary working", () => {
    const csp = buildCsp();
    expect(directive(csp, "script-src")).toContain("https://apis.google.com");
    expect(directive(csp, "frame-src")).toContain("https://www.youtube-nocookie.com");
    expect(directive(csp, "frame-src")).toContain("https://*.firebaseapp.com");
    expect(directive(csp, "img-src")).toContain("https://res.cloudinary.com");
    expect(directive(csp, "connect-src")).toContain("https://api.cloudinary.com");
  });
});
