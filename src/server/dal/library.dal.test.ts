import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/types";

let current: { id: string; role: Role; name: string; email: string; hue: number } | null;
/** What "the bucket" holds; a test plays the browser by putting bytes here. */
const bucket = new Map<string, Uint8Array>();
let connected = true;

vi.mock("@/server/auth", () => ({
  assertPermission: async (permission: string) => {
    const { can } = await import("@/lib/rbac");
    const { ForbiddenError, UnauthorizedError } = await import("@/server/errors");
    if (!current) throw new UnauthorizedError();
    if (!can(current.role, permission as never)) throw new ForbiddenError();
    return current;
  },
  getCurrentUser: async () => current,
}));
vi.mock("@/server/notify", () => ({ notifyUsers: vi.fn() }));
vi.mock("@/server/storage", () => ({
  getStorage: () =>
    connected
      ? {
          uploadUrl: async (key: string) => `https://bucket.test/put/${key}`,
          downloadUrl: async (key: string, r: { disposition: string }) => `https://bucket.test/get/${key}?as=${encodeURIComponent(r.disposition)}`,
          size: async (key: string) => bucket.get(key)?.length ?? null,
          firstBytes: async (key: string, n: number) => bucket.get(key)!.subarray(0, n),
          remove: async (key: string) => void bucket.delete(key),
        }
      : null,
}));

import { GET } from "@/app/api/materials/[id]/file/route";
import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { notifyUsers } from "@/server/notify";
import {
  cancelUpload, completeUpload, createUpload, deleteMaterial, listManagedMaterials, listMyMaterials, listUploadCourses, openMaterial, setMaterialPublished, updateMaterial,
  type MaterialInput,
} from "./library.dal";

const as = (id: string | null, role: Role = "student") => {
  current = id ? { id, role, name: id, email: `${id}@x.test`, hue: 0 } : null;
};
const teacher = () => as("t1", "teacher");
const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj");

const input = (over: Partial<MaterialInput> = {}): MaterialInput => ({ courseIds: ["c-t1"], title: "Grammar book", kind: "book", published: true, ...over });

/** The whole upload as the browser does it. */
async function upload(over: Partial<MaterialInput> = {}, file: Uint8Array = PDF, fileName = "book.pdf"): Promise<string> {
  const ticket = await createUpload({ ...input(over), fileName, size: file.length });
  bucket.set(ticket.url.replace("https://bucket.test/put/", ""), file);
  await completeUpload(ticket.id);
  return ticket.id;
}

const shelf = async () => (await listMyMaterials()).materials.map((m) => m.title).sort();
const notified = () => vi.mocked(notifyUsers).mock.calls.flatMap(([ids]) => ids).sort();

beforeEach(async () => {
  vi.mocked(notifyUsers).mockClear();
  bucket.clear();
  connected = true;
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  const store = await getStore();
  const course = (id: string, instructorId: string, over: Record<string, unknown> = {}) =>
    store.courses.insert({ id, title: id, instructorId, status: "published", hue: 10, studentsCount: 0, ...over } as never);
  await store.users.insert({ id: "t1", name: "t1", email: "t1@x.test", role: "teacher", leadId: "senior" } as never);
  await store.users.insert({ id: "senior", name: "senior", email: "senior@x.test", role: "senior" } as never);
  await course("c-t1", "t1", { mentorIds: ["m1"] });
  await course("c-t2", "t2");
  await course("g-resold", "t1", { title: "c-t1 · room 3", resaleOf: "c-t1", resellerId: "senior", mentorIds: ["m2"] });
  await course("c-old", "t1", { status: "archived" });
  const enrol = (studentId: string, courseId: string) => store.enrollments.insert({ id: `${studentId}-${courseId}`, studentId, courseId, lessonsDone: 0, enrolledAt: new Date().toISOString() });
  await enrol("s1", "c-t1");
  await enrol("s2", "c-t2");
  await enrol("s-room", "g-resold");
});

afterEach(() => vi.unstubAllEnvs());

describe("who sees a book", () => {
  it("students of the course and of a group resold from it, nobody else", async () => {
    teacher();
    const id = await upload();
    as("s1");
    expect(await shelf()).toEqual(["Grammar book"]);
    expect(await openMaterial(id, false)).toContain("https://bucket.test/get/materials/");
    as("s-room");
    const { materials, courses } = await listMyMaterials();
    // The group's student sees it under the group's own name, not the source course's.
    expect(courses.map((c) => c.id)).toEqual(["g-resold"]);
    expect(materials[0]!.courses.map((c) => c.title)).toEqual(["c-t1 · room 3"]);
    await expect(openMaterial(id, false)).resolves.toBeTruthy();
    for (const stranger of ["s2", "s-none"]) {
      as(stranger);
      expect(await shelf()).toEqual([]);
      // "Not found", so an id tells a stranger nothing.
      await expect(openMaterial(id, false)).rejects.toThrow("Not found");
    }
    as(null);
    await expect(openMaterial(id, false)).rejects.toThrow("sign in");
    await expect(listMyMaterials()).rejects.toThrow("sign in");
  });

  it("filters by course and search without widening access", async () => {
    teacher();
    await upload({ title: "Grammar book" });
    await upload({ title: "Vocabulary", kind: "handout" });
    as("s1");
    expect((await listMyMaterials({ q: "gram" })).materials).toHaveLength(1);
    expect((await listMyMaterials({ kind: "handout" })).materials.map((m) => m.title)).toEqual(["Vocabulary"]);
    expect((await listMyMaterials({ courseId: "c-t1" })).materials).toHaveLength(2);
    as("s2");
    expect((await listMyMaterials({ courseId: "c-t1" })).materials).toEqual([]);
  });

  it("hides a hidden one from students and mentors, not from the staff who run the course", async () => {
    teacher();
    const id = await upload({ published: false });
    expect(notifyUsers).not.toHaveBeenCalled();
    for (const [who, role] of [["s1", "student"], ["m1", "mentor"]] as const) {
      as(who, role);
      expect(await shelf()).toEqual([]);
      await expect(openMaterial(id, false)).rejects.toThrow("Not found");
    }
    teacher();
    await expect(openMaterial(id, false)).resolves.toBeTruthy();
    await setMaterialPublished(id, true);
    as("s1");
    expect(await shelf()).toEqual(["Grammar book"]);
  });

  it("mentors see the classes they sit with", async () => {
    teacher();
    const id = await upload();
    as("m1", "mentor");
    expect(await shelf()).toEqual(["Grammar book"]);
    as("m2", "mentor"); // sits with the resold group
    expect(await shelf()).toEqual(["Grammar book"]);
    as("m3", "mentor");
    expect(await shelf()).toEqual([]);
    await expect(openMaterial(id, false)).rejects.toThrow("Not found");
    await expect(listManagedMaterials()).rejects.toThrow("access");
    await expect(deleteMaterial(id)).rejects.toThrow("access");
  });

  it("shows inline what a phone can display, and saves the rest or on request", async () => {
    teacher();
    const pdf = await upload();
    const slides = await upload({ title: "Slides", kind: "presentation" }, Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0]), "lesson.pptx");
    as("s1");
    const how = async (id: string, download: boolean) => decodeURIComponent((await openMaterial(id, download)).split("?as=")[1]!).split(";")[0];
    expect([await how(pdf, false), await how(pdf, true), await how(slides, false)]).toEqual(["inline", "attachment", "attachment"]);
  });
});

describe("uploading", () => {
  it("tells each student once, however often the browser confirms", async () => {
    teacher();
    const id = await upload();
    await completeUpload(id);
    await updateMaterial(id, input({ title: "Grammar book, 2nd edition" }));
    expect(notified()).toEqual(["s-room", "s1"]);
    expect(vi.mocked(notifyUsers).mock.calls[0]![1]).toMatchObject({ kind: "material-new", url: "/dashboard/courses/c-t1#materials" });
  });

  it("does not believe a file that is not there, is another size or is not what its name says", async () => {
    teacher();
    const missing = await createUpload({ ...input(), fileName: "book.pdf", size: PDF.length });
    await expect(completeUpload(missing.id)).rejects.toMatchObject({ code: "uploadMissing" });
    const fake = new TextEncoder().encode("<!doctype html><script>");
    await expect(upload({}, fake)).rejects.toMatchObject({ code: "badContent" });
    const short = await createUpload({ ...input(), fileName: "book.pdf", size: 999 });
    bucket.set(short.url.replace("https://bucket.test/put/", ""), PDF);
    await expect(completeUpload(short.id)).rejects.toMatchObject({ code: "badContent" });
    // Refused files leave neither an entry nor bytes behind.
    expect(bucket.size).toBe(0);
    as("s1");
    expect(await shelf()).toEqual([]);
  });

  it("refuses types it does not accept, files over the limit and a full library", async () => {
    teacher();
    await expect(createUpload({ ...input(), fileName: "page.html", size: 10 })).rejects.toMatchObject({ code: "badType" });
    vi.stubEnv("LIBRARY_MAX_FILE_MB", "1");
    await expect(createUpload({ ...input(), fileName: "a.pdf", size: 2 * 1024 * 1024 })).rejects.toMatchObject({ code: "tooBig" });
    await expect(createUpload({ ...input(), fileName: "a.pdf", size: 0 })).rejects.toMatchObject({ code: "tooBig" });
    vi.stubEnv("LIBRARY_LIMIT_GB", "0.000001"); // about one kilobyte
    await createUpload({ ...input(), fileName: "a.pdf", size: 900 });
    await expect(createUpload({ ...input(), fileName: "b.pdf", size: 900 })).rejects.toMatchObject({ code: "full" });
    connected = false;
    await expect(createUpload({ ...input(), fileName: "a.pdf", size: 10 })).rejects.toMatchObject({ code: "noStorage" });
  });

  it("is for the course's own staff only", async () => {
    for (const [who, role] of [["s1", "student"], ["m1", "mentor"]] as const) {
      as(who, role);
      await expect(createUpload({ ...input(), fileName: "a.pdf", size: 10 })).rejects.toThrow("access");
    }
    teacher();
    await expect(createUpload({ ...input({ courseIds: ["c-t2"] }), fileName: "a.pdf", size: 10 })).rejects.toThrow("access");
    await expect(createUpload({ ...input({ courseIds: ["c-t1", "c-t2"] }), fileName: "a.pdf", size: 10 })).rejects.toThrow("access");
    await expect(createUpload({ ...input({ courseIds: ["c-old"] }), fileName: "a.pdf", size: 10 })).rejects.toThrow("access");
    await expect(createUpload({ ...input({ courseIds: [] }), fileName: "a.pdf", size: 10 })).rejects.toMatchObject({ code: "noCourse" });
    expect((await listUploadCourses()).map((c) => c.id)).toEqual(["c-t1", "g-resold"]);
  });

  it("another teacher can neither confirm nor cancel it", async () => {
    teacher();
    const ticket = await createUpload({ ...input(), fileName: "a.pdf", size: PDF.length });
    const key = ticket.url.replace("https://bucket.test/put/", "");
    bucket.set(key, PDF);
    as("t2", "teacher");
    await expect(completeUpload(ticket.id)).rejects.toThrow("Not found");
    await cancelUpload(ticket.id);
    expect(bucket.has(key)).toBe(true);
    teacher();
    await cancelUpload(ticket.id);
    expect(bucket.has(key)).toBe(false);
  });

  it("forgets uploads that never finished", async () => {
    teacher();
    const old = await createUpload({ ...input(), fileName: "a.pdf", size: 10 });
    bucket.set(old.url.replace("https://bucket.test/put/", ""), PDF);
    const { materials } = await getStore();
    await materials.update({ id: old.id }, { $set: { createdAt: "2020-01-01T00:00:00.000Z" } });
    await createUpload({ ...input(), fileName: "b.pdf", size: 10 });
    expect(await materials.findOne({ id: old.id })).toBeNull();
    expect(bucket.size).toBe(0);
  });
});

describe("managing", () => {
  it("lets the senior teacher run the team's material, a stranger nothing", async () => {
    teacher();
    const id = await upload();
    as("senior", "senior");
    expect((await listManagedMaterials())[0]).toMatchObject({ id, canEdit: true, audience: 2 });
    await setMaterialPublished(id, false);
    as("t2", "teacher");
    expect(await listManagedMaterials()).toEqual([]);
    expect(await listManagedMaterials({ courseId: "c-t1" })).toEqual([]);
    await expect(openMaterial(id, false)).rejects.toThrow("Not found");
    await expect(setMaterialPublished(id, true)).rejects.toThrow("access");
    await expect(updateMaterial(id, input({ courseIds: ["c-t2"] }))).rejects.toThrow("access");
    await expect(deleteMaterial(id)).rejects.toThrow("access");
    expect(bucket.size).toBe(1);
  });

  it("shared between two teachers' courses, only an admin may change it", async () => {
    as("admin", "admin");
    const id = await upload({ courseIds: ["c-t1", "c-t2"] });
    teacher();
    expect((await listManagedMaterials())[0]).toMatchObject({ id, canEdit: false });
    await expect(deleteMaterial(id)).rejects.toThrow("access");
    // …and the teacher counts only the students of their own courses.
    expect((await listManagedMaterials())[0]!.audience).toBe(2);
    as("admin", "admin");
    expect((await listManagedMaterials())[0]).toMatchObject({ canEdit: true, audience: 3 });
  });

  it("counts who has opened it", async () => {
    teacher();
    const id = await upload();
    as("s1");
    await openMaterial(id, false);
    await openMaterial(id, true);
    teacher();
    await openMaterial(id, false);
    expect((await listManagedMaterials())[0]).toMatchObject({ opened: 1, audience: 2 });
    expect((await listManagedMaterials({ courseId: "g-resold" }))[0]!.id).toBe(id);
  });

  it("deleting removes the file as well as the entry", async () => {
    teacher();
    const id = await upload();
    await deleteMaterial(id);
    expect(bucket.size).toBe(0);
    as("s1");
    expect(await shelf()).toEqual([]);
  });
});

describe("the file address", () => {
  const get = (id: string, query = "", cookie = "") => GET(new Request(`https://school.test/api/materials/${id}/file${query}`, { headers: { cookie } }), { params: Promise.resolve({ id }) });

  it("redirects a reader to storage and tells a stranger nothing", async () => {
    teacher();
    const id = await upload();
    as("s1");
    const res = await get(id, "?download");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("https://bucket.test/get/materials/");
    expect(res.headers.get("location")).toContain("attachment");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    as("s2");
    expect((await get(id)).status).toBe(404);
    as(null);
    const signIn = await get(id, "", "NEXT_LOCALE=ru");
    expect(signIn.status).toBe(307);
    expect(signIn.headers.get("location")).toBe("/ru/auth/login?next=%2Fru%2Fdashboard%2Flibrary");
    connected = false;
    as("s1");
    expect((await get(id)).status).toBe(503);
  });
});
