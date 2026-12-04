import "server-only";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import { NotFoundError } from "@/server/errors";
import { loadUsers, toPerson } from "./dto";
import { countByDay, recentDayKeys, round2, sumByDay } from "./_util";

export const INSTRUCTOR_SHARE = 0.7;

export async function getFinanceSummary() {
  await assertPermission("finance:view");
  const { transactions, payouts } = await getStore();
  const [paid, refunded, open] = await Promise.all([
    transactions.find({ status: "paid" }, { fields: ["amount", "createdAt"] }),
    transactions.find({ status: "refunded" }, { fields: ["amount"] }),
    payouts.find({ status: { $ne: "paid" } }, { fields: ["amount"] }),
  ]);
  const gross = paid.reduce((n, t) => n + t.amount, 0);
  const keys = recentDayKeys(14);
  return {
    gross: round2(gross),
    platform: round2(gross * (1 - INSTRUCTOR_SHARE)),
    refunds: round2(refunded.reduce((n, t) => n + t.amount, 0)),
    pendingPayouts: round2(open.reduce((n, p) => n + p.amount, 0)),
    keys,
    series: sumByDay(keys, paid.map((t) => ({ at: t.createdAt, value: t.amount }))).map(round2),
    count: countByDay(keys, paid.map((t) => t.createdAt)),
  };
}

export async function listTransactions(limit = 30) {
  await assertPermission("finance:view");
  const { transactions, courses } = await getStore();
  const rows = await transactions.find({}, { sort: { createdAt: -1 }, limit });
  const [people, titles] = await Promise.all([
    loadUsers(rows.map((t) => t.studentId)),
    courses.find({ id: { $in: [...new Set(rows.map((t) => t.courseId))] } }, { fields: ["id", "title"] }),
  ]);
  const titleOf = new Map(titles.map((c) => [c.id, c.title]));
  return rows.flatMap((t) => {
    const s = people.get(t.studentId);
    return s ? [{ id: t.id, student: toPerson(s), courseTitle: titleOf.get(t.courseId) ?? "", amount: t.amount, method: t.method, status: t.status, createdAt: t.createdAt }] : [];
  });
}

export async function listPayouts() {
  await assertPermission("finance:view");
  const { payouts } = await getStore();
  const rows = await payouts.find({}, { sort: { periodEnd: -1 } });
  const people = await loadUsers(rows.map((p) => p.teacherId));
  return rows.flatMap((p) => {
    const t = people.get(p.teacherId);
    return t ? [{ id: p.id, instructor: toPerson(t), amount: p.amount, status: p.status, periodEnd: p.periodEnd }] : [];
  });
}

export async function markPayoutPaid(id: string) {
  await assertPermission("payout:manage");
  const { payouts } = await getStore();
  if (!(await payouts.update({ id }, { $set: { status: "paid" } }))) throw new NotFoundError();
}
