import "server-only";
import { addDays, todayKey } from "@/lib/date";
import { USAGE_RETENTION_DAYS, type UsageRange } from "@/lib/usage";
import { assertPermission } from "@/server/auth";
import { cached } from "@/server/cache";
import { getStore } from "@/server/db";
import type { ActivityRecord } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import type { Role } from "@/types";
import { loadUsers } from "./dto";
import { recentDayKeys } from "./_util";

const FIELDS: Array<keyof ActivityRecord> = ["id", "userId", "role", "day", "startedAt", "lastSeenAt", "seconds", "areas", "courses", "device", "locale"];
/** Hard cap on rows read for one report — keeps a page load bounded on a small Atlas tier. */
const ROW_LIMIT = 60_000;

type Row = Pick<ActivityRecord, "id" | "userId" | "role" | "day" | "startedAt" | "lastSeenAt" | "seconds" | "areas" | "courses" | "device" | "locale">;

async function loadRows(fromDay: string, userId?: string): Promise<Row[]> {
  const { activity } = await getStore();
  return (await activity.find({ day: { $gte: fromDay }, ...(userId ? { userId } : {}) }, { fields: FIELDS, limit: ROW_LIMIT })) as unknown as Row[];
}

const sum = (rows: Row[]) => rows.reduce((n, r) => n + r.seconds, 0);
const distinct = (rows: Row[]) => new Set(rows.map((r) => r.userId)).size;
const pct = (now: number, before: number) => (before === 0 ? null : Math.round(((now - before) / before) * 100));

function topEntry(map: Record<string, number> | Map<string, number>): string | undefined {
  const entries = map instanceof Map ? [...map] : Object.entries(map);
  return entries.sort((a, b) => b[1] - a[1])[0]?.[0];
}

function bump<K>(m: Map<K, { seconds: number; users: Set<string> }>, key: K, seconds: number, userId: string) {
  const cur = m.get(key) ?? { seconds: 0, users: new Set<string>() };
  cur.seconds += seconds;
  cur.users.add(userId);
  m.set(key, cur);
}

/** Days with at least one counted second — a person who only opened the tab and left does not count as active. */
const active = (rows: Row[]) => rows.filter((r) => r.seconds > 0);

/* -------------------------------------------------------------------------- */
/* Platform overview                                                          */
/* -------------------------------------------------------------------------- */

export async function getUsageOverview(range: UsageRange) {
  await assertPermission("analytics:view-all");
  // Aggregated in JS over indexed, projected rows and cached for a minute — fine for an M0-sized platform.
  return cached(`usage:overview:${range}`, 60, () => buildOverview(range));
}

async function buildOverview(range: UsageRange) {
  const today = todayKey();
  // Enough history for the previous period (the delta) and for the 30-day MAU, but never beyond retention.
  const loadDays = Math.min(USAGE_RETENTION_DAYS, Math.max(range * 2, 30));
  const all = active(await loadRows(addDays(today, -(loadDays - 1))));

  const keys = recentDayKeys(range);
  const from = keys[0]!;
  const prevFrom = addDays(from, -range);
  const rows = all.filter((r) => r.day >= from);
  const prev = range * 2 <= USAGE_RETENTION_DAYS ? all.filter((r) => r.day >= prevFrom && r.day < from) : [];

  const { users: usersCol } = await getStore();
  const [students, teachers, seniors, mentors, admins] = await Promise.all(
    (["student", "teacher", "senior", "mentor", "admin"] as const).map((role) => usersCol.count({ role, status: "active" })),
  );
  const totalByRole: Record<Role, number> = { student: students, teacher: teachers, senior: seniors, mentor: mentors, admin: admins };

  const perDay = new Map<string, Row[]>();
  for (const r of rows) perDay.set(r.day, [...(perDay.get(r.day) ?? []), r]);

  const byArea = new Map<string, { seconds: number; users: Set<string> }>();
  const byCourse = new Map<string, { seconds: number; users: Set<string> }>();
  const byRole = new Map<Role, { seconds: number; users: Set<string> }>();
  const byDevice = { mobile: 0, desktop: 0 };
  const byLocale = new Map<string, number>();
  const perUser = new Map<string, { seconds: number; sessions: number; days: Set<string>; lastSeenAt: string; areas: Map<string, number> }>();

  for (const r of rows) {
    for (const [area, s] of Object.entries(r.areas)) bump(byArea, area, s, r.userId);
    for (const [id, s] of Object.entries(r.courses)) bump(byCourse, id, s, r.userId);
    bump(byRole, r.role, r.seconds, r.userId);
    byDevice[r.device] += r.seconds;
    byLocale.set(r.locale, (byLocale.get(r.locale) ?? 0) + r.seconds);
    const u = perUser.get(r.userId) ?? { seconds: 0, sessions: 0, days: new Set<string>(), lastSeenAt: "", areas: new Map<string, number>() };
    u.seconds += r.seconds;
    u.sessions += 1;
    u.days.add(r.day);
    if (r.lastSeenAt > u.lastSeenAt) u.lastSeenAt = r.lastSeenAt;
    for (const [area, s] of Object.entries(r.areas)) u.areas.set(area, (u.areas.get(area) ?? 0) + s);
    perUser.set(r.userId, u);
  }

  const totalSeconds = sum(rows);
  const activeUsers = perUser.size;
  const topIds = [...perUser.entries()].sort((a, b) => b[1].seconds - a[1].seconds).slice(0, 20);
  const topCourses = [...byCourse.entries()].sort((a, b) => b[1].seconds - a[1].seconds).slice(0, 8);
  const { courses } = await getStore();
  const [people, courseDocs] = await Promise.all([
    loadUsers(topIds.map(([id]) => id)),
    topCourses.length ? courses.find({ id: { $in: topCourses.map(([id]) => id) } }, { fields: ["id", "title"] }) : Promise.resolve([]),
  ]);
  const titles = new Map(courseDocs.map((c) => [c.id, c.title]));

  const lastN = (n: number) => distinct(all.filter((r) => r.day >= addDays(today, -(n - 1))));
  const dau = lastN(1);
  const mau = lastN(30);

  return {
    range,
    generatedAt: new Date().toISOString(),
    keys,
    daily: {
      activeUsers: keys.map((k) => distinct(perDay.get(k) ?? [])),
      minutes: keys.map((k) => Math.round(sum(perDay.get(k) ?? []) / 60)),
    },
    kpi: {
      activeUsers,
      totalUsers: students + teachers + admins,
      seconds: totalSeconds,
      sessions: rows.length,
      avgSessionSeconds: rows.length ? Math.round(totalSeconds / rows.length) : 0,
      avgPerActiveUserSeconds: activeUsers ? Math.round(totalSeconds / activeUsers) : 0,
      dau,
      wau: lastN(7),
      mau,
      stickinessPct: mau ? Math.round((dau / mau) * 100) : 0,
      secondsDeltaPct: prev.length ? pct(totalSeconds, sum(prev)) : null,
      usersDeltaPct: prev.length ? pct(activeUsers, distinct(prev)) : null,
    },
    byArea: [...byArea.entries()]
      .sort((a, b) => b[1].seconds - a[1].seconds)
      .slice(0, 14)
      .map(([area, v]) => ({ area, seconds: v.seconds, users: v.users.size, share: totalSeconds ? Math.round((v.seconds / totalSeconds) * 100) : 0 })),
    byCourse: topCourses.flatMap(([id, v]) => (titles.has(id) ? [{ id, title: titles.get(id)!, seconds: v.seconds, learners: v.users.size }] : [])),
    byRole: (["student", "teacher", "senior", "mentor", "admin"] as const).map((role) => ({ role, seconds: byRole.get(role)?.seconds ?? 0, users: byRole.get(role)?.users.size ?? 0, totalUsers: totalByRole[role] })),
    byDevice: [
      { device: "mobile" as const, seconds: byDevice.mobile, share: totalSeconds ? Math.round((byDevice.mobile / totalSeconds) * 100) : 0 },
      { device: "desktop" as const, seconds: byDevice.desktop, share: totalSeconds ? Math.round((byDevice.desktop / totalSeconds) * 100) : 0 },
    ],
    byLocale: [...byLocale.entries()].sort((a, b) => b[1] - a[1]).map(([locale, seconds]) => ({ locale, seconds, share: totalSeconds ? Math.round((seconds / totalSeconds) * 100) : 0 })),
    topUsers: topIds.flatMap(([id, u]) => {
      const p = people.get(id);
      return p ? [{ id, name: p.name, email: p.email, role: p.role, hue: p.hue, seconds: u.seconds, sessions: u.sessions, activeDays: u.days.size, lastSeenAt: u.lastSeenAt, topArea: topEntry(u.areas) ?? null }] : [];
    }),
  };
}

export type UsageOverview = Awaited<ReturnType<typeof buildOverview>>;

/* -------------------------------------------------------------------------- */
/* One person                                                                 */
/* -------------------------------------------------------------------------- */

export async function getUserUsage(userId: string, range: UsageRange) {
  await assertPermission("analytics:view-all");
  const { users } = await getStore();
  if (!(await users.findOne({ id: userId }, { fields: ["id"] }))) throw new NotFoundError();

  const keys = recentDayKeys(range);
  const rows = active(await loadRows(keys[0]!, userId)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const perDay = new Map<string, number>();
  const areas = new Map<string, number>();
  const courseSeconds = new Map<string, number>();
  const device = { mobile: 0, desktop: 0 };
  for (const r of rows) {
    perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.seconds);
    for (const [a, s] of Object.entries(r.areas)) areas.set(a, (areas.get(a) ?? 0) + s);
    for (const [c, s] of Object.entries(r.courses)) courseSeconds.set(c, (courseSeconds.get(c) ?? 0) + s);
    device[r.device] += r.seconds;
  }
  const { courses } = await getStore();
  const docs = courseSeconds.size ? await courses.find({ id: { $in: [...courseSeconds.keys()] } }, { fields: ["id", "title"] }) : [];
  const titles = new Map(docs.map((c) => [c.id, c.title]));
  const total = sum(rows);

  return {
    range,
    keys,
    seconds: keys.map((k) => perDay.get(k) ?? 0),
    totals: {
      seconds: total,
      sessions: rows.length,
      activeDays: perDay.size,
      avgSessionSeconds: rows.length ? Math.round(total / rows.length) : 0,
      lastSeenAt: rows.reduce((max, r) => (r.lastSeenAt > max ? r.lastSeenAt : max), "") || null,
    },
    areas: [...areas.entries()].sort((a, b) => b[1] - a[1]).map(([area, seconds]) => ({ area, seconds, share: total ? Math.round((seconds / total) * 100) : 0 })),
    courses: [...courseSeconds.entries()].sort((a, b) => b[1] - a[1]).flatMap(([id, seconds]) => (titles.has(id) ? [{ id, title: titles.get(id)!, seconds }] : [])),
    device: { mobile: device.mobile, desktop: device.desktop },
    recent: rows.slice(0, 8).map((r) => ({ id: r.id, startedAt: r.startedAt, seconds: r.seconds, device: r.device, locale: r.locale, topArea: topEntry(r.areas) ?? null })),
  };
}

export type UserUsage = Awaited<ReturnType<typeof getUserUsage>>;
