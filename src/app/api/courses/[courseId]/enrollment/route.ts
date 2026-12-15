import { NextResponse } from "next/server";
import { getEnrollmentState } from "@/server/dal/tests.dal";

export const dynamic = "force-dynamic";

/**
 * Who is looking at this course and whether they are already on it. A course page is cached and served without
 * running the server, so the browser asks here (see EnrollPanel). Cheap: one user read and one count.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const state = await getEnrollmentState(courseId.slice(0, 64)).catch(() => ({ role: null, enrolled: false }));
  return NextResponse.json(state, { headers: { "Cache-Control": "private, no-store" } });
}
