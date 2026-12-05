import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { listMyNotifications } from "@/server/dal/notifications.dal";

export const dynamic = "force-dynamic";

/** Polled by the bell in the top bar. Private: always the signed-in user's own notifications. */
export async function GET() {
  if (!(await getCurrentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json(await listMyNotifications(15), { headers: { "Cache-Control": "no-store" } });
}
