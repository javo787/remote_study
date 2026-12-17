import { NextResponse, type NextRequest } from "next/server";
import { handleParentMessage } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const secret = process.env.EVOLUTION_API_KEY;
  if (!secret || body?.apikey !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  const key = body.data?.key;
  if (body.event === "messages.upsert" && key && !key.fromMe && !key.remoteJid?.endsWith("@g.us")) {
    const jid: string | undefined = [key.remoteJidAlt, key.senderPn, key.remoteJid].find((j) => j?.endsWith("@s.whatsapp.net"));
    const msg = body.data.message;
    if (jid) await handleParentMessage(jid.split("@")[0]!, msg?.conversation ?? msg?.extendedTextMessage?.text ?? "");
  }
  return NextResponse.json({ ok: true });
}
