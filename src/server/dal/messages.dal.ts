import "server-only";
import { assertPermission } from "@/server/auth";
import { db, newId } from "@/server/db";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { toPerson, userById, type PersonDto } from "./dto";

export interface ConversationDto {
  id: string;
  course: { id: string; title: string };
  other: PersonDto;
  preview: string;
  lastAt: string;
  unread: number;
  messages: Array<{ id: string; mine: boolean; text: string; sentAt: string }>;
}

export async function listConversations(q?: string): Promise<ConversationDto[]> {
  const user = await assertPermission("message:send");
  const needle = q?.trim().toLowerCase();
  return db.conversations
    .filter((c) => (user.role === "admin" ? true : c.studentId === user.id || c.teacherId === user.id))
    .map((c): ConversationDto => {
      const otherId = c.studentId === user.id ? c.teacherId : c.studentId;
      const last = c.messages[c.messages.length - 1]!;
      const course = db.courses.find((x) => x.id === c.courseId);
      return {
        id: c.id,
        course: { id: c.courseId, title: course?.title ?? "" },
        other: toPerson(userById(otherId)),
        preview: last.text,
        lastAt: last.sentAt,
        unread: c.messages.filter((m) => m.fromId !== user.id && !m.read).length,
        messages: c.messages.map((m) => ({ id: m.id, mine: m.fromId === user.id, text: m.text, sentAt: m.sentAt })),
      };
    })
    .filter((c) => !needle || c.other.name.toLowerCase().includes(needle) || c.course.title.toLowerCase().includes(needle) || c.preview.toLowerCase().includes(needle))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

export async function sendMessage(conversationId: string, text: string) {
  const user = await assertPermission("message:send");
  const conv = db.conversations.find((c) => c.id === conversationId);
  if (!conv) throw new NotFoundError();
  if (conv.studentId !== user.id && conv.teacherId !== user.id) throw new ForbiddenError();
  conv.messages.push({ id: newId("m"), fromId: user.id, text, sentAt: new Date().toISOString(), read: false });
}

export async function markConversationRead(conversationId: string) {
  const user = await assertPermission("message:send");
  const conv = db.conversations.find((c) => c.id === conversationId);
  if (!conv || (conv.studentId !== user.id && conv.teacherId !== user.id)) return;
  for (const m of conv.messages) if (m.fromId !== user.id) m.read = true;
}
