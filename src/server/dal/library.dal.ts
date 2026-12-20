import "server-only";
import {
  contentDisposition, DEFAULT_MAX_FILE_MB, downloadName, extensionOf, fileType, HEADER_BYTES, isViewable, MATERIAL_LIMITS, matchesContent, type MaterialKind,
} from "@/lib/library";
import { can } from "@/lib/rbac";
import { assertPermission, getCurrentUser, type SessionUser } from "@/server/auth";
import { getStore, newId, patch } from "@/server/db";
import type { MaterialRecord } from "@/server/db/schema";
import { ForbiddenError, LibraryError, NotFoundError, UnauthorizedError } from "@/server/errors";
import { notifyUsers } from "@/server/notify";
import { getStorage, type Storage } from "@/server/storage";
import { instructorScope } from "./_scope";

/**
 * The course library. Who may open a file is decided here, on every request:
 *  - a student: published material of a course they are on;
 *  - a mentor: published material of the classes they sit with;
 *  - a teacher: everything attached to their own courses, a senior teacher also their team's; an admin: everything.
 * A group resold from a course (`resaleOf`) has that course's material on its shelf as well as its own.
 * The bucket is private; a permitted person gets a signed address that stops working by itself.
 */

const GB = 1024 ** 3;
/** An upload that never finished is forgotten after this long. */
const STALE_UPLOAD_MS = 24 * 3600_000;

export const libraryLimits = () => ({
  maxFileBytes: (Number(process.env.LIBRARY_MAX_FILE_MB) || DEFAULT_MAX_FILE_MB) * 1024 * 1024,
  /** All files together. The default stays under the free 10 GB of R2 and B2, so the library cannot start costing money by accident. */
  totalBytes: (Number(process.env.LIBRARY_LIMIT_GB) || 9) * GB,
});

export interface LibraryCourse {
  id: string;
  title: string;
  hue: number;
}

export interface MaterialDto {
  id: string;
  title: string;
  author?: string;
  description?: string;
  kind: MaterialKind;
  ext: string;
  size: number;
  /** Only the courses the viewer has to do with. */
  courses: LibraryCourse[];
  createdAt: string;
}

export interface ManagedMaterialDto extends MaterialDto {
  published: boolean;
  canEdit: boolean;
  /** Students of its courses who have opened it, out of those who could. */
  opened: number;
  audience: number;
}

export interface MaterialInput {
  courseIds: string[];
  title: string;
  author?: string;
  description?: string;
  kind: MaterialKind;
  published: boolean;
}

export interface UploadTicket {
  id: string;
  url: string;
  /** The browser must send exactly these with the file. */
  headers: Record<string, string>;
}

const COURSE_FIELDS = ["id", "title", "hue", "resaleOf"] as const;
const now = () => new Date().toISOString();

function storageOrThrow(): Storage {
  const storage = getStorage();
  if (!storage) throw new LibraryError("noStorage");
  return storage;
}

/** A failure of the storage service becomes one error the screen can explain; the reason goes to the server log. */
async function inStorage<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    console.error("[library] storage", error);
    throw new LibraryError("storage");
  }
}

const matches = (m: Pick<MaterialRecord, "title" | "author">, q?: string) => {
  const needle = q?.trim().toLowerCase();
  return !needle || [m.title, m.author ?? ""].some((v) => v.toLowerCase().includes(needle));
};

/** A course and the ids its shelf draws from: its own and, for a resold group, the course it copies. */
interface Shelf extends LibraryCourse {
  sources: string[];
}

const toShelf = (c: { id: string; title: string; hue: number; resaleOf?: string }): Shelf => ({
  id: c.id,
  title: c.title,
  hue: c.hue,
  sources: c.resaleOf ? [c.id, c.resaleOf] : [c.id],
});

const sourcesOf = (shelves: Shelf[]) => [...new Set(shelves.flatMap((s) => s.sources))];
const holds = (shelf: Shelf, m: MaterialRecord) => shelf.sources.some((id) => m.courseIds.includes(id));

/** The courses whose material this person has to do with; `null` means all of them (admin). */
async function ownCourses(user: SessionUser): Promise<Shelf[] | null> {
  if (user.role === "admin") return null;
  const { courses, enrollments } = await getStore();
  if (can(user.role, "material:manage")) return (await courses.find(await instructorScope(user), { fields: COURSE_FIELDS })).map(toShelf);
  if (user.role === "mentor") return (await courses.find({ mentorIds: user.id, status: { $ne: "archived" } }, { fields: COURSE_FIELDS })).map(toShelf);
  const ids = (await enrollments.find({ studentId: user.id }, { fields: ["courseId"] })).map((e) => e.courseId);
  return ids.length ? (await courses.find({ id: { $in: ids } }, { fields: COURSE_FIELDS })).map(toShelf) : [];
}

/** `courses`: the ones to name on the card — only ones the viewer has to do with. */
function toDto(m: MaterialRecord, courses: LibraryCourse[]): MaterialDto {
  return {
    id: m.id,
    title: m.title,
    author: m.author,
    description: m.description,
    kind: m.kind,
    ext: m.ext,
    size: m.size,
    courses: courses.map(({ id, title, hue }) => ({ id, title, hue })),
    createdAt: m.createdAt,
  };
}

async function usedBytes(): Promise<number> {
  const { materials } = await getStore();
  return (await materials.find({}, { fields: ["size"] })).reduce((n, m) => n + m.size, 0);
}

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

/** The reader's shelf: published material of their courses. */
export async function listMyMaterials(f: { courseId?: string; kind?: MaterialKind; q?: string } = {}): Promise<{ courses: LibraryCourse[]; materials: MaterialDto[] }> {
  const user = await assertPermission("material:read");
  const { courses, materials } = await getStore();
  const mine = (await ownCourses(user)) ?? (await courses.find({}, { fields: COURSE_FIELDS })).map(toShelf);
  const picked = mine.filter((c) => !f.courseId || c.id === f.courseId);
  const rows = picked.length
    ? await materials.find({ status: "ready", published: true, courseIds: { $in: sourcesOf(picked) }, ...(f.kind ? { kind: f.kind } : {}) }, { sort: { createdAt: -1 } })
    : [];
  return {
    courses: mine.map(({ id, title, hue }) => ({ id, title, hue })),
    materials: rows.filter((m) => matches(m, f.q)).map((m) => toDto(m, mine.filter((c) => holds(c, m)))),
  };
}

/** A short-lived address of the file, for someone who may open it. */
export async function openMaterial(id: string, download: boolean): Promise<string> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  if (!can(user.role, "material:read")) throw new ForbiddenError();
  const { materials } = await getStore();
  const m = await materials.findOne({ id, status: "ready" });
  if (!m) throw new NotFoundError();
  const mine = await ownCourses(user);
  const inCourse = !mine || mine.some((c) => holds(c, m));
  // "Not found" rather than "forbidden": an id must not reveal that a file exists.
  if (!inCourse || !(m.published || can(user.role, "material:manage"))) throw new NotFoundError();

  const storage = storageOrThrow();
  if (user.role === "student") await materials.update({ id, openedBy: { $ne: user.id } }, { $push: { openedBy: user.id } });
  return storage.downloadUrl(m.storageKey, {
    disposition: contentDisposition(download || !isViewable(m.ext) ? "attachment" : "inline", downloadName(m.title, m.ext)),
    contentType: fileType(m.ext)?.mime ?? "application/octet-stream",
  });
}

/* -------------------------------------------------------------------------- */
/* Managing                                                                   */
/* -------------------------------------------------------------------------- */

/** Uploading works only once the file storage is connected. */
export async function uploadsReady(): Promise<boolean> {
  await assertPermission("material:manage");
  return !!getStorage();
}

/** Courses a teacher (own), a senior teacher (team) or an admin (all) may attach material to. */
export async function listUploadCourses(): Promise<LibraryCourse[]> {
  const user = await assertPermission("material:manage");
  const { courses } = await getStore();
  return courses.find({ ...(await instructorScope(user)), status: { $ne: "archived" } }, { fields: ["id", "title", "hue"], sort: { title: 1 } });
}

/** `keep`: courses the material is already on stay allowed even if they have since been archived. */
async function assertCourses(courseIds: string[], keep: string[] = []): Promise<string[]> {
  const wanted = [...new Set(courseIds)];
  if (!wanted.length || wanted.length > MATERIAL_LIMITS.courses) throw new LibraryError("noCourse");
  const allowed = new Set([...(await listUploadCourses()).map((c) => c.id), ...keep]);
  if (!wanted.every((id) => allowed.has(id))) throw new ForbiddenError();
  return wanted;
}

/** Teaching staff may change material that sits only on courses they run; an admin any. */
function mayEdit(user: SessionUser, m: MaterialRecord, mine: Shelf[] | null): boolean {
  if (user.role === "admin") return true;
  return can(user.role, "material:manage") && !!mine && m.courseIds.every((id) => mine.some((c) => c.id === id));
}

async function editable(id: string): Promise<MaterialRecord> {
  const user = await assertPermission("material:manage");
  const { materials } = await getStore();
  const material = await materials.findOne({ id, status: "ready" });
  if (!material) throw new NotFoundError();
  if (!mayEdit(user, material, await ownCourses(user))) throw new ForbiddenError();
  return material;
}

export async function listManagedMaterials(f: { courseId?: string; q?: string } = {}): Promise<ManagedMaterialDto[]> {
  const user = await assertPermission("material:manage");
  const mine = await ownCourses(user);
  const { courses, materials, enrollments } = await getStore();
  // A course page also shows what a resold group gets from the course it copies.
  const wanted = f.courseId ? await courses.findOne({ id: f.courseId }, { fields: COURSE_FIELDS }) : null;
  if (f.courseId && !wanted) return [];
  const scope = wanted ? toShelf(wanted) : null;
  const rows = (await materials.find({ status: "ready", ...(mine ? { courseIds: { $in: sourcesOf(mine) } } : {}) }, { sort: { createdAt: -1 } }))
    .filter((m) => (!scope || holds(scope, m)) && matches(m, f.q));
  if (!rows.length) return [];

  const ids = [...new Set(rows.flatMap((m) => m.courseIds))];
  const [named, groups] = await Promise.all([
    courses.find({ id: { $in: ids } }, { fields: COURSE_FIELDS }),
    courses.find({ resaleOf: { $in: ids } }, { fields: COURSE_FIELDS }),
  ]);
  // Everyone who can open a file: its courses and the groups resold from them. A teacher counts only their own people.
  const shelves = [...new Map([...named, ...groups].map((c) => [c.id, toShelf(c)])).values()].filter((c) => !mine || mine.some((x) => x.id === c.id));
  const students = new Map<string, string[]>();
  for (const e of await enrollments.find({ courseId: { $in: shelves.map((c) => c.id) } }, { fields: ["courseId", "studentId"] })) {
    students.set(e.courseId, [...(students.get(e.courseId) ?? []), e.studentId]);
  }
  const byId = new Map(named.map((c) => [c.id, toShelf(c)]));
  return rows.map((m) => {
    const audience = new Set(shelves.filter((c) => holds(c, m)).flatMap((c) => students.get(c.id) ?? []));
    return {
      ...toDto(m, m.courseIds.flatMap((id) => byId.get(id) ?? [])),
      published: m.published,
      canEdit: mayEdit(user, m, mine),
      opened: (m.openedBy ?? []).filter((id) => audience.has(id)).length,
      audience: audience.size,
    };
  });
}

/** Unfinished uploads of yesterday: their files must not sit in the bucket for ever. */
async function dropStaleUploads(storage: Storage) {
  const { materials } = await getStore();
  const stale = await materials.find({ status: "uploading", createdAt: { $lt: new Date(Date.now() - STALE_UPLOAD_MS).toISOString() } }, { fields: ["id", "storageKey"] });
  for (const m of stale) {
    try {
      await storage.remove(m.storageKey);
      await materials.remove({ id: m.id });
    } catch (error) {
      console.error("[library] stale upload not removed", m.id, error);
    }
  }
}

/** Step 1 of an upload: check everything, remember the file and hand the browser an address to send it to. */
export async function createUpload(input: MaterialInput & { fileName: string; size: number }): Promise<UploadTicket> {
  const user = await assertPermission("material:manage");
  const storage = storageOrThrow();
  const courseIds = await assertCourses(input.courseIds);
  const ext = extensionOf(input.fileName);
  const type = fileType(ext);
  if (!type) throw new LibraryError("badType");
  const { maxFileBytes, totalBytes } = libraryLimits();
  if (!Number.isSafeInteger(input.size) || input.size <= 0 || input.size > maxFileBytes) throw new LibraryError("tooBig");
  await dropStaleUploads(storage);
  if ((await usedBytes()) + input.size > totalBytes) throw new LibraryError("full");

  const id = newId("mat");
  const at = now();
  const storageKey = `materials/${at.slice(0, 4)}/${id}.${ext}`;
  const headers = { "content-type": type.mime, "content-disposition": contentDisposition("inline", downloadName(input.title, ext)) };
  const { materials } = await getStore();
  await materials.insert({
    id,
    courseIds,
    title: input.title,
    author: input.author,
    description: input.description,
    kind: input.kind,
    published: input.published,
    status: "uploading",
    ext,
    size: input.size,
    storageKey,
    uploadedBy: user.id,
    createdAt: at,
    updatedAt: at,
  });
  // With the length signed, storage refuses a file of any other size.
  const url = await storage.uploadUrl(storageKey, { ...headers, "content-length": String(input.size) });
  return { id, url, headers };
}

async function pendingUpload(id: string): Promise<MaterialRecord | null> {
  const user = await assertPermission("material:manage");
  const { materials } = await getStore();
  const m = await materials.findOne({ id, status: "uploading" });
  return m && (m.uploadedBy === user.id || user.role === "admin") ? m : null;
}

/** Step 2: the file is in storage. Believe it only after looking at it. */
export async function completeUpload(id: string): Promise<void> {
  const user = await assertPermission("material:manage");
  const { materials } = await getStore();
  const m = await materials.findOne({ id });
  if (!m || (m.uploadedBy !== user.id && user.role !== "admin")) throw new NotFoundError();
  // A browser on a weak connection may lose the answer and ask again.
  if (m.status === "ready") return;
  const storage = storageOrThrow();
  const size = await inStorage(() => storage.size(m.storageKey));
  if (size === null) throw new LibraryError("uploadMissing");
  const head = await inStorage(() => storage.firstBytes(m.storageKey, HEADER_BYTES));
  if (size !== m.size || !matchesContent(m.ext, head)) {
    await inStorage(() => storage.remove(m.storageKey));
    await materials.remove({ id });
    throw new LibraryError("badContent");
  }
  await materials.update({ id }, { $set: { status: "ready", updatedAt: now() } });
  await announce(id);
}

/** The upload failed or was abandoned in the browser. */
export async function cancelUpload(id: string): Promise<void> {
  const m = await pendingUpload(id);
  if (!m) return;
  const storage = storageOrThrow();
  await inStorage(() => storage.remove(m.storageKey));
  const { materials } = await getStore();
  await materials.remove({ id });
}

/** Tells the students of its courses (and of groups resold from them) about newly visible material — once. */
async function announce(id: string): Promise<void> {
  const { courses, materials, enrollments } = await getStore();
  // The filter is a one-time claim: two quick taps cannot send two notifications.
  const claimed = await materials.update({ id, status: "ready", published: true, announcedAt: { $exists: false } }, { $set: { announcedAt: now() } });
  if (!claimed) return;
  const m = await materials.findOne({ id });
  if (!m) return;
  const [named, groups] = await Promise.all([
    courses.find({ id: { $in: m.courseIds } }, { fields: ["id", "title"] }),
    courses.find({ resaleOf: { $in: m.courseIds }, status: { $ne: "archived" } }, { fields: ["id", "title"] }),
  ]);
  const told = new Set<string>();
  for (const course of [...named, ...groups]) {
    const ids = (await enrollments.find({ courseId: course.id }, { fields: ["studentId"] })).map((e) => e.studentId).filter((s) => !told.has(s));
    ids.forEach((s) => told.add(s));
    notifyUsers(ids, { kind: "material-new", params: { course: course.title, title: m.title }, url: `/dashboard/courses/${course.id}#materials` });
  }
}

export async function updateMaterial(id: string, input: MaterialInput): Promise<void> {
  const material = await editable(id);
  const courseIds = await assertCourses(input.courseIds, material.courseIds);
  const { materials } = await getStore();
  await materials.update(
    { id },
    patch({ courseIds, title: input.title, author: input.author, description: input.description, kind: input.kind, published: input.published, updatedAt: now() }),
  );
  await announce(id);
}

export async function setMaterialPublished(id: string, published: boolean): Promise<void> {
  await editable(id);
  const { materials } = await getStore();
  await materials.update({ id }, { $set: { published, updatedAt: now() } });
  await announce(id);
}

export async function deleteMaterial(id: string): Promise<void> {
  const material = await editable(id);
  const storage = storageOrThrow();
  // The file goes first: if storage fails, the entry stays and can be deleted again.
  await inStorage(() => storage.remove(material.storageKey));
  const { materials } = await getStore();
  await materials.remove({ id });
}

/* -------------------------------------------------------------------------- */
/* Storage (admin)                                                            */
/* -------------------------------------------------------------------------- */

export async function getStorageStatus(): Promise<{ configured: boolean; usedBytes: number; limitBytes: number }> {
  await assertPermission("settings:platform");
  return { configured: !!getStorage(), usedBytes: await usedBytes(), limitBytes: libraryLimits().totalBytes };
}

export interface StorageCheck {
  ok: boolean;
  /** A browser on the site may upload. */
  cors: boolean;
  /** The bucket obeys "save this file" on a download address; if not, "Download" opens PDFs instead. */
  download: boolean;
  detail?: string;
}

/** Writes, reads and removes a small file the way the site and a browser would, then asks whether `origin` may upload. */
export async function checkStorage(origin: string): Promise<StorageCheck> {
  await assertPermission("settings:platform");
  const storage = storageOrThrow();
  const key = `checks/${newId("chk")}.txt`;
  const fail = (detail: string) => ({ ok: false, cors: false, download: false, detail });
  try {
    const put = await fetch(await storage.uploadUrl(key, { "content-type": "text/plain", "content-length": "2" }), {
      method: "PUT",
      headers: { "content-type": "text/plain" },
      body: "ok",
      signal: AbortSignal.timeout(15_000),
    });
    if (!put.ok) return fail(`PUT ${put.status}`);
    const size = await storage.size(key);
    const head = await storage.firstBytes(key, 2);
    const address = await storage.downloadUrl(key, { disposition: 'attachment; filename="check.txt"', contentType: "text/plain" });
    const get = await fetch(address, { signal: AbortSignal.timeout(15_000) });
    await storage.remove(key);
    if (size !== 2 || head.length !== 2 || !get.ok) return fail(`GET ${get.status}`);
    const download = !!get.headers.get("content-disposition")?.startsWith("attachment");
    return { ok: true, cors: await storage.allowsUploadFrom(origin), download };
  } catch (error) {
    console.error("[library] storage check", error);
    return fail(error instanceof Error ? error.message : String(error));
  }
}

export async function setupStorageCors(origins: string[]): Promise<void> {
  await assertPermission("settings:platform");
  const storage = storageOrThrow();
  await inStorage(() => storage.setCors(origins));
}
