import "server-only";
import { dushanbeDay, noFinalDot, readCode } from "@/lib/guardian-code";
import { getStore } from "@/server/db";

export async function sendWhatsApp(number: string, text: string): Promise<boolean> {
  const { EVOLUTION_API_URL: url, EVOLUTION_API_KEY: key, EVOLUTION_INSTANCE: instance } = process.env;
  if (!url || !key || !instance) return false;
  const res = await fetch(`${url}/message/sendText/${instance}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key },
    body: JSON.stringify({ number, text: noFinalDot(text), delay: 2000 + Math.floor(Math.random() * 3000) }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  return !!res?.ok;
}

/** Absences older than 10 minutes (so a wrong mark can be fixed), 08:00–21:00 Dushanbe, a few per run. */
export async function sendGuardianAlerts(now = new Date()): Promise<number> {
  const hour = (now.getUTCHours() + 5) % 24;
  if (hour < 8 || hour >= 21 || !process.env.EVOLUTION_API_URL) return 0;
  const { attendance, users, sessions } = await getStore();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const rows = await attendance.find({ status: "absent", markedAt: { $gte: ago(12 * 3600_000), $lte: ago(10 * 60_000) } });
  let sent = 0;
  for (const row of rows.filter((r) => !r.guardianNotifiedAt)) {
    if (sent >= 5) break;
    const [student] = await users.find({ id: row.studentId });
    if (!student?.guardians?.length) continue;
    const lesson = await sessions.findOne({ id: row.sessionId });
    if (!lesson || lesson.status === "cancelled") continue;
    const day = dushanbeDay(lesson.startsAt); // the lesson day, not the day the register was filled in
    const text = `Anvil Academy: ${student.name} не был(а) на уроке ${day}.\n${student.name} ${day} дар дарс набуд.\n\nОтключить сообщения: СТОП`;
    let ok = false;
    for (const g of student.guardians) ok = (await sendWhatsApp(g.phone, text)) || ok;
    if (!ok) continue; // tried again on the next run
    await attendance.update({ id: row.id }, { $set: { guardianNotifiedAt: now.toISOString() } });
    sent++;
  }
  return sent;
}

const tail = (phone?: string) => (phone ?? "").replace(/\D/g, "").slice(-9);

export async function handleParentMessage(phone: string, text: string) {
  const { users } = await getStore();
  if (/^\s*(стоп|stop)[\s.!]*$/i.test(text)) {
    for (const s of await users.find({ role: "student" })) {
      if (!s.guardians?.some((g) => g.phone === phone)) continue;
      await users.update({ id: s.id }, { $set: { guardians: s.guardians.filter((g) => g.phone !== phone) } });
      await sendWhatsApp(phone, "Сообщения отключены.\nПаёмҳо хомӯш карда шуданд.");
    }
    return;
  }
  const secret = process.env.AUTH_SECRET;
  const id = secret ? readCode(text, secret) : null;
  if (!id) {
    if (!/AV\./.test(text)) return "question" as const;
    await sendWhatsApp(phone, "Ссылка устарела, попросите у ментора новую.\nПайванд кӯҳна шуд, аз мураббӣ пайванди навро пурсед.");
    return;
  }
  const [s] = await users.find({ id });
  if (!s || s.role !== "student" || tail(s.phone) === tail(phone)) return; // not the student's own number
  const list = s.guardians ?? [];
  if (!list.some((g) => g.phone === phone)) {
    if (list.length >= 2) return;
    await users.update({ id }, { $set: { guardians: [...list, { phone, linkedAt: new Date().toISOString() }] } });
  }
  await sendWhatsApp(phone, `Anvil Academy: готово, будем сообщать о пропусках (${s.name}).\nАгар ${s.name} ба дарс наояд, хабар медиҳем.`);
}
