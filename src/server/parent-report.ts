import "server-only";
import { dushanbeDay, noFinalDot, onlyKnownNumbers } from "@/lib/guardian-code";
import { recentStudyDays } from "@/lib/srs/day";
import { cardsWeek, WEEK_DAYS } from "@/lib/srs/week";
import { askGemini } from "@/server/ai";
import { getStore } from "@/server/db";
import { sendWhatsApp } from "@/server/whatsapp";

const WEEK = 7 * 86_400_000;

/**
 * The week with flashcards: how many of the last seven study days were real practice (the rule of the student's own
 * streak) and how many minutes it took. Null when the student has no deck to study and did not touch one, so that a
 * parent is not told about something that does not exist for their child.
 */
async function cardsFacts(studentId: string, courseIds: string[], now: Date): Promise<{ line: string; studied: boolean } | null> {
  const { decks, studyDays } = await getStore();
  const from = recentStudyDays(WEEK_DAYS, now)[0]!;
  const week = cardsWeek(await studyDays.find({ studentId, day: { $gte: from } }, { fields: ["day", "learns", "reviews", "rushed", "ms", "cleared"] }), now);
  const studied = week.days > 0 || week.minutes > 0;
  if (!studied && !(courseIds.length && (await decks.count({ courseId: { $in: courseIds }, status: "published" })))) return null;
  return { studied, line: `Карточки / Карточкаҳо: ${week.days} из ${WEEK_DAYS} дней${week.minutes ? `, ${week.minutes} мин` : ""}` };
}

/** The last seven days of one student, counted by code (never by the AI). Null when there is nothing to tell. */
async function weekFacts(studentId: string, now: Date): Promise<string | null> {
  const { attendance, sessions, enrollments, assignments, submissions, attempts } = await getStore();
  const from = new Date(now.getTime() - WEEK).toISOString();
  const courseIds = (await enrollments.find({ studentId })).map((e) => e.courseId);
  const marks = await attendance.find({ studentId, markedAt: { $gte: from } });
  const due = await assignments.find({ courseId: { $in: courseIds }, dueAt: { $gte: from, $lte: now.toISOString() } });
  const done = await submissions.find({ studentId, assignmentId: { $in: due.map((a) => a.id) } });
  const tests = (await attempts.find({ studentId, status: "finished", finishedAt: { $gte: from } })).filter((t) => t.scored && !t.pending && t.total > 0);
  const cards = await cardsFacts(studentId, courseIds, now);
  if (!marks.length && !due.length && !tests.length && !cards?.studied) return null;
  const lines: string[] = [];
  if (marks.length) {
    // A late child was in the room; an excused lesson (illness) is neither a plus nor a minus, as on the mentor's screen.
    const counted = marks.filter((m) => m.status !== "excused");
    if (counted.length) lines.push(`Уроки / Дарсҳо: ${counted.filter((m) => m.status === "present" || m.status === "late").length} из ${counted.length}`);
    const held = await sessions.find({ id: { $in: marks.map((m) => m.sessionId) } });
    const word = { present: "был(а)", late: "был(а), опоздал(а)", excused: "по уважительной причине / бо сабаби узрнок", absent: "не был(а)" } as const;
    for (const l of held) lines.push(`${dushanbeDay(l.startsAt)}: ${word[marks.find((m) => m.sessionId === l.id)?.status ?? "absent"]}`);
  }
  if (due.length) lines.push(`Задания в срок этой недели, сдано / Вазифаҳо: ${done.length} из ${due.length}`);
  if (tests.length) lines.push(`Тесты / Санҷишҳо: ${tests.length}, средний результат ${Math.round((tests.reduce((s, t) => s + t.score / t.total, 0) / tests.length) * 100)}%`);
  if (cards) lines.push(cards.line);
  return lines.join("\n");
}

/** Sundays 10:00–20:00 Dushanbe, a few students per scheduler run, once per week each. */
export async function sendWeeklyReports(now = new Date()): Promise<number> {
  const local = new Date(now.getTime() + 5 * 3600_000);
  if (local.getUTCDay() !== 0 || local.getUTCHours() < 10 || local.getUTCHours() >= 20 || !process.env.EVOLUTION_API_URL) return 0;
  const week = local.toISOString().slice(0, 10);
  const { users } = await getStore();
  let sent = 0;
  for (const s of await users.find({ role: "student" })) {
    if (sent >= 5) break;
    if (!s.guardians?.length || s.guardianWeek === week) continue;
    const facts = await weekFacts(s.id, now);
    if (!facts) continue;
    const advice = await askGemini("Напиши родителю одно доброе предложение-совет по этим итогам недели, по-русски и затем по-таджикски. Без цифр и ссылок. Не добавляй фактов.", facts);
    const text = [`Anvil Academy, неделя: ${s.name}`, facts, advice && !/\d|https?:/.test(advice) ? noFinalDot(advice) : "", "Отключить: СТОП"].filter(Boolean).join("\n\n");
    let ok = false;
    for (const g of s.guardians) ok = (await sendWhatsApp(g.phone, text)) || ok;
    if (!ok) continue;
    await users.update({ id: s.id }, { $set: { guardianWeek: week } });
    sent++;
  }
  return sent;
}

const asked = new Map<string, { day: string; count: number }>();

export async function answerParent(phone: string, question: string) {
  const { users } = await getStore();
  const children = (await users.find({ role: "student" })).filter((s) => s.guardians?.some((g) => g.phone === phone));
  if (!children.length || !question.trim()) return; // strangers get no reply
  const day = new Date().toISOString().slice(0, 10);
  const used = asked.get(phone)?.day === day ? asked.get(phone)!.count : 0;
  if (used >= 10) return;
  asked.set(phone, { day, count: used + 1 });
  const facts = (await Promise.all(children.map(async (c) => `${c.name.split(" ")[0]}:\n${(await weekFacts(c.id, new Date())) ?? "за 7 дней записей нет"}`))).join("\n");
  const context = `Сегодня ${dushanbeDay(new Date())}. Факты за 7 дней:\n${facts}`;
  const answer = question === "[голосовое сообщение]" ? null : await askGemini( // voice goes to a person
    `Ты помощник учебного центра и отвечаешь родителю в WhatsApp на языке вопроса (таджикский, русский или узбекский), 1–3 предложения. Только по фактам ниже, ничего не придумывай. Если ответа в фактах нет, это жалоба, оплата или расписание, ответь одним словом HANDOFF.\n${context}`,
    question.slice(0, 500),
  );
  if (answer && !answer.includes("HANDOFF") && !/https?:/.test(answer) && onlyKnownNumbers(answer, context)) {
    await sendWhatsApp(phone, answer);
    return;
  }
  const staff = process.env.WHATSAPP_ESCALATION_NUMBER?.replace(/\D/g, "");
  const forwarded = !!staff && (await sendWhatsApp(staff, `Вопрос родителя +${phone} (${children.map((c) => c.name).join(", ")}):\n${question.slice(0, 500)}`));
  await sendWhatsApp(phone, forwarded ? "Передал ваш вопрос сотруднику центра.\nСаволи шумо ба корманди марказ фиристода шуд." : "С этим вопросом обратитесь, пожалуйста, к ментору.\nЛутфан бо ин савол ба мураббӣ муроҷиат кунед.");
}
