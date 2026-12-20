import "server-only";
import { dushanbeDay, noFinalDot, onlyKnownNumbers } from "@/lib/guardian-code";
import { getStore } from "@/server/db";
import { sendWhatsApp } from "@/server/whatsapp";

const WEEK = 7 * 86_400_000;

/** The last seven days of one student, counted by code (never by the AI). Null when there is nothing to tell. */
async function weekFacts(studentId: string, now: Date): Promise<string | null> {
  const { attendance, sessions, enrollments, assignments, submissions, attempts } = await getStore();
  const from = new Date(now.getTime() - WEEK).toISOString();
  const courseIds = (await enrollments.find({ studentId })).map((e) => e.courseId);
  const marks = await attendance.find({ studentId, markedAt: { $gte: from } });
  const due = await assignments.find({ courseId: { $in: courseIds }, dueAt: { $gte: from, $lte: now.toISOString() } });
  const done = await submissions.find({ studentId, assignmentId: { $in: due.map((a) => a.id) } });
  const tests = (await attempts.find({ studentId, status: "finished", finishedAt: { $gte: from } })).filter((t) => t.scored && !t.pending && t.total > 0);
  if (!marks.length && !due.length && !tests.length) return null;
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
  return lines.join("\n");
}

async function askGemini(system: string, question: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  for (const model of [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.5-flash-lite"]) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: question }] }] }),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    if (!res?.ok) continue;
    const data = await res.json();
    const text: string = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("").trim();
    if (text) return text;
  }
  return null;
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
