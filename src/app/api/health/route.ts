import { NextResponse } from "next/server";
import { getStore } from "@/server/db";

export const dynamic = "force-dynamic";

/** Liveness + data-store check — used by the Docker HEALTHCHECK and by uptime pingers (Render keep-alive etc.). */
export async function GET() {
  try {
    const { categories } = await getStore();
    await categories.count();
    return NextResponse.json({ ok: true, store: process.env.MONGODB_URI ? "mongodb" : "memory" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
