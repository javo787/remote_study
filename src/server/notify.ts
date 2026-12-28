import "server-only";
import { after } from "next/server";
import { getDictionary, withLocale } from "@/lib/i18n";
import { renderNotification } from "@/lib/notifications";
import { getStore, newId } from "@/server/db";
import type { NotificationKind } from "@/server/db/schema";
import { canSendPush, getAdminMessaging } from "@/server/firebase-admin";

export interface NotifyInput {
  kind: NotificationKind;
  /** Values for the dictionary template — plain strings only. */
  params?: Record<string, string>;
  /** Locale-less path, e.g. "/dashboard/messages". */
  url: string;
}

const KEEP_DAYS = 60;

/**
 * How long the push service may hold a message for a phone that is offline, and how urgent it is. A class reminder
 * that arrives after the class began is noise, so it expires fast; everything not listed lives for a day.
 */
const DELIVERY: Partial<Record<NotificationKind, { ttl: number; urgency: "high" | "normal" }>> = {
  "session-reminder": { ttl: 20 * 60, urgency: "high" },
  "session-cancelled": { ttl: 6 * 3600, urgency: "high" },
  message: { ttl: 24 * 3600, urgency: "high" },
  // Sent for an evening of study: a phone that wakes up the next morning should not buzz about yesterday's cards.
  "cards-remind": { ttl: 4 * 3600, urgency: "normal" },
  "cards-streak": { ttl: 4 * 3600, urgency: "normal" },
};
const DEFAULT_DELIVERY = { ttl: 24 * 3600, urgency: "normal" } as const;
const DEAD_TOKEN_CODES = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]);

async function store(userIds: string[], n: NotifyInput) {
  const { notifications } = await getStore();
  const now = Date.now();
  await notifications.insert(
    ...userIds.map((userId) => ({
      id: newId("n"),
      userId,
      kind: n.kind,
      params: n.params ?? {},
      url: n.url,
      createdAt: new Date(now).toISOString(),
      read: false,
      expireAt: new Date(now + KEEP_DAYS * 24 * 3600 * 1000),
    })),
  );
}

async function push(userIds: string[], n: NotifyInput) {
  if (!canSendPush()) return;
  const { pushTokens } = await getStore();
  const rows = await pushTokens.find({ userId: { $in: userIds } });
  if (!rows.length) return;

  // Data-only messages: the service worker builds the notification, so the wording follows each browser's language.
  const messages = rows.map((r) => {
    const { title, body } = renderNotification(getDictionary(r.locale), n.kind, n.params ?? {});
    const { ttl, urgency } = DELIVERY[n.kind] ?? DEFAULT_DELIVERY;
    const url = withLocale(r.locale, n.url);
    // Only chat messages are grouped (one notification per conversation); every other event is shown on its own.
    const data: Record<string, string> = { title, body, url, ...(n.kind === "message" ? { tag: url } : {}) };
    return { token: r.token, data, webpush: { headers: { TTL: String(ttl), Urgency: urgency } } };
  });
  const dead: string[] = [];
  const failures = new Map<string, number>();
  for (let i = 0; i < messages.length; i += 500) {
    const batch = messages.slice(i, i + 500);
    // sendEach does not throw for individual tokens — each result says whether it was delivered.
    const res = await (await getAdminMessaging()).sendEach(batch);
    res.responses.forEach((r, j) => {
      if (r.success || !r.error) return;
      if (DEAD_TOKEN_CODES.has(r.error.code)) dead.push(batch[j]!.token);
      else failures.set(r.error.code, (failures.get(r.error.code) ?? 0) + 1);
    });
  }
  if (failures.size) console.error("[notify] push not delivered:", Object.fromEntries(failures));
  if (dead.length) await pushTokens.remove({ token: { $in: dead } }, { many: true });
}

/**
 * Tells people something happened: an in-app notification for each, plus a push to their subscribed browsers.
 * Runs after the response has been sent so it never slows the action that triggered it, and never throws.
 */
export function notifyUsers(userIds: string[], n: NotifyInput): void {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const job = async () => {
    try {
      await store(ids, n);
      await push(ids, n);
    } catch (err) {
      console.error("[notify] failed", err);
    }
  };
  try {
    after(job);
  } catch {
    void job(); // outside a request (scripts, tests)
  }
}
