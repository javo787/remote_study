import type { Dictionary } from "@/lib/dictionaries/en";
import { fmt } from "@/lib/i18n";
import type { NotificationKind } from "@/server/db/schema";

/** What the UI and the push payload show for a stored notification — worded in the reader's language. */
export function renderNotification(t: Dictionary, kind: NotificationKind, params: Record<string, string>): { title: string; body: string } {
  const k = t.notifications.kinds[kind];
  return { title: fmt(k.title, params), body: fmt(k.body, params) };
}
