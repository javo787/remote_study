/** Public Firebase web config. Safe to ship to the browser — it identifies the project, it is not a secret. */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  appId?: string;
  messagingSenderId?: string;
  /** Web Push certificate key (Firebase console → Cloud Messaging). Without it push stays disabled. */
  vapidKey?: string;
}

/** Browser push needs the VAPID key plus the sender id and app id that the service worker is initialised with. */
export const pushConfigured = (c: FirebaseWebConfig | null): c is FirebaseWebConfig => Boolean(c?.vapidKey && c.messagingSenderId && c.appId);
