import { createHmac, timingSafeEqual } from "node:crypto";
const DAY = 86_400_000;
const sign = (body: string, secret: string) => createHmac("sha256", secret).update(`guardian:${body}`).digest("hex").slice(0, 12);

/** A signed, 7-day code that ties a parent's WhatsApp message to one student. */
export function makeCode(studentId: string, secret: string, now = Date.now()) {
  const body = `${studentId}.${(Math.floor(now / DAY) + 7).toString(36)}`;
  return `AV.${body}.${sign(body, secret)}`;
}
export function readCode(text: string, secret: string, now = Date.now()): string | null {
  const m = /AV\.([\w-]+)\.([0-9a-z]+)\.([0-9a-f]{12})/.exec(text);
  if (!m || !timingSafeEqual(Buffer.from(m[3]!), Buffer.from(sign(`${m[1]}.${m[2]}`, secret)))) return null;
  return parseInt(m[2]!, 36) >= Math.floor(now / DAY) ? m[1]! : null;
}

/** An AI answer may quote only numbers that are in the facts it was given. */
export function onlyKnownNumbers(answer: string, facts: string) {
  const known = (facts.match(/\d+/g) ?? []).map(Number);
  return (answer.match(/\d+/g) ?? []).every((n) => known.includes(Number(n)));
}

export const dushanbeDay = (at: string | Date) =>
  new Date(at).toLocaleDateString("ru-RU", { timeZone: "Asia/Dushanbe", day: "2-digit", month: "2-digit" });

/** People rarely end a chat message with a full stop; an ellipsis stays. */
export const noFinalDot = (text: string) => text.trimEnd().replace(/(?<!\.)\.$/, "");
