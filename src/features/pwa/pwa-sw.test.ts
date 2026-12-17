import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openStore } from "@/features/cards/offline/idb-store";

/**
 * `public/pwa-sw.js` as shipped, run in a bare context that has only what a service worker has: a Cache API, a fetch
 * that the test controls, and the events the browser would fire. What matters here is what the worker keeps on the phone
 * and what it never does: the study screen has to open with no connection, and nothing else that depends on who is
 * signed in may ever be stored.
 */
const worker = readFileSync(new URL("../../../public/pwa-sw.js", import.meta.url), "utf8");
const cardsSync = readFileSync(new URL("../../../public/cards-sync.js", import.meta.url), "utf8");

const ORIGIN = "https://anvil.test";
const hrefOf = (input: string | { url: string }) => new URL(typeof input === "string" ? input : input.url, ORIGIN).href;

class FakeCache {
  readonly entries = new Map<string, Response>();
  constructor(private readonly get: (url: string) => Promise<Response>) {}
  async match(input: string | { url: string }) {
    return this.entries.get(hrefOf(input))?.clone();
  }
  async put(input: string | { url: string }, response: Response) {
    this.entries.set(hrefOf(input), response);
  }
  async delete(input: string | { url: string }) {
    return this.entries.delete(hrefOf(input));
  }
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }));
  }
  async addAll(urls: string[]) {
    for (const url of urls) this.entries.set(hrefOf(url), await this.get(url));
  }
  texts = async () => Object.fromEntries(await Promise.all([...this.entries].map(async ([k, v]) => [k, await v.clone().text()])));
}

class FakeCaches {
  readonly stores = new Map<string, FakeCache>();
  constructor(private readonly get: (url: string) => Promise<Response>) {}
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache(this.get));
    return this.stores.get(name)!;
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
  async match(input: string | { url: string }) {
    for (const store of this.stores.values()) {
      const hit = await store.match(input);
      if (hit) return hit;
    }
    return undefined;
  }
  /** What a cache holds, by address. */
  of(name: string): string[] {
    return [...(this.stores.get(name)?.entries.keys() ?? [])].map((href) => href.replace(ORIGIN, ""));
  }
}

type Listener = (event: Record<string, unknown>) => void;
type Network = (input: { url: string }, init?: { credentials?: string }) => Promise<Response>;

const page = (text: string, status = 200) => new Response(text, { status, headers: { "content-type": "text/html" } });
const nav = (path: string) => ({ url: ORIGIN + path, method: "GET", mode: "navigate" });
const asset = (path: string, method = "GET") => ({ url: ORIGIN + path, method, mode: "no-cors" });
const later = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function boot(options: { importFails?: boolean; withCardsSync?: boolean; indexedDB?: IDBFactory } = {}) {
  const listeners: Record<string, Listener[]> = {};
  const timers: Array<() => void> = [];
  const calls: Array<{ url: string; credentials?: string }> = [];
  const net: { run: Network } = { run: async () => page("network") };
  const get = async (url: string) => net.run({ url: hrefOf(url) });
  const caches = new FakeCaches(get);
  const claim = vi.fn(async () => {});
  const skipWaiting = vi.fn(async () => {});

  const scope: Record<string, unknown> = {
    location: new URL(ORIGIN + "/"),
    addEventListener: (type: string, fn: Listener) => (listeners[type] ??= []).push(fn),
    caches,
    fetch: async (input: { url: string } | string, init?: { credentials?: string }) => {
      const url = typeof input === "string" ? input : input.url;
      calls.push({ url: url.replace(ORIGIN, ""), credentials: init?.credentials });
      return net.run({ url }, init);
    },
    skipWaiting,
    clients: { claim, matchAll: async () => [] },
    setTimeout: (run: () => void) => timers.push(run),
    URL,
    Response,
    indexedDB: options.indexedDB,
    importScripts: (url: string) => {
      if (options.importFails) throw new Error("blocked");
      if (url !== "/cards-sync.js") throw new Error(`unexpected import ${url}`);
      if (options.withCardsSync) vm.runInContext(cardsSync, context);
    },
  };
  scope.self = scope;
  const context = vm.createContext(scope);
  vm.runInContext(worker, context);

  /** Fires an event the way the browser does, and keeps what the worker asked to wait for or to answer. */
  const fire = (type: string, props: Record<string, unknown> = {}) => {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    const event = { ...props, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = Promise.resolve(p)) };
    for (const fn of listeners[type] ?? []) fn(event);
    return { waits, answered: Boolean(answer), response: () => answer!, settle: () => Promise.all(waits) };
  };

  return { scope, caches, net, calls, timers, claim, skipWaiting, fire, listeners };
}

describe("the service worker", () => {
  describe("installing", () => {
    it("keeps the offline page and the icons, and takes over without waiting", async () => {
      const sw = boot();
      await sw.fire("install").settle();
      expect(sw.caches.of("anvil-shell-v2")).toEqual(["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"]);
      expect(sw.skipWaiting).toHaveBeenCalled();
    });

    it("clears out the caches of its older versions and nobody else's, but never the study copy", async () => {
      const sw = boot();
      for (const name of ["anvil-static-v1", "anvil-shell-v1", "anvil-images-v1", "anvil-static-v2", "anvil-study-v1", "workbox-precache"]) await sw.caches.open(name);
      await sw.fire("activate").settle();
      expect([...sw.caches.stores.keys()].sort()).toEqual(["anvil-static-v2", "anvil-study-v1", "workbox-precache"]);
      expect(sw.claim).toHaveBeenCalled();
    });
  });

  describe("the study screen", () => {
    it("keeps one copy of it, whatever the query string or the slash at the end", async () => {
      const sw = boot();
      sw.net.run = async () => page("shell 1");
      const first = sw.fire("fetch", { request: nav("/ru/study?deck=abc") });
      expect(await (await first.response()).text()).toBe("shell 1");
      await sw.fire("fetch", { request: nav("/ru/study/") }).response();
      await sw.fire("fetch", { request: nav("/ru/study") }).response();
      expect(sw.caches.of("anvil-study-v1")).toEqual(["/ru/study"]);
    });

    it("opens it from the phone when there is no connection, for any query", async () => {
      const sw = boot();
      await sw.fire("fetch", { request: nav("/ru/study") }).response();
      sw.net.run = async () => {
        throw new TypeError("Failed to fetch");
      };
      for (const path of ["/ru/study", "/ru/study?deck=xyz", "/ru/study/"]) {
        const res = await sw.fire("fetch", { request: nav(path) }).response();
        expect(await res.text()).toBe("network");
      }
    });

    it("keeps a copy for each language, and only for the four languages", async () => {
      const sw = boot();
      for (const path of ["/en/study", "/ru/study", "/tg/study", "/uz/study", "/de/study", "/ru/study/extra", "/study"]) await sw.fire("fetch", { request: nav(path) }).response();
      expect(sw.caches.of("anvil-study-v1").sort()).toEqual(["/en/study", "/ru/study", "/tg/study", "/uz/study"]);
    });

    it("prefers the network while it answers, and keeps what it said", async () => {
      const sw = boot();
      sw.net.run = async () => page("old shell");
      await sw.fire("fetch", { request: nav("/ru/study") }).response();
      sw.net.run = async () => page("new shell");
      const run = sw.fire("fetch", { request: nav("/ru/study") });
      expect(await (await run.response()).text()).toBe("new shell");
      await run.settle();
      expect(await (await sw.caches.open("anvil-study-v1")).texts()).toEqual({ [`${ORIGIN}/ru/study`]: "new shell" });
    });

    it("does not make the student wait on a network that does not answer: the copy opens, and the network still updates it", async () => {
      const sw = boot();
      await sw.fire("fetch", { request: nav("/ru/study") }).response();
      let arrive!: (r: Response) => void;
      sw.net.run = () => new Promise<Response>((resolve) => (arrive = resolve));

      const run = sw.fire("fetch", { request: nav("/ru/study") });
      await vi.waitFor(() => expect(sw.timers.length).toBe(1));
      sw.timers[0]!();
      expect(await (await run.response()).text()).toBe("network");

      arrive(page("late shell"));
      await run.settle();
      expect(await (await sw.caches.open("anvil-study-v1")).texts()).toEqual({ [`${ORIGIN}/ru/study`]: "late shell" });
    });

    it.each([500, 502, 503])("opens the copy when the server answers %i, and does not keep that answer", async (status) => {
      const sw = boot();
      sw.net.run = async () => page("good shell");
      await sw.fire("fetch", { request: nav("/ru/study") }).response();
      sw.net.run = async () => page("bad gateway", status);
      const run = sw.fire("fetch", { request: nav("/ru/study") });
      expect(await (await run.response()).text()).toBe("good shell");
      await run.settle();
      expect(await (await sw.caches.open("anvil-study-v1")).texts()).toEqual({ [`${ORIGIN}/ru/study`]: "good shell" });
    });

    it("shows the server's answer when there is no copy, even an error, and keeps only a good one", async () => {
      const sw = boot();
      sw.net.run = async () => page("down", 503);
      const res = await sw.fire("fetch", { request: nav("/ru/study") }).response();
      expect(res.status).toBe(503);
      expect(sw.caches.of("anvil-study-v1")).toEqual([]);
    });

    it("sends the offline page when there is neither a copy nor a connection", async () => {
      const sw = boot();
      sw.net.run = async (input) => (input.url.endsWith("/offline.html") ? page("offline page") : new Response("icon"));
      await sw.fire("install").settle();
      sw.net.run = async () => {
        throw new TypeError("Failed to fetch");
      };
      const res = await sw.fire("fetch", { request: nav("/ru/study") }).response();
      expect(await res.text()).toBe("offline page");
    });

    it("has nothing to send, and says so, when not even the offline page was kept", async () => {
      const sw = boot();
      sw.net.run = async () => {
        throw new TypeError("Failed to fetch");
      };
      const res = await sw.fire("fetch", { request: nav("/ru/study") }).response();
      expect(res.type).toBe("error");
    });
  });

  describe("everything else", () => {
    it("never keeps a page that depends on who is signed in: the network first, the offline page when it is gone", async () => {
      const sw = boot();
      sw.net.run = async (input) => (input.url.endsWith("/offline.html") ? page("offline page") : page("cabinet of Aziza"));
      await sw.fire("install").settle();
      const online = await sw.fire("fetch", { request: nav("/ru/dashboard") }).response();
      expect(await online.text()).toBe("cabinet of Aziza");

      sw.net.run = async () => {
        throw new TypeError("Failed to fetch");
      };
      const offline = await sw.fire("fetch", { request: nav("/ru/dashboard") }).response();
      expect(await offline.text()).toBe("offline page");

      const kept = [...sw.caches.stores.values()].flatMap((c) => [...c.entries.keys()]);
      expect(kept.filter((k) => k.includes("dashboard"))).toEqual([]);
    });

    it("leaves the API, other requests than GET, and other sites alone", () => {
      const sw = boot();
      expect(sw.fire("fetch", { request: asset("/api/cards") }).answered).toBe(false);
      expect(sw.fire("fetch", { request: asset("/_next/static/a.js", "POST") }).answered).toBe(false);
      expect(sw.fire("fetch", { request: { url: "https://cdn.example/_next/static/a.js", method: "GET", mode: "no-cors" } }).answered).toBe(false);
    });

    it("serves built files from the cache once it has seen them", async () => {
      const sw = boot();
      sw.net.run = async () => new Response("code 1");
      const first = sw.fire("fetch", { request: asset("/_next/static/chunks/a.js") });
      expect(await (await first.response()).text()).toBe("code 1");
      await later();
      sw.net.run = async () => {
        throw new TypeError("Failed to fetch");
      };
      const again = await sw.fire("fetch", { request: asset("/_next/static/chunks/a.js") }).response();
      expect(await again.text()).toBe("code 1");
      expect(sw.caches.of("anvil-static-v2")).toEqual(["/_next/static/chunks/a.js"]);
    });

    it("trims the general cache, oldest first, but never the study files", async () => {
      const sw = boot();
      const study = await sw.caches.open("anvil-study-v1");
      await study.put("/_next/static/chunks/kept.js", new Response("kept"));
      sw.net.run = async (input) => new Response(`code ${input.url}`);
      for (let i = 0; i < 203; i++) {
        await sw.fire("fetch", { request: asset(`/_next/static/chunks/f${i}.js`) }).response();
        await later();
      }
      const general = sw.caches.of("anvil-static-v2");
      expect(general.length).toBe(200);
      expect(general).not.toContain("/_next/static/chunks/f0.js");
      expect(general).toContain("/_next/static/chunks/f202.js");
      expect(sw.caches.of("anvil-study-v1")).toEqual(["/_next/static/chunks/kept.js"]);
    });

    it("serves a file the study screen asked to keep even after the general cache has forgotten it", async () => {
      const sw = boot();
      const study = await sw.caches.open("anvil-study-v1");
      await study.put("/_next/static/chunks/kept.js", new Response("kept code"));
      sw.net.run = async () => {
        throw new TypeError("Failed to fetch");
      };
      const res = await sw.fire("fetch", { request: asset("/_next/static/chunks/kept.js") }).response();
      expect(await res.text()).toBe("kept code");
    });

    it("answers an image at once from the phone and refreshes it", async () => {
      const sw = boot();
      sw.net.run = async () => new Response("image 1");
      const first = sw.fire("fetch", { request: asset("/_next/image?url=%2Fa.png&w=64&q=75") });
      expect(await (await first.response()).text()).toBe("image 1");
      await later();
      sw.net.run = async () => new Response("image 2");
      const second = sw.fire("fetch", { request: asset("/_next/image?url=%2Fa.png&w=64&q=75") });
      expect(await (await second.response()).text()).toBe("image 1");
      await second.settle();
      await later();
      expect(await (await sw.caches.open("anvil-images-v2")).texts()).toEqual({ [`${ORIGIN}/_next/image?url=%2Fa.png&w=64&q=75`]: "image 2" });
    });
  });

  describe("when the study screen asks to be kept", () => {
    const ask = (sw: ReturnType<typeof boot>, data: unknown) => sw.fire("message", { data });

    it("fetches what is missing, and drops what the new build no longer uses", async () => {
      const sw = boot();
      sw.net.run = async (input) => new Response(`body of ${input.url.replace(ORIGIN, "")}`);
      const study = await sw.caches.open("anvil-study-v1");
      await study.put("/ru/study", page("shell"));
      await study.put("/_next/static/chunks/old.js", new Response("old"));
      await study.put("/_next/static/chunks/same.js", new Response("same"));

      const run = ask(sw, { type: "keep-offline", page: "/ru/study", files: ["/_next/static/chunks/same.js", "/_next/static/chunks/new.js", "/_next/static/css/new.css?v=3"] });
      await run.settle();

      expect(sw.caches.of("anvil-study-v1").sort()).toEqual(["/_next/static/chunks/new.js", "/_next/static/chunks/same.js", "/_next/static/css/new.css?v=3", "/ru/study"]);
      // The page and the file it already had were not downloaded again, and the others were fetched with the site's cookies as any file is.
      expect(sw.calls.map((c) => c.url).sort()).toEqual(["/_next/static/chunks/new.js", "/_next/static/css/new.css?v=3"]);
      expect(sw.calls.every((c) => c.credentials === "same-origin")).toBe(true);
    });

    it("fetches the screen itself too, if the phone has no copy of it yet", async () => {
      const sw = boot();
      sw.net.run = async (input) => new Response(`body of ${input.url.replace(ORIGIN, "")}`);
      await ask(sw, { type: "keep-offline", page: "/tg/study/", files: [] }).settle();
      expect(sw.caches.of("anvil-study-v1")).toEqual(["/tg/study"]);
    });

    it("does not throw away the old copy until the whole new one is on the phone", async () => {
      const sw = boot();
      const study = await sw.caches.open("anvil-study-v1");
      await study.put("/ru/study", page("shell"));
      await study.put("/_next/static/chunks/old.js", new Response("old"));
      sw.net.run = async (input) => {
        if (input.url.endsWith("b.css")) return new Response("nope", { status: 500 });
        return new Response("ok");
      };
      await ask(sw, { type: "keep-offline", page: "/ru/study", files: ["/_next/static/chunks/a.js", "/_next/static/css/b.css"] }).settle();
      expect(sw.caches.of("anvil-study-v1").sort()).toEqual(["/_next/static/chunks/a.js", "/_next/static/chunks/old.js", "/ru/study"]);
    });

    it("survives a connection that dies half way", async () => {
      const sw = boot();
      sw.net.run = async () => {
        throw new TypeError("Failed to fetch");
      };
      const run = ask(sw, { type: "keep-offline", page: "/ru/study", files: ["/_next/static/chunks/a.js"] });
      await expect(run.settle()).resolves.toBeDefined();
    });

    it.each([
      ["a page that is not the study screen", { page: "/ru/dashboard", files: [] }],
      ["a page of another language", { page: "/de/study", files: [] }],
      ["no page", { files: [] }],
      ["files that are not built files", { page: "/ru/study", files: ["/api/cards"] }],
      ["files of another site", { page: "/ru/study", files: ["https://evil.example/_next/static/x.js"] }],
      ["files of a site by a protocol-relative address", { page: "/ru/study", files: ["//evil.example/_next/static/x.js"] }],
      ["files that climb out of the folder", { page: "/ru/study", files: ["/_next/static/%2e%2e/secret"] }],
      ["files that climb out of the folder, plainly", { page: "/ru/study", files: ["/_next/static/../secret"] }],
      ["something that is not a file name", { page: "/ru/study", files: [42] }],
      ["files that are not a list", { page: "/ru/study", files: "/_next/static/a.js" }],
      ["too many files", { page: "/ru/study", files: Array.from({ length: 151 }, (_, i) => `/_next/static/chunks/${i}.js`) }],
    ])("ignores a request with %s", async (_name, body) => {
      const sw = boot();
      const run = ask(sw, { type: "keep-offline", ...body });
      expect(run.waits).toEqual([]);
      expect(sw.calls).toEqual([]);
    });

    it("ignores other messages", () => {
      const sw = boot();
      for (const data of [null, undefined, "keep-offline", { type: "something-else" }, { type: "cards-synced" }]) expect(ask(sw, data).waits).toEqual([]);
    });
  });

  describe("sending the outbox in the background", () => {
    it("starts when the browser says there is a connection, for the cards' tag only", async () => {
      const sw = boot();
      const flush = vi.fn(async () => 3);
      sw.scope.flushCardsOutbox = flush;
      const other = sw.fire("sync", { tag: "something-else" });
      expect(other.waits).toEqual([]);
      const ours = sw.fire("sync", { tag: "anvil-cards-outbox" });
      expect(ours.waits.length).toBe(1);
      await ours.settle();
      expect(flush).toHaveBeenCalledTimes(1);
    });

    it("does not break when the script that sends could not be loaded: the page then sends for itself", () => {
      const sw = boot({ importFails: true });
      expect(sw.listeners.fetch?.length).toBe(1);
      expect(sw.fire("sync", { tag: "anvil-cards-outbox" }).waits).toEqual([]);
    });

    it("delivers what the page's store has kept, end to end", async () => {
      const indexedDB = new IDBFactory();
      const store = await openStore(indexedDB);
      const meta = { uid: "u1", skew: 0, lastAt: 0, exhausted: true, answeredToday: 0, nextOrder: 0, loadedAt: 1 };
      await store.commit("u1", { entry: { key: "k1", cardId: "c1", rating: 3, durationMs: 3000, at: 1000 }, cardId: "c1", back: null, meta });

      const sw = boot({ withCardsSync: true, indexedDB });
      let sent: unknown;
      sw.net.run = async (_input, init) => {
        sent = init;
        return Response.json({ serverNow: 2000, results: [{ key: "k1", status: "applied" }] });
      };
      // The worker's fetch hands over the request details to the network, which here answers like the server would.
      sw.scope.fetch = async (url: string, init: { body: string }) => {
        sent = JSON.parse(init.body);
        expect(url).toBe("/api/cards");
        return Response.json({ serverNow: 2000, results: [{ key: "k1", status: "applied" }] });
      };

      await sw.fire("sync", { tag: "anvil-cards-outbox" }).settle();
      expect(sent).toEqual({ op: "sync", uid: "u1", answers: [{ key: "k1", cardId: "c1", rating: 3, durationMs: 3000, at: 1000 }] });
      expect(await store.countPending("u1")).toBe(0);
    });
  });
});
