import { POST as cards } from "@/app/api/cards/route";
import { mobileRoute } from "@/server/mobile";

export const dynamic = "force-dynamic";

/** The study screen's protocol (queue, typed, sync), unchanged; only the way of signing in differs. */
export const POST = mobileRoute((req) => cards(req));
