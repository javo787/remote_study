import { readFirebaseConfig } from "@/server/firebase-config";
import { reply } from "@/server/mobile";

export const dynamic = "force-dynamic";

/** The public Firebase settings the site already ships to every browser, so the app needs only the site's address. */
export async function GET() {
  const c = readFirebaseConfig();
  if (!c) return reply({ code: "noFirebase" }, 503);
  return reply({ apiKey: c.apiKey, projectId: c.projectId, authDomain: c.authDomain });
}
