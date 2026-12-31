import { getStudyLibrary } from "@/server/dal/study.dal";
import { mobileRoute, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

export const GET = mobileRoute(async () => reply(await getStudyLibrary()));
