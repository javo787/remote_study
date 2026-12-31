import AsyncStorage from "@react-native-async-storage/async-storage";
import { initializeApp } from "firebase/app";
// @ts-expect-error `getReactNativePersistence` is in the React Native build of firebase/auth only; its types omit it.
import { getReactNativePersistence, initializeAuth, type Auth, type Persistence } from "firebase/auth";
import { Offline, SignedOut } from "../core/api";

export interface FirebaseConfig {
  apiKey: string;
  projectId: string;
  authDomain?: string;
}

let auth: Auth | null = null;

/** The sign-in is remembered on the phone, so the app opens without a connection. */
export function firebaseAuth(config: FirebaseConfig): Auth {
  auth ??= initializeAuth(initializeApp(config), { persistence: (getReactNativePersistence as (s: unknown) => Persistence)(AsyncStorage) });
  return auth;
}

/** A token for the next request. Firebase renews it itself; renewing needs a connection. */
export async function idToken(from: Auth): Promise<string> {
  const user = from.currentUser;
  if (!user) throw new SignedOut();
  try {
    return await user.getIdToken();
  } catch (error) {
    if ((error as { code?: string }).code === "auth/network-request-failed") throw new Offline();
    throw new SignedOut();
  }
}
