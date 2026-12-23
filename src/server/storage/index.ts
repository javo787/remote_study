import "server-only";
import { createHash } from "node:crypto";
import { AwsClient, AwsV4Signer } from "aws4fetch";

/**
 * Where library files live: any S3-compatible bucket (Cloudflare R2, Backblaze B2, AWS S3, MinIO). See LIBRARY.md.
 *
 * File bytes never pass through this server. The browser uploads to and downloads from the bucket with short-lived
 * signed addresses, so a 100 MB book costs the web server neither memory nor its monthly traffic.
 */

/** A file as the bucket lists it. */
export interface StoredFile {
  key: string;
  size: number;
  /** Milliseconds since 1970. */
  modified: number;
}

export interface Storage {
  /** Address the browser may PUT exactly this file to: the size and the headers are part of the signature. */
  uploadUrl(key: string, headers: Record<string, string>): Promise<string>;
  /** Address the browser may GET the file from. The same file gives the same address for an hour, so it is cached. */
  downloadUrl(key: string, response: { disposition: string; contentType: string }): Promise<string>;
  /** `null` when there is no such file. */
  size(key: string): Promise<number | null>;
  firstBytes(key: string, count: number): Promise<Uint8Array>;
  /** The bytes from `start` to `end`, both included (fewer when the file ends first). The file is never fetched whole. */
  read(key: string, start: number, end: number): Promise<Uint8Array>;
  /** Files whose key starts with `prefix`: the first `limit` of them (at most 1000), in key order. */
  list(prefix: string, limit?: number): Promise<StoredFile[]>;
  remove(key: string): Promise<void>;
  /** Whether a browser on `origin` is allowed to upload (the bucket's CORS rule). */
  allowsUploadFrom(origin: string): Promise<boolean>;
  /** Writes the CORS rule. Needs a key that may change bucket settings. */
  setCors(origins: string[]): Promise<void>;
}

export interface StorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const UPLOAD_SECONDS = 3600;
const DOWNLOAD_SECONDS = 2 * 3600;

export function storageConfig(env: Record<string, string | undefined> = process.env): StorageConfig | null {
  const endpoint = env.S3_ENDPOINT?.trim().replace(/\/+$/, "");
  const bucket = env.S3_BUCKET?.trim();
  const accessKeyId = env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  // Backblaze puts the region in the host name; R2 calls it "auto".
  const region = env.S3_REGION?.trim() || /\/\/s3\.([a-z0-9-]+)\.backblazeb2\.com/.exec(endpoint)?.[1] || "auto";
  // The bucket's own settings page shows the address with the bucket at its end; accept that form too.
  const withoutBucket = endpoint.endsWith(`.com/${bucket}`) ? endpoint.slice(0, -(bucket.length + 1)) : endpoint;
  return { endpoint: withoutBucket, bucket, region, accessKeyId, secretAccessKey };
}

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (_, dec: string, hex: string, name: string) => {
    if (name) return XML_ENTITIES[name.toLowerCase()]!;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/** The `<Contents>` of a ListObjectsV2 answer. Written by hand: the answer is flat and its four tags are all that is read. */
export function filesIn(xml: string): StoredFile[] {
  const files: StoredFile[] = [];
  for (const [, block] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const tag = (name: string) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(block!)?.[1];
    const key = tag("Key");
    const size = Number(tag("Size"));
    const modified = Date.parse(tag("LastModified") ?? "");
    if (key !== undefined && Number.isFinite(size) && Number.isFinite(modified)) files.push({ key: unescapeXml(key), size, modified });
  }
  return files;
}

export function s3Storage(config: StorageConfig, now: () => number = Date.now): Storage {
  const { endpoint, bucket, region, accessKeyId, secretAccessKey } = config;
  const credentials = { accessKeyId, secretAccessKey, service: "s3", region };
  const client = new AwsClient({ ...credentials, retries: 2 });
  const bucketUrl = `${endpoint}/${bucket}`;
  const objectUrl = (key: string) => `${bucketUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;

  async function presign(method: "GET" | "PUT", url: URL, at: number, headers?: Record<string, string>): Promise<string> {
    const datetime = new Date(at).toISOString().replace(/[:-]|\.\d{3}/g, "");
    const signer = new AwsV4Signer({ ...credentials, method, url: url.toString(), headers, datetime, signQuery: true, allHeaders: true });
    const signed = (await signer.sign()).url;
    // `URL` writes a space as "+", which not every S3-compatible service reads back as a space; %20 is what was signed.
    return `${signed.origin}${signed.pathname}${signed.search.replace(/\+/g, "%20")}`;
  }

  /** A request from this server to the bucket; anything but the expected statuses is an error. */
  async function call(url: string, init: RequestInit, expected: number[]): Promise<Response> {
    const res = await client.fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    if (expected.includes(res.status)) return res;
    const detail = (await res.text().catch(() => "")).match(/<Code>([^<]+)<\/Code>/)?.[1] ?? "";
    throw new Error(`storage ${init.method ?? "GET"} ${res.status} ${detail}`.trim());
  }

  return {
    async uploadUrl(key, headers) {
      const url = new URL(objectUrl(key));
      url.searchParams.set("X-Amz-Expires", String(UPLOAD_SECONDS));
      return presign("PUT", url, now(), headers);
    },

    async downloadUrl(key, { disposition, contentType }) {
      const url = new URL(objectUrl(key));
      url.searchParams.set("X-Amz-Expires", String(DOWNLOAD_SECONDS));
      url.searchParams.set("response-content-disposition", disposition);
      url.searchParams.set("response-content-type", contentType);
      url.searchParams.set("response-cache-control", "private, max-age=3600");
      // Signed "at the start of this hour": re-opening a book finds it in the phone's cache instead of fetching it again.
      return presign("GET", url, Math.floor(now() / 3600_000) * 3600_000);
    },

    async size(key) {
      const res = await call(objectUrl(key), { method: "HEAD" }, [200, 404]);
      return res.status === 404 ? null : Number(res.headers.get("content-length"));
    },

    async firstBytes(key, count) {
      const res = await call(objectUrl(key), { method: "GET", headers: { range: `bytes=0-${count - 1}` } }, [200, 206]);
      return new Uint8Array(await res.arrayBuffer()).subarray(0, count);
    },

    async read(key, start, end) {
      const res = await call(objectUrl(key), { method: "GET", headers: { range: `bytes=${start}-${end}` } }, [200, 206]);
      const bytes = new Uint8Array(await res.arrayBuffer());
      // A server that ignores the range sends the whole file; the piece asked for is cut out of it.
      return res.status === 206 ? bytes : bytes.subarray(start, end + 1);
    },

    async list(prefix, limit = 1000) {
      const url = new URL(bucketUrl);
      url.searchParams.set("list-type", "2");
      url.searchParams.set("prefix", prefix);
      url.searchParams.set("max-keys", String(Math.min(1000, Math.max(1, Math.floor(limit)))));
      const xml = await (await call(url.toString(), { method: "GET" }, [200])).text();
      return filesIn(xml);
    },

    async remove(key) {
      await call(objectUrl(key), { method: "DELETE" }, [200, 204, 404]);
    },

    async allowsUploadFrom(origin) {
      const url = await presign("PUT", new URL(objectUrl("cors-check")), now());
      const res = await fetch(url, {
        method: "OPTIONS",
        headers: { origin, "access-control-request-method": "PUT", "access-control-request-headers": "content-disposition,content-type" },
        signal: AbortSignal.timeout(15_000),
      });
      const allowed = res.headers.get("access-control-allow-origin");
      return res.ok && (allowed === "*" || allowed === origin);
    },

    async setCors(origins) {
      const rules = origins.map((o) => `<AllowedOrigin>${o.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</AllowedOrigin>`).join("");
      const methods = ["GET", "HEAD", "PUT"].map((m) => `<AllowedMethod>${m}</AllowedMethod>`).join("");
      const body =
        `<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><CORSRule>${rules}${methods}` +
        "<AllowedHeader>content-disposition</AllowedHeader><AllowedHeader>content-type</AllowedHeader>" +
        "<ExposeHeader>etag</ExposeHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>";
      const md5 = createHash("md5").update(body).digest("base64");
      await call(`${bucketUrl}?cors`, { method: "PUT", body, headers: { "content-md5": md5, "content-type": "application/xml" } }, [200, 204]);
    },
  };
}

/** `null` until the four S3_* variables are set: the library then shows that uploading is off. */
export function getStorage(): Storage | null {
  const config = storageConfig();
  return config ? s3Storage(config) : null;
}
