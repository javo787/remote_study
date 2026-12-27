import { after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sendCardReminders } from "@/server/cards-reminders";
import { cleanUploads } from "@/server/cleanup";
import { sendDueReminders } from "@/server/reminders";
import { sendWeeklyReports } from "@/server/parent-report";
import { sendGuardianAlerts } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

/** The scheduler proves itself with CRON_SECRET: `Authorization: Bearer <secret>`, or `?key=<secret>` for pingers that cannot send headers. */
function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false; // no secret configured: the route stays closed
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? req.nextUrl.searchParams.get("key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Sends the class and assignment reminders that are due. Call it every 5 minutes. */
export async function GET(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    after(() => cleanUploads().catch((err) => console.error("[cron/cleanup] failed", err)));
    // The daily card reminder scans every course with cards, so it is sent after the reply too: it must not hold up the class reminders.
    after(() =>
      sendCardReminders()
        .then((sent) => void (sent && console.info(`[cron/cards] reminded ${sent} students`)))
        .catch((err) => console.error("[cron/cards] failed", err)),
    );
    // Sent after the reply: WhatsApp pauses would make an external scheduler time out.
  after(async () => {
    await sendGuardianAlerts();
    await sendWeeklyReports();
  });
  return NextResponse.json({ ok: true, ...(await sendDueReminders()) });
  } catch (err) {
    console.error("[cron/reminders] failed", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
