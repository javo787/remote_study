import { describe, expect, it } from "vitest";
import { s3Storage, storageConfig } from "./index";

const env = { S3_ENDPOINT: "https://account.r2.cloudflarestorage.com/", S3_BUCKET: "library", S3_ACCESS_KEY_ID: "key", S3_SECRET_ACCESS_KEY: "secret" };

describe("storage settings", () => {
  it("is off until all four values are there", () => {
    expect(storageConfig({})).toBeNull();
    for (const name of Object.keys(env)) expect(storageConfig({ ...env, [name]: " " }), name).toBeNull();
  });

  it("works out the region: Backblaze names it in the address, R2 uses auto", () => {
    expect(storageConfig(env)).toMatchObject({ region: "auto", endpoint: "https://account.r2.cloudflarestorage.com" });
    expect(storageConfig({ ...env, S3_ENDPOINT: "https://s3.eu-central-003.backblazeb2.com" })?.region).toBe("eu-central-003");
    expect(storageConfig({ ...env, S3_REGION: "weur" })?.region).toBe("weur");
  });

  it("takes the address with the bucket at its end, as the bucket's settings page shows it", () => {
    expect(storageConfig({ ...env, S3_ENDPOINT: "https://account.r2.cloudflarestorage.com/library/" })?.endpoint).toBe("https://account.r2.cloudflarestorage.com");
    expect(storageConfig({ ...env, S3_ENDPOINT: "http://127.0.0.1:4569" })?.endpoint).toBe("http://127.0.0.1:4569");
  });
});

describe("signed addresses", () => {
  const config = storageConfig(env)!;

  it("lets the browser upload exactly the announced file: its size and headers are signed", async () => {
    const url = new URL(await s3Storage(config).uploadUrl("materials/2026/mat_1.pdf", { "content-type": "application/pdf", "content-disposition": "inline", "content-length": "42" }));
    expect(url.origin + url.pathname).toBe("https://account.r2.cloudflarestorage.com/library/materials/2026/mat_1.pdf");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-disposition;content-length;content-type;host");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(url.toString()).not.toContain("secret");
  });

  it("gives the same download address for an hour, so the phone can reuse the file", async () => {
    const at = (iso: string) => s3Storage(config, () => Date.parse(iso)).downloadUrl("materials/2026/mat_1.pdf", { disposition: "attachment; filename=\"a.pdf\"", contentType: "application/pdf" });
    const first = await at("2026-12-17T10:05:00Z");
    expect(await at("2026-12-17T10:59:59Z")).toBe(first);
    expect(await at("2026-12-17T11:00:00Z")).not.toBe(first);
    // A space travels as %20, exactly as it was signed.
    expect(first).not.toContain("+");
    const url = new URL(first);
    expect(url.searchParams.get("response-content-disposition")).toBe('attachment; filename="a.pdf"');
    expect(url.searchParams.get("X-Amz-Date")).toBe("20261217T100000Z");
    // Signed two hours ahead of the start of the hour: at least one hour remains whenever it is handed out.
    expect(url.searchParams.get("X-Amz-Expires")).toBe("7200");
  });
});
