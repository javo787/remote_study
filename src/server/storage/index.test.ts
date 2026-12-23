import { afterEach, describe, expect, it, vi } from "vitest";
import { filesIn, s3Storage, storageConfig } from "./index";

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

describe("reading a part of a file", () => {
  const storage = s3Storage(storageConfig(env)!);
  // aws4fetch hands `fetch` one signed `Request`.
  const answer = (status: number, body: BodyInit | null = null) => vi.fn(async (_request: Request) => new Response(body, { status }));
  afterEach(() => vi.unstubAllGlobals());

  it("asks for exactly the bytes wanted and hands back what came", async () => {
    const fetch = answer(206, new Uint8Array([3, 4, 5]));
    vi.stubGlobal("fetch", fetch);
    expect([...(await storage.read("imports/u/d/imp.apkg", 3, 5))]).toEqual([3, 4, 5]);
    const [request] = fetch.mock.calls[0]!;
    expect(request.url).toBe("https://account.r2.cloudflarestorage.com/library/imports/u/d/imp.apkg");
    expect(request.headers.get("range")).toBe("bytes=3-5");
    expect(request.headers.get("authorization")).toContain("AWS4-HMAC-SHA256");
  });

  it("cuts the piece out when the server ignores the range and sends the whole file", async () => {
    vi.stubGlobal("fetch", answer(200, new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])));
    expect([...(await storage.read("a.bin", 2, 4))]).toEqual([2, 3, 4]);
  });

  it("is an error when the bucket refuses", async () => {
    vi.stubGlobal("fetch", answer(416, "<Error><Code>InvalidRange</Code></Error>"));
    await expect(storage.read("a.bin", 10, 20)).rejects.toThrow("storage GET 416 InvalidRange");
  });
});

describe("listing files", () => {
  const xml = (...files: Array<[key: string, size: number, modified: string]>) =>
    `<?xml version="1.0"?><ListBucketResult><Name>library</Name><Prefix>imports/</Prefix><KeyCount>${files.length}</KeyCount>` +
    files.map(([key, size, at]) => `<Contents><Key>${key}</Key><LastModified>${at}</LastModified><ETag>&quot;abc&quot;</ETag><Size>${size}</Size><StorageClass>STANDARD</StorageClass></Contents>`).join("") +
    "</ListBucketResult>";
  afterEach(() => vi.unstubAllGlobals());

  it("reads the keys, sizes and times from the answer", () => {
    expect(filesIn(xml(["imports/u/d/a.apkg", 1234, "2026-12-20T10:00:00.000Z"], ["imports/u/d/b&amp;c.apkg", 5, "2026-12-19T09:30:00Z"]))).toEqual([
      { key: "imports/u/d/a.apkg", size: 1234, modified: Date.parse("2026-12-20T10:00:00Z") },
      { key: "imports/u/d/b&c.apkg", size: 5, modified: Date.parse("2026-12-19T09:30:00Z") },
    ]);
    expect(filesIn("<ListBucketResult><KeyCount>0</KeyCount></ListBucketResult>")).toEqual([]);
  });

  it("skips an entry it cannot read instead of failing the whole list", () => {
    expect(filesIn(xml(["ok", 1, "2026-12-20T10:00:00Z"], ["bad", 1, "not a date"]))).toEqual([{ key: "ok", size: 1, modified: Date.parse("2026-12-20T10:00:00Z") }]);
    expect(filesIn("<Contents><Key>&#9999999;x&#x41;</Key><LastModified>2026-12-20T10:00:00Z</LastModified><Size>1</Size></Contents>")[0]?.key).toBe("xA");
  });

  it("asks the bucket for the keys under one prefix", async () => {
    const fetch = vi.fn(async (_request: Request) => new Response(xml(["imports/u/d/a.apkg", 9, "2026-12-20T10:00:00Z"]), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const files = await s3Storage(storageConfig(env)!).list("imports/", 5000);
    expect(files.map((f) => f.key)).toEqual(["imports/u/d/a.apkg"]);
    const url = new URL(fetch.mock.calls[0]![0].url);
    expect(url.origin + url.pathname).toBe("https://account.r2.cloudflarestorage.com/library");
    expect(Object.fromEntries(url.searchParams)).toEqual({ "list-type": "2", prefix: "imports/", "max-keys": "1000" });
  });
});
