import { getCurrentUser } from "@/server/auth";
import { getFirebaseWebConfig } from "@/server/firebase-config";
import { FirebaseSecurityForm } from "./FirebaseSecurityForm";
import { SecurityForm } from "./SecurityForm";

/** Password form for the current sign-in mode: Firebase when it is configured, the local store otherwise. */
export async function SecuritySection() {
  const [config, user] = await Promise.all([getFirebaseWebConfig(), getCurrentUser()]);
  return config && user ? <FirebaseSecurityForm config={config} email={user.email} /> : <SecurityForm />;
}
