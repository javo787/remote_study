import { after, NextResponse, type NextRequest } from "next/server";
import { answerParent } from "@/server/parent-report";
import { handleParentMessage } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

const seen = new Set<string>(); // the gateway may deliver a message twice

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const secret = process.env.EVOLUTION_API_KEY;
  if (!secret || body?.apikey !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  const key = body.data?.key;
  if (body.event === "messages.upsert" && key && !key.fromMe && !key.remoteJid?.endsWith("@g.us")) {
    const jid: string | undefined = [key.remoteJidAlt, key.senderPn, key.remoteJid].find((j) => j?.endsWith("@s.whatsapp.net"));
    const msg = body.data.message;
    if (jid && !seen.has(key.id)) {
      seen.add(key.id);
      if (seen.size > 1000) seen.clear();
      const phone = jid.split("@")[0]!;
      const text: string = msg?.conversation ?? msg?.extendedTextMessage?.text ?? (msg?.audioMessage ? "[голосовое сообщение]" : "");
      // Answer after replying to the gateway: the AI can take longer than a webhook may wait.
      after(async () => {
        if ((await handleParentMessage(phone, text)) === "question") await answerParent(phone, text);
      });
    }
  }
  return NextResponse.json({ ok: true });
}
