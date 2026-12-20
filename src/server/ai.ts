import "server-only";

export interface AskOptions {
  /** Ask for JSON that follows this schema (Gemini `responseSchema`): the text returned is that JSON. */
  json?: Record<string, unknown>;
  temperature?: number;
  /** Per model; the default is 30 s. */
  timeoutMs?: number;
}

const MODELS = () => [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.5-flash-lite"];

/**
 * The one place that talks to Gemini. Returns null when there is no key, the service is down or it answered with
 * nothing: every caller must have a plan for that (a parent message is simply not sent, a teacher is told to retry).
 * The second model is the fallback when the first one is busy or refuses.
 */
export async function askGemini(system: string, question: string, opts: AskOptions = {}): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const generationConfig = {
    ...(opts.json ? { responseMimeType: "application/json", responseSchema: opts.json } : {}),
    ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
  };
  for (const model of MODELS()) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: question }] }],
        ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
    }).catch(() => null);
    if (!res?.ok) continue;
    const data = await res.json().catch(() => null);
    const text: string = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("").trim();
    if (text) return text;
  }
  return null;
}
