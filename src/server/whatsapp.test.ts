import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { makeCode } from "@/lib/guardian-code";
import { getStore } from "@/server/db";
import { answerParent, sendWeeklyReports } from "./parent-report";
import { handleParentMessage, sendGuardianAlerts } from "./whatsapp";

const sent: Array<{ number: string; text: string }> = [];
let ai = "";
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T07:00:00Z")); // Sunday, 12:00 in Dushanbe
  Object.entries({ AUTH_SECRET: "s", EVOLUTION_API_URL: "http://wa", EVOLUTION_API_KEY: "k", EVOLUTION_INSTANCE: "i", GEMINI_API_KEY: "g", WHATSAPP_ESCALATION_NUMBER: "992000000009" }).forEach(([k, v]) => vi.stubEnv(k, v));
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (url.includes("googleapis")) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ai }] } }] }));
    sent.push(JSON.parse(init.body));
    return new Response("{}");
  });
});
afterAll(() => vi.useRealTimers());

it("links a parent, reports the absence and the week, never invents numbers", async () => {
  const db = await getStore();
  await db.users.insert({ id: "u_wa", role: "student", name: "Али Раҳим", email: "a@x.test", phone: "+992 900 11 22 33" } as never);
  await db.sessions.insert({ id: "s_wa", courseId: "c_wa", startsAt: "2026-12-18T09:00:00Z", status: "ended" } as never);
  await db.attendance.insert({ id: "a_wa", sessionId: "s_wa", courseId: "c_wa", studentId: "u_wa", status: "absent", markedAt: "2026-12-20T06:00:00.000Z" } as never);
  const code = makeCode("u_wa", "s");

  await handleParentMessage("992900112233", code); // the student's own number
  await handleParentMessage("992911111111", code);
  expect(sent.map((m) => m.number)).toEqual(["992911111111"]);

  sent.length = 0;
  expect(await sendGuardianAlerts()).toBe(1);
  expect(await sendGuardianAlerts()).toBe(0);
  expect(sent[0]!.text).toContain("18.12");

  ai = "Хорошей недели!";
  expect(await sendWeeklyReports()).toBe(1);
  expect(await sendWeeklyReports()).toBe(0);
  expect(sent.at(-1)!.text).toContain("0 из 1");

  sent.length = 0;
  ai = "У него 5 пятёрок";
  await answerParent("992911111111", "Как оценки?");
  expect(sent[0]!.number).toBe("992000000009");

  sent.length = 0;
  ai = "Нет, 18.12 его не было.";
  await answerParent("992911111111", "Был на уроке?");
  expect(sent[0]!.text).toBe("Нет, 18.12 его не было"); // no final full stop

  await handleParentMessage("992911111111", "Стоп.");
  expect((await db.users.findOne({ id: "u_wa" }))!.guardians).toEqual([]);
});

it("tells parents a late child was there, an excused lesson is not a miss, and neither raises the alarm", async () => {
  const db = await getStore();
  await db.users.insert({ id: "u_late", role: "student", name: "Умар Саидов", email: "u@x.test", guardians: [{ phone: "992922222222" }] } as never);
  await db.sessions.insert({ id: "s_l1", courseId: "c_wa", startsAt: "2026-12-18T09:00:00Z", status: "ended" } as never, { id: "s_l2", courseId: "c_wa", startsAt: "2026-12-19T09:00:00Z", status: "ended" } as never);
  await db.attendance.insert(
    { id: "a_l1", sessionId: "s_l1", courseId: "c_wa", studentId: "u_late", status: "late", markedAt: "2026-12-18T10:00:00.000Z" } as never,
    { id: "a_l2", sessionId: "s_l2", courseId: "c_wa", studentId: "u_late", status: "excused", markedAt: "2026-12-19T10:00:00.000Z" } as never,
  );
  sent.length = 0;
  expect(await sendGuardianAlerts()).toBe(0); // only an absence is sent to a parent at once
  expect(sent).toEqual([]);

  ai = "Хорошей недели!";
  expect(await sendWeeklyReports()).toBe(1);
  const text = sent.at(-1)!.text;
  expect(text).toContain("1 из 1"); // late counts as there; the excused lesson is left out
  expect(text).toContain("18.12: был(а), опоздал(а)");
  expect(text).toContain("19.12: по уважительной причине");
  expect(text).not.toContain("не был(а)");
});
