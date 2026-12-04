import type { ZodError } from "zod";

/** Collapse a ZodError into { field: [messageCode] } — messages are dictionary keys, not prose. */
export function fieldErrors(error: ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/** Plain-object copy of FormData (strings only) so it can be echoed back into the form. */
export function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

/** Only allow same-site, locale-prefixed return paths (prevents open redirects). */
export function safeNext(next: string | null | undefined, locale: string): string | null {
  if (!next || !next.startsWith(`/${locale}/`) || next.startsWith("//") || next.includes("\\")) return null;
  return next;
}
