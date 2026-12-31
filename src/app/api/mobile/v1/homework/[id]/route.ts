import { z } from "zod";
import { ANSWER_MAX, getMyAssignment, submitWork } from "@/server/dal/homework.dal";
import { mobileRoute, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

const body = z.object({
  answer: z.string().max(ANSWER_MAX).default(""),
  link: z.string().max(500).default(""),
  images: z.array(z.string().max(500)).max(10).default([]),
});

export const POST = mobileRoute<{ id: string }>(async (req, { id }) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ code: "invalid" }, 400);
  const work = parsed.data;
  const now = await getMyAssignment(id);
  // The app sends again when a reply was lost on the way. Work that is already in stays as it was, with its time, so a
  // retry after the deadline cannot turn work handed in on time into late work.
  const same =
    now.status === "submitted" &&
    (now.answer ?? "") === work.answer.trim() &&
    (now.link ?? "") === work.link.trim() &&
    now.images.join(" ") === work.images.join(" ");
  if (!same) await submitWork(id, work);
  return reply(await getMyAssignment(id));
});
