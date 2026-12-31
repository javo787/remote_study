import { randomUUID } from "expo-crypto";
import * as Network from "expo-network";
import { deleteUser, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut as firebaseSignOut, type Auth } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, AppState } from "react-native";
import { getDictionary, isLocale, type Dictionary } from "@/lib/i18n";
import type { MobileSnapshot } from "@/lib/mobile";
import type { StudyLibrary } from "@/lib/srs/library";
import type { Rating } from "@/lib/srs/types";
import type { Locale } from "@/types";
import { ApiError, createApi, Offline, SignedOut, type Api } from "../core/api";
import { listDrafts, type Draft } from "../core/homework";
import { keys, type Storage } from "../core/storage";
import { answerCard, loadLibrary, readClock, unsentAnswers } from "../core/study";
import { syncAll } from "../core/sync";
import { strings, type Strings } from "../strings";
import { files } from "./files";
import { firebaseAuth, idToken, type FirebaseConfig } from "./firebase";
import { forgetGoogle, signInWithApple, signInWithGoogle } from "./social";
import { openStorage } from "./sqlite-storage";

/** The site the app belongs to. Set in eas.json; change it there when the domain changes. */
const SITE = (process.env.EXPO_PUBLIC_SITE_URL ?? "https://anvilacademy.run.place").replace(/\/+$/, "");
/** How soon after an answer it is sent: often enough for the teacher to follow, rarely enough for a weak line. */
const SEND_AFTER_MS = 4000;

export interface Me {
  id: string;
  name: string;
  email: string;
}

/** Why the last attempt to sign in did not work: a key of `Strings.signInErrors`. */
export type SignInError = "invalid" | "offline" | "suspended" | "notStudent" | "emailTaken" | "noAccount" | "social" | "tooMany" | "server";

type Status = "loading" | "needsInternet" | "signedOut" | "ready";

interface State {
  status: Status;
  me: Me | null;
  snapshot: MobileSnapshot | null;
  library: StudyLibrary | null;
  drafts: Draft[];
  /** Server clock minus the phone's. */
  skew: number;
  pendingAnswers: number;
  syncing: boolean;
  offline: boolean;
  /** The last sync reached the server but did not go through. */
  failed: boolean;
  signInError: SignInError | null;
}

interface App extends State {
  locale: Locale;
  setLocale(locale: Locale): void;
  /** The site's words. */
  t: Dictionary;
  /** The app's own words. */
  s: Strings;
  storage: Storage | null;
  signIn(email: string, password: string): Promise<void>;
  signInWith(provider: "google" | "apple"): Promise<void>;
  resetPassword(email: string): Promise<boolean>;
  signOut(): void;
  retry(): void;
  sync(): Promise<void>;
  /** Re-reads what is on the phone after something changed there. */
  refresh(): Promise<void>;
  rate(cardId: string, rating: Rating, durationMs: number): Promise<void>;
  join(code: string): Promise<string>;
}

const Context = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(Context);
  if (!app) throw new Error("useApp outside AppProvider");
  return app;
}

const EMPTY: State = {
  status: "loading",
  me: null,
  snapshot: null,
  library: null,
  drafts: [],
  skew: 0,
  pendingAnswers: 0,
  syncing: false,
  offline: false,
  failed: false,
  signInError: null,
};

function deviceLocale(): Locale {
  const tag = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);
  return isLocale(tag) ? tag : "ru";
}

function signInError(error: unknown): SignInError {
  if (error instanceof Offline) return "offline";
  if (error instanceof ApiError) return error.code === "suspended" || error.code === "notStudent" || error.code === "emailTaken" || error.code === "noAccount" ? error.code : "server";
  const code = (error as { code?: string }).code ?? "";
  if (code === "auth/network-request-failed") return "offline";
  if (code === "auth/too-many-requests") return "tooMany";
  if (code === "auth/user-disabled") return "suspended";
  if (code === "auth/account-exists-with-different-credential") return "emailTaken";
  return code.startsWith("auth/") ? "invalid" : "server";
}

/** The same for Google and Apple, where "wrong password" would make no sense. */
function socialError(error: unknown): SignInError {
  const known = signInError(error);
  return known === "invalid" || known === "server" ? "social" : known;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(EMPTY);
  const [locale, setLocaleState] = useState<Locale>(deviceLocale);
  const [storage, setStorage] = useState<Storage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const set = useCallback((patch: Partial<State>) => setState((s) => ({ ...s, ...patch })), []);

  const auth = useRef<Auth | null>(null);
  const api = useRef<Api | null>(null);
  const uid = useRef<string | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshFrom = useCallback(
    async (db: Storage, id: string) => {
      const [snapshot, library, drafts, clock, pending] = await Promise.all([
        db.read<MobileSnapshot>(keys.snapshot(id)),
        loadLibrary(db, id),
        listDrafts(db, id),
        readClock(db, id),
        unsentAnswers(db, id),
      ]);
      if (uid.current === id) set({ snapshot, library, drafts, skew: clock.skew, pendingAnswers: pending.length });
    },
    [set],
  );

  const refresh = useCallback(async () => {
    if (storage && uid.current) await refreshFrom(storage, uid.current);
  }, [storage, refreshFrom]);

  /** One sync at a time; whatever is asked for while it runs is done by one more round after it. */
  const sync = useCallback((): Promise<void> => {
    const db = storage;
    const id = uid.current;
    const client = api.current;
    if (!db || !id || !client) return Promise.resolve();
    if (running.current) {
      again.current = true;
      return running.current;
    }
    set({ syncing: true });
    running.current = (async () => {
      try {
        do {
          again.current = false;
          await syncAll({ storage: db, uid: id, api: client, files });
        } while (again.current);
        set({ offline: false, failed: false });
      } catch (error) {
        if (error instanceof Offline) set({ offline: true, failed: false });
        else if (error instanceof SignedOut) await firebaseSignOut(auth.current!);
        else if (error instanceof ApiError && (error.code === "suspended" || error.code === "notStudent")) {
          set({ signInError: error.code });
          await firebaseSignOut(auth.current!);
        } else {
          console.warn("[sync]", error);
          set({ offline: false, failed: true });
        }
      } finally {
        running.current = null;
        await refreshFrom(db, id);
        set({ syncing: false });
      }
    })();
    return running.current;
  }, [storage, set, refreshFrom]);

  const syncSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void sync(), SEND_AFTER_MS);
  }, [sync]);

  // Open the phone's storage and the sign-in. The first launch needs a connection; later ones do not.
  useEffect(() => {
    let alive = true;
    let stop = () => {};
    (async () => {
      set({ status: "loading" });
      const db = await openStorage();
      const saved = await db.read<string>("app:locale");
      if (isLocale(saved)) setLocaleState(saved);

      let config = await db.read<FirebaseConfig>("app:config");
      if (!config) {
        const res = await fetch(`${SITE}/api/mobile/v1/config`).catch(() => null);
        const json = res?.ok ? ((await res.json().catch(() => null)) as FirebaseConfig | null) : null;
        if (!json?.apiKey) return set({ status: "needsInternet" });
        config = json;
        await db.write("app:config", config);
      }
      if (!alive) return;

      const firebase = firebaseAuth(config);
      auth.current = firebase;
      api.current = createApi({ base: SITE, token: () => idToken(firebase) });
      setStorage(db);

      stop = onAuthStateChanged(firebase, async (user) => {
        if (!user) {
          uid.current = null;
          setState((s) => ({ ...EMPTY, status: "signedOut", signInError: s.signInError }));
          return;
        }
        // Who this is on the site. Asked once, then kept, so the app opens offline.
        let me = await db.read<Me>(`app:me:${user.uid}`);
        if (!me) {
          try {
            me = (await api.current!.post<{ user: Me }>("/session", {})).user;
            await db.write(`app:me:${user.uid}`, me);
          } catch (error) {
            set({ signInError: signInError(error) });
            // A Google or Apple account that has just been made here and belongs to nobody is not left behind.
            const brandNew = user.metadata.creationTime === user.metadata.lastSignInTime;
            if (error instanceof ApiError && error.code === "noAccount" && brandNew) await deleteUser(user).catch(() => {});
            forgetGoogle();
            await firebaseSignOut(firebase);
            return;
          }
        }
        uid.current = me.id;
        await refreshFrom(db, me.id);
        set({ status: "ready", me, signInError: null });
      });
    })().catch((error) => {
      console.warn("[start]", error);
      set({ status: "needsInternet" });
    });
    return () => {
      alive = false;
      stop();
    };
  }, [attempt, set, refreshFrom]);

  // Sync when the student is signed in, when the app comes back to the screen and when the connection does.
  useEffect(() => {
    if (state.status !== "ready") return;
    void sync();
    const shown = AppState.addEventListener("change", (next) => next === "active" && void sync());
    const network = Network.addNetworkStateListener((e) => e.isInternetReachable && void sync());
    return () => {
      shown.remove();
      network.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state.status, state.me?.id, sync]);

  const app = useMemo<App>(() => {
    const t = getDictionary(locale);
    const s = strings[locale];
    return {
      ...state,
      locale,
      t,
      s,
      storage,
      setLocale(next) {
        setLocaleState(next);
        void storage?.write("app:locale", next);
      },
      async signIn(email, password) {
        set({ signInError: null });
        try {
          await signInWithEmailAndPassword(auth.current!, email.trim(), password);
        } catch (error) {
          set({ signInError: signInError(error) });
        }
      },
      async signInWith(provider) {
        set({ signInError: null });
        try {
          await (provider === "google" ? signInWithGoogle : signInWithApple)(auth.current!);
        } catch (error) {
          console.warn("[sign-in]", error);
          set({ signInError: socialError(error) });
        }
      },
      async resetPassword(email) {
        try {
          await sendPasswordResetEmail(auth.current!, email.trim());
          return true;
        } catch (error) {
          set({ signInError: signInError(error) });
          return false;
        }
      },
      signOut() {
        const leave = () => {
          forgetGoogle();
          void firebaseSignOut(auth.current!);
        };
        if (!state.pendingAnswers && !state.drafts.length) return leave();
        // Nothing is thrown away: it waits on this phone for the same student.
        Alert.alert(t.common.logout, s.signOutPending, [{ text: t.common.cancel, style: "cancel" }, { text: t.common.logout, onPress: leave }]);
      },
      retry: () => setAttempt((n) => n + 1),
      sync,
      refresh,
      async rate(cardId, rating, durationMs) {
        const id = uid.current;
        if (!storage || !id) return;
        // Read afresh: a sync may have brought a newer library since the card was shown.
        const library = await loadLibrary(storage, id);
        if (!library) return;
        await answerCard(storage, id, library, { cardId, rating, durationMs, key: randomUUID(), deviceNow: Date.now() });
        await refreshFrom(storage, id);
        syncSoon();
      },
      async join(code) {
        const joined = await api.current!.post<{ courseTitle: string }>("/join", { code });
        await sync();
        return joined.courseTitle;
      },
    };
  }, [state, locale, storage, set, sync, refresh, refreshFrom, syncSoon]);

  return <Context.Provider value={app}>{children}</Context.Provider>;
}
