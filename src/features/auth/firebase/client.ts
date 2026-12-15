import type { FirebaseApp } from "firebase/app";
import type { Auth } from "firebase/auth";
import type { FirebaseWebConfig } from "@/lib/firebase-config";

/**
 * Browser-side Firebase helpers. The SDK is loaded on demand so pages without Firebase never download it.
 *
 * Firebase is used only to *prove identity*: persistence is in-memory, every helper returns a fresh ID token
 * and signs out of the Firebase client again. The app's own session (Auth.js cookie) is what keeps people signed in.
 */
export const authApi = () => import("firebase/auth");

export async function getFirebaseApp(config: FirebaseWebConfig): Promise<FirebaseApp> {
  const { getApp, getApps, initializeApp } = await import("firebase/app");
  return getApps().length ? getApp() : initializeApp(config);
}

const instances = new Map<string, Promise<Auth>>();

export function getFirebaseAuth(config: FirebaseWebConfig, languageCode: string): Promise<Auth> {
  let pending = instances.get(config.projectId);
  if (!pending) {
    pending = (async () => {
      const [app, { browserPopupRedirectResolver, getAuth, inMemoryPersistence, initializeAuth }] = await Promise.all([getFirebaseApp(config), authApi()]);
      try {
        return initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
      } catch {
        return getAuth(app); // already initialised (Fast Refresh)
      }
    })();
    instances.set(config.projectId, pending);
    pending.catch(() => instances.delete(config.projectId));
  }
  return pending.then((auth) => {
    auth.languageCode = languageCode; // language of the verification / reset emails
    return auth;
  });
}

export async function signInWithEmail(config: FirebaseWebConfig, locale: string, email: string, password: string): Promise<string> {
  const api = await authApi();
  const auth = await getFirebaseAuth(config, locale);
  const { user } = await api.signInWithEmailAndPassword(auth, email, password);
  const token = await user.getIdToken();
  await api.signOut(auth);
  return token;
}

export async function signInWithGoogle(config: FirebaseWebConfig, locale: string): Promise<string> {
  const [api, auth] = await Promise.all([authApi(), getFirebaseAuth(config, locale)]);
  const provider = new api.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const { user } = await api.signInWithPopup(auth, provider);
  const token = await user.getIdToken();
  await api.signOut(auth);
  return token;
}

/**
 * Apple sign-in (Firebase provider "apple.com"). A popup, like Google: a redirect needs third-party storage for the
 * Firebase domain, which Safari blocks while the site lives on another domain than `authDomain`.
 * Apple shares the name only on the very first sign-in; Firebase keeps it, so later ID tokens still carry it.
 */
export async function signInWithApple(config: FirebaseWebConfig, locale: string): Promise<string> {
  const [api, auth] = await Promise.all([authApi(), getFirebaseAuth(config, locale)]);
  const provider = new api.OAuthProvider("apple.com");
  provider.addScope("email");
  provider.addScope("name");
  const { user } = await api.signInWithPopup(auth, provider);
  const token = await user.getIdToken();
  await api.signOut(auth);
  return token;
}

/** Creates the Firebase account, names it and sends the verification email (best effort). */
export async function registerWithEmail(
  config: FirebaseWebConfig,
  locale: string,
  input: { name: string; email: string; password: string },
): Promise<string> {
  const api = await authApi();
  const auth = await getFirebaseAuth(config, locale);
  const { user } = await api.createUserWithEmailAndPassword(auth, input.email, input.password);
  await api.updateProfile(user, { displayName: input.name }).catch(() => {});
  await api.sendEmailVerification(user).catch(() => {});
  const token = await user.getIdToken(true);
  await api.signOut(auth);
  return token;
}

export async function sendResetEmail(config: FirebaseWebConfig, locale: string, email: string): Promise<void> {
  const [api, auth] = await Promise.all([authApi(), getFirebaseAuth(config, locale)]);
  await api.sendPasswordResetEmail(auth, email);
}

/** Re-authenticates with the current password, then sets the new one. */
export async function changeFirebasePassword(config: FirebaseWebConfig, locale: string, email: string, current: string, next: string): Promise<void> {
  const [api, auth] = await Promise.all([authApi(), getFirebaseAuth(config, locale)]);
  const { user } = await api.signInWithEmailAndPassword(auth, email, current);
  try {
    await api.updatePassword(user, next);
  } finally {
    await api.signOut(auth);
  }
}
