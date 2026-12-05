import "server-only";
import { getCurrentUser } from "@/server/auth";
import { getStore, newId } from "@/server/db";
import type { NotificationKind } from "@/server/db/schema";
import { UnauthorizedError } from "@/server/errors";
import type { Locale } from "@/types";

export interface NotificationDto {
  id: string;
  kind: NotificationKind;
  params: Record<string, string>;
  /** Locale-less path; the UI prefixes the viewer's locale. */
  url: string;
  createdAt: string;
  read: boolean;
}

const requireUser = async () => {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
};

/** Newest first, plus the total unread count for the badge. */
export async function listMyNotifications(limit = 15): Promise<{ items: NotificationDto[]; unread: number }> {
  const user = await requireUser();
  const { notifications } = await getStore();
  const [rows, unread] = await Promise.all([
    notifications.find({ userId: user.id }, { sort: { createdAt: -1 }, limit, fields: ["id", "kind", "params", "url", "createdAt", "read"] }),
    notifications.count({ userId: user.id, read: false }),
  ]);
  return { items: rows as unknown as NotificationDto[], unread };
}

export async function countMyUnreadNotifications(): Promise<number> {
  const user = await getCurrentUser();
  if (!user) return 0;
  const { notifications } = await getStore();
  return notifications.count({ userId: user.id, read: false });
}

/** Marks the given notifications (or all of them) as read — only ever the caller's own. */
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  const user = await requireUser();
  const { notifications } = await getStore();
  await notifications.update({ userId: user.id, read: false, ...(ids ? { id: { $in: ids } } : {}) }, { $set: { read: true } }, { many: true });
}

const TOKEN_TTL_MS = 60 * 24 * 3600 * 1000;

/** One row per browser token; a token that moves to another account (shared computer) moves with the latest sign-in. */
export async function registerPushToken(token: string, locale: Locale): Promise<void> {
  const user = await requireUser();
  const { pushTokens } = await getStore();
  const expireAt = new Date(Date.now() + TOKEN_TTL_MS);
  const refresh = () => pushTokens.update({ token }, { $set: { userId: user.id, locale, expireAt } });
  if (await refresh()) return;
  try {
    await pushTokens.insert({ id: newId("pt"), userId: user.id, token, locale, createdAt: new Date().toISOString(), expireAt });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    await refresh(); // registered concurrently
  }
}

/** Own tokens only. Without `token`, signs this account out of push on every browser. */
export async function removePushToken(token?: string): Promise<void> {
  const user = await requireUser();
  const { pushTokens } = await getStore();
  await pushTokens.remove({ userId: user.id, ...(token ? { token } : {}) }, { many: true });
}
