import "server-only";
import type { Collection, Db, Document } from "mongodb";
import { getMongoDb } from "./connect";
import type { Records } from "./schema";
import type { Change, Col, Filter, FindOptions, Stage, Store } from "./types";

const NAMES: ReadonlyArray<keyof Records> = [
  "users", "categories", "courses", "enrollments", "sessions", "assignments", "submissions", "reviews",
  "certificates", "transactions", "payouts", "conversations", "messages", "saved", "lessonLog", "settings",
  "notifications", "pushTokens", "activity", "tests", "attempts", "joinCodes", "attendance", "hubs", "materials",
  "decks", "cards", "cardStates", "reviewLogs", "studyDays",
];

/** Our own string `id` is the key; Mongo's ObjectId `_id` is never exposed. */
const project = (fields?: readonly string[]) => ({ _id: 0, ...Object.fromEntries((fields ?? []).map((f) => [f, 1])) }) as Document;

class MongoCol<T> implements Col<T> {
  constructor(private readonly c: Collection<Document>) {}

  async find(filter: Filter = {}, o: FindOptions = {}): Promise<T[]> {
    let cur = this.c.find(filter, { projection: project(o.fields) });
    if (o.sort) cur = cur.sort(o.sort);
    if (o.skip) cur = cur.skip(o.skip);
    if (o.limit) cur = cur.limit(o.limit);
    return (await cur.toArray()) as unknown as T[];
  }

  async findOne(filter: Filter, o: Pick<FindOptions, "fields"> = {}): Promise<T | null> {
    return (await this.c.findOne(filter, { projection: project(o.fields) })) as unknown as T | null;
  }

  count(filter: Filter = {}) {
    return this.c.countDocuments(filter);
  }

  async insert(...docs: T[]) {
    if (docs.length) await this.c.insertMany(docs.map((d) => ({ ...(d as object) })) as Document[], { ordered: false });
  }

  async update(filter: Filter, change: Change, o: { many?: boolean } = {}) {
    if (!change.$set && !change.$unset && !change.$push && !change.$inc) return 0;
    const res = o.many ? await this.c.updateMany(filter, change as Document) : await this.c.updateOne(filter, change as Document);
    return res.matchedCount;
  }

  async remove(filter: Filter, o: { many?: boolean } = {}) {
    const res = o.many ? await this.c.deleteMany(filter) : await this.c.deleteOne(filter);
    return res.deletedCount;
  }

  async distinct<K extends keyof T & string>(field: K, filter: Filter = {}) {
    return (await this.c.distinct(field, filter)) as Array<T[K]>;
  }

  async aggregate<R = Record<string, unknown>>(pipeline: readonly Stage[]): Promise<R[]> {
    return (await this.c.aggregate(pipeline as Document[]).toArray()) as unknown as R[];
  }
}

/** Indexes follow the access paths used by the DAL. TTL keeps the activity log inside Atlas M0's 512 MB. */
export async function ensureIndexes(db: Db) {
  const idx = (name: keyof Records, spec: Record<string, 1 | -1>, opts: { unique?: boolean; expireAfterSeconds?: number; partialFilterExpression?: Document } = {}) =>
    db.collection(name).createIndex(spec, opts);
  // The old one-attempt-per-student index would refuse every retake. Dropping it is safe to repeat and fine when it is gone.
  await db.collection("attempts").dropIndex("testId_1_studentId_1").catch((error: { codeName?: string }) => {
    if (error.codeName !== "IndexNotFound" && error.codeName !== "NamespaceNotFound") throw error;
  });
  await Promise.all([
    ...NAMES.filter((n) => n !== "saved").map((n) => idx(n, { id: 1 }, { unique: true })),
    idx("users", { email: 1 }, { unique: true }),
    idx("users", { role: 1, joinedAt: -1 }),
    // Unique only where set — accounts without Firebase have no uid.
    idx("users", { firebaseUid: 1 }, { unique: true, partialFilterExpression: { firebaseUid: { $type: "string" } } }),
    idx("courses", { status: 1, categoryId: 1 }),
    idx("courses", { instructorId: 1, status: 1 }),
    idx("enrollments", { studentId: 1, courseId: 1 }, { unique: true }),
    // Starts with `courseId`, so it serves every lookup by course; the date keeps "newest first" and "since last week" off the documents.
    idx("enrollments", { courseId: 1, enrolledAt: -1 }),
    // The "has not studied for days" scan looks at unfinished enrolments by age.
    idx("enrollments", { completedAt: 1, enrolledAt: 1 }),
    idx("sessions", { courseId: 1, startsAt: 1 }),
    // The reminder job: lessons that should be over (closeFinishedSessions) and the next class of a student.
    idx("sessions", { status: 1, startsAt: 1 }),
    idx("courses", { mentorIds: 1 }),
    idx("courses", { resellerId: 1 }, { partialFilterExpression: { resellerId: { $type: "string" } } }),
    // Only people on a team have a lead; the team list of a senior teacher is one lookup on this key.
    idx("users", { leadId: 1 }, { partialFilterExpression: { leadId: { $type: "string" } } }),
    idx("assignments", { courseId: 1, dueAt: 1 }),
    idx("submissions", { assignmentId: 1, studentId: 1 }),
    idx("reviews", { courseId: 1, createdAt: -1 }),
    idx("certificates", { studentId: 1, issuedAt: -1 }),
    idx("certificates", { code: 1 }, { unique: true }),
    idx("transactions", { courseId: 1, status: 1 }),
    idx("transactions", { createdAt: -1 }),
    idx("conversations", { studentId: 1 }),
    idx("conversations", { teacherId: 1 }),
    idx("messages", { conversationId: 1, sentAt: 1 }),
    idx("saved", { studentId: 1, courseId: 1 }, { unique: true }),
    idx("lessonLog", { studentId: 1, at: -1 }),
    idx("lessonLog", { expireAt: 1 }, { expireAfterSeconds: 0 }),
    idx("notifications", { userId: 1, createdAt: -1 }),
    idx("notifications", { expireAt: 1 }, { expireAfterSeconds: 0 }),
    idx("pushTokens", { token: 1 }, { unique: true }),
    idx("pushTokens", { userId: 1 }),
    idx("pushTokens", { expireAt: 1 }, { expireAfterSeconds: 0 }),
    idx("activity", { day: 1, userId: 1 }),
    idx("activity", { userId: 1, startedAt: -1 }),
    idx("activity", { expireAt: 1 }, { expireAfterSeconds: 0 }),
    idx("tests", { courseId: 1, status: 1 }),
    // The after-class check of a live lesson: at most one per lesson. Ordinary tests have no `sessionId` and stay out of the index.
    idx("tests", { sessionId: 1 }, { unique: true, partialFilterExpression: { sessionId: { $type: "string" } } }),
    // One per attempt number: a student has several attempts only on a test that allows retakes. Attempts saved before
    // that have no number and sort as null, which is still one per student and test.
    idx("attempts", { testId: 1, studentId: 1, no: 1 }, { unique: true }),
    idx("attempts", { studentId: 1, status: 1 }),
    idx("joinCodes", { courseId: 1 }, { unique: true }),
    idx("hubs", { status: 1 }),
    // One line per student per lesson; the second index serves a student's own register and the teacher's roster.
    idx("attendance", { sessionId: 1, studentId: 1 }, { unique: true }),
    idx("attendance", { courseId: 1, studentId: 1 }),
    idx("materials", { courseIds: 1, status: 1 }),
    idx("decks", { courseId: 1, status: 1 }),
    idx("cards", { deckId: 1, position: 1 }),
    // One memory per student and card; the second index serves "what is due for this student in these decks".
    idx("cardStates", { studentId: 1, cardId: 1 }, { unique: true }),
    idx("cardStates", { studentId: 1, deckId: 1, state: 1, due: 1 }),
    // The mobile app asks for what was written since its last sync.
    idx("cardStates", { studentId: 1, changedAt: 1 }),
    // The teacher's screens: everybody's due cards in a course, everybody's memory of one deck.
    idx("cardStates", { courseId: 1, state: 1, due: 1 }),
    idx("cardStates", { deckId: 1, studentId: 1 }),
    idx("cardStates", { cardId: 1 }),
    // The raw answer log is only history: it expires, the per-day totals below are what the dashboards read.
    idx("reviewLogs", { studentId: 1, at: -1 }),
    idx("reviewLogs", { expireAt: 1 }, { expireAfterSeconds: 0 }),
    idx("studyDays", { studentId: 1, day: -1 }),
    idx("studyDays", { courseId: 1, day: -1 }),
    idx("studyDays", { expireAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

export async function openMongoStore(uri: string): Promise<Store> {
  const db = await getMongoDb(uri);
  await ensureIndexes(db);
  return Object.fromEntries(NAMES.map((n) => [n, new MongoCol(db.collection(n))])) as unknown as Store;
}
