import "server-only";
import { assertPermission } from "@/server/auth";
import { getStore, newId } from "@/server/db";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { notifyUsers } from "@/server/notify";
import { loadUsers, toPerson, type PersonDto } from "./dto";

export interface ConversationDto {
  id: string;
  course: { id: string; title: string };
  other: PersonDto;
  preview: string;
  lastAt: string;
  unread: number;
  messages: Array<{ id: string; mine: boolean; text: string; sentAt: string }>;
}

/**
 * Inbox for the current user. Only the conversation named by `openId` carries its messages;
 * the list itself is built from the denormalised preview fields + one unread query.
 */
export async function listConversations(q?: string, openId?: string): Promise<ConversationDto[]> {
  const user = await assertPermission("message:send");
  const needle = q?.trim().toLowerCase();
  const { conversations, messages, courses } = await getStore();
  const convs = await conversations.find(user.role === "admin" ? {} : { $or: [{ studentId: user.id }, { teacherId: user.id }] }, { sort: { lastAt: -1 } });
  if (!convs.length) return [];
  const ids = convs.map((c) => c.id);
  const [unreadRows, opened, people, titles] = await Promise.all([
    messages.find({ conversationId: { $in: ids }, fromId: { $ne: user.id }, read: false }, { fields: ["conversationId"] }),
    openId && ids.includes(openId) ? messages.find({ conversationId: openId }, { sort: { sentAt: 1 } }) : [],
    loadUsers(convs.map((c) => (c.studentId === user.id ? c.teacherId : c.studentId))),
    courses.find({ id: { $in: [...new Set(convs.map((c) => c.courseId))] } }, { fields: ["id", "title"] }),
  ]);
  const unread = new Map<string, number>();
  for (const m of unreadRows) unread.set(m.conversationId, (unread.get(m.conversationId) ?? 0) + 1);
  const titleOf = new Map(titles.map((c) => [c.id, c.title]));

  return convs
    .flatMap((c): ConversationDto[] => {
      const other = people.get(c.studentId === user.id ? c.teacherId : c.studentId);
      if (!other) return [];
      return [{
        id: c.id,
        course: { id: c.courseId, title: titleOf.get(c.courseId) ?? "" },
        other: toPerson(other),
        preview: c.lastText,
        lastAt: c.lastAt,
        unread: unread.get(c.id) ?? 0,
        messages: c.id === openId ? opened.map((m) => ({ id: m.id, mine: m.fromId === user.id, text: m.text, sentAt: m.sentAt })) : [],
      }];
    })
    .filter((c) => !needle || c.other.name.toLowerCase().includes(needle) || c.course.title.toLowerCase().includes(needle) || c.preview.toLowerCase().includes(needle));
}

/** Unread messages addressed to the current user (sidebar badge) — a count, not a payload. */
export async function countUnread(): Promise<number> {
  const user = await assertPermission("message:send");
  const { conversations, messages } = await getStore();
  const ids = (await conversations.find({ $or: [{ studentId: user.id }, { teacherId: user.id }] }, { fields: ["id"] })).map((c) => c.id);
  return ids.length ? messages.count({ conversationId: { $in: ids }, fromId: { $ne: user.id }, read: false }) : 0;
}

export async function sendMessage(conversationId: string, text: string) {
  const user = await assertPermission("message:send");
  const { conversations, messages } = await getStore();
  const conv = await conversations.findOne({ id: conversationId });
  if (!conv) throw new NotFoundError();
  if (conv.studentId !== user.id && conv.teacherId !== user.id) throw new ForbiddenError();
  const sentAt = new Date().toISOString();
  await messages.insert({ id: newId("m"), conversationId, fromId: user.id, text, sentAt, read: false });
  await conversations.update({ id: conversationId }, { $set: { lastText: text, lastAt: sentAt } });

  const toTeacher = conv.studentId === user.id;
  notifyUsers([toTeacher ? conv.teacherId : conv.studentId], {
    kind: "message",
    params: { name: user.name, text: text.length > 90 ? `${text.slice(0, 89)}…` : text },
    url: `${toTeacher ? "/teacher" : "/dashboard"}/messages?c=${conversationId}`,
  });
}

export async function markConversationRead(conversationId: string) {
  const user = await assertPermission("message:send");
  const { conversations, messages } = await getStore();
  const conv = await conversations.findOne({ id: conversationId }, { fields: ["id", "studentId", "teacherId"] });
  if (!conv || (conv.studentId !== user.id && conv.teacherId !== user.id)) return;
  await messages.update({ conversationId, fromId: { $ne: user.id }, read: false }, { $set: { read: true } }, { many: true });
}
