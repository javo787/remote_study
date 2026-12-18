import "server-only";
import { courseMinutes, lessonCount, type Category, type Db, type MessageRecord } from "./schema";
import { demoActivity } from "./seed-activity";
import { demoCards } from "./seed-cards";
import type { Col, Store } from "./types";

const isDuplicate = (err: unknown) => (err as { code?: number; writeErrors?: Array<{ code?: number }> })?.code === 11000
  || !!(err as { writeErrors?: Array<{ code?: number }> })?.writeErrors?.every((w) => w.code === 11000);

/** Insert, tolerating "already there" so two instances booting together can both try to seed. */
async function put<T>(col: Col<T>, docs: T[]) {
  try {
    await col.insert(...docs);
  } catch (err) {
    if (!isDuplicate(err)) throw err;
  }
}

/** Demo data → persisted shapes (denormalised counters, split messages, TTL stamps). */
function toRecords(seed: Db) {
  const messages: MessageRecord[] = seed.conversations.flatMap((c) => c.messages.map((m) => ({ ...m, conversationId: c.id })));
  const conversations = seed.conversations.map((c) => {
    const last = c.messages[c.messages.length - 1];
    return { id: c.id, studentId: c.studentId, teacherId: c.teacherId, courseId: c.courseId, lastText: last?.text ?? "", lastAt: last?.sentAt ?? new Date().toISOString() };
  });
  const retentionMs = 180 * 86400_000;
  return {
    ...seed,
    courses: seed.courses.map((c) => ({ ...c, lessonsCount: lessonCount(c), minutes: courseMinutes(c) })),
    conversations,
    messages,
    lessonLog: seed.lessonLog.map((l) => ({ ...l, expireAt: new Date(new Date(l.at).getTime() + retentionMs) })),
    activity: demoActivity(seed),
    ...demoCards(seed),
    settings: [{ id: "platform" as const, name: "Anvil Academy", supportEmail: "support@anvil.test", commission: 30, defaultLocale: "en" as const }],
  };
}

const BASE_CATEGORIES: Category[] = [
  { id: "mmt", name: "Подготовка к ММТ", icon: "graduation" },
  { id: "english", name: "Английский язык", icon: "languages" },
  { id: "math", name: "Математика", icon: "calculator" },
  { id: "natural", name: "Физика, химия, биология", icon: "atom" },
  { id: "other", name: "Другое", icon: "briefcase" },
];

/** What an empty real database needs before anyone can use it: no course can be created without a category. */
export async function seedBase(store: Store) {
  if ((await store.categories.count()) > 0) return;
  await put(store.categories, BASE_CATEGORIES.map((c) => ({ ...c })));
  await put(store.settings, [{ id: "platform" as const, name: "Anvil Academy", supportEmail: "support@anvil.test", commission: 30, defaultLocale: "ru" as const }]);
}

export async function seedIfEmpty(store: Store) {
  // `users` is written last: once it is non-empty, everything else is already in place.
  if ((await store.users.count()) > 0) return;
  const { createSeed } = await import("./seed"); // hashes the demo passwords — only pay for it when seeding
  const r = toRecords(createSeed());
  await put(store.categories, r.categories);
  await put(store.courses, r.courses);
  await put(store.enrollments, r.enrollments);
  await put(store.sessions, r.sessions);
  await put(store.assignments, r.assignments);
  await put(store.submissions, r.submissions);
  await put(store.reviews, r.reviews);
  await put(store.certificates, r.certificates);
  await put(store.transactions, r.transactions);
  await put(store.payouts, r.payouts);
  await put(store.conversations, r.conversations);
  await put(store.messages, r.messages);
  await put(store.saved, r.saved);
  await put(store.lessonLog, r.lessonLog);
  await put(store.activity, r.activity);
  await put(store.decks, r.decks);
  await put(store.cards, r.cards);
  await put(store.cardStates, r.cardStates);
  await put(store.studyDays, r.studyDays);
  await put(store.settings, r.settings);
  await put(store.users, r.users);
}
