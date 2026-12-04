import "server-only";
import { assertPermission } from "@/server/auth";
import { db } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { toPerson, userById } from "./dto";
import { countByDay, recentDayKeys, round2, sumByDay } from "./_util";

export const INSTRUCTOR_SHARE = 0.7;

export async function getFinanceSummary() {
  await assertPermission("finance:view");
  const paid = db.transactions.filter((t) => t.status === "paid");
  const gross = paid.reduce((n, t) => n + t.amount, 0);
  const refunds = db.transactions.filter((t) => t.status === "refunded").reduce((n, t) => n + t.amount, 0);
  const pendingPayouts = db.payouts.filter((p) => p.status !== "paid").reduce((n, p) => n + p.amount, 0);
  const keys = recentDayKeys(14);
  return {
    gross: round2(gross),
    platform: round2(gross * (1 - INSTRUCTOR_SHARE)),
    refunds: round2(refunds),
    pendingPayouts: round2(pendingPayouts),
    keys,
    series: sumByDay(keys, paid.map((t) => ({ at: t.createdAt, value: t.amount }))).map(round2),
    count: countByDay(keys, paid.map((t) => t.createdAt)),
  };
}

export async function listTransactions(limit = 30) {
  await assertPermission("finance:view");
  return db.transactions.slice(0, limit).map((t) => ({
    id: t.id,
    student: toPerson(userById(t.studentId)),
    courseTitle: db.courses.find((c) => c.id === t.courseId)?.title ?? "",
    amount: t.amount,
    method: t.method,
    status: t.status,
    createdAt: t.createdAt,
  }));
}

export async function listPayouts() {
  await assertPermission("finance:view");
  return db.payouts
    .slice()
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))
    .map((p) => ({ id: p.id, instructor: toPerson(userById(p.teacherId)), amount: p.amount, status: p.status, periodEnd: p.periodEnd }));
}

export async function markPayoutPaid(id: string) {
  await assertPermission("payout:manage");
  const p = db.payouts.find((x) => x.id === id);
  if (!p) throw new NotFoundError();
  p.status = "paid";
}
