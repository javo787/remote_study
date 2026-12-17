/** A student's link to their work. Only a plain https address with no login in it, so a teacher never opens anything odd. */
export function parseWorkLink(raw: string | null | undefined): string | null {
  const text = (raw ?? "").trim();
  if (!text || text.length > 500) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}
