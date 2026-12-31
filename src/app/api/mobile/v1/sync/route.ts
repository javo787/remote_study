import { getMobileSnapshot } from "@/server/dal/mobile.dal";
import { mobileRoute, reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

export const GET = mobileRoute(async () => reply(await getMobileSnapshot()));
