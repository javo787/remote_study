import { RimCard } from "@/components/ui/RimCard";
import { getCurrentUser } from "@/server/auth";
import { pushConfigured } from "@/lib/firebase-config";
import { getFirebaseWebConfig } from "@/server/firebase-config";
import { PushToggle } from "./PushToggle";

/** Settings card for browser push. Absent when Firebase / the VAPID key is not configured. */
export async function PushSection() {
  const [config, user] = await Promise.all([getFirebaseWebConfig(), getCurrentUser()]);
  if (!user || !pushConfigured(config)) return null;
  return (
    <RimCard pad="lg" className="max-w-3xl">
      <PushToggle config={config} userId={user.id} />
    </RimCard>
  );
}
