import { randomUUID } from "expo-crypto";
import * as Network from "expo-network";
import { deleteUser, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut as firebaseSignOut, type Auth } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, Appearance, AppState } from "react-native";
import { getDictionary, isLocale, type Dictionary } from "@/lib/i18n";
import type { MobileSnapshot, MobileUser } from "@/lib/mobile";
import { applyAnswer, type StudyLibrary } from "@/lib/srs/library";
import type { Rating } from "@/lib/srs/types";
import type { Locale } from "@/types";
import { ApiError, createApi, Offline, SignedOut, type Api } from "../core/api";
import { listDrafts, type Draft } from "../core/homework";
import { saveProfile, uploadAvatar } from "../core/profile";
import { keys, type Storage } from "../core/storage";
import { answerCard, loadLibrary, readClock, unsentAnswers } from "../core/study";
import { pushAll, syncAll } from "../core/sync";
import { strings, type Strings } from "../strings";
import { files, pickAvatar } from "./files";
import { firebaseAuth, idToken, type FirebaseConfig } from "./firebase";
import { forgetGoogle, signInWithApple, signInWithGoogle } from "./social";
import { openStorage } from "./sqlite-storage";

/** The site the app belongs to. Set in eas.json; change it there when the domain changes. */
const SITE = (process.env.EXPO_PUBLIC_SITE_URL ?? "https://anvilacademy.run.place").replace(/\/+$/, "");
/* Sending is cheap and fetching is not, so answers go up during a session and changes come down at its end. */
/** Answers are sent when the student pauses this long, or after this many. */
const PUSH_AFTER_MS = 20_000;
const PUSH_EVERY = 20;
/** Coming back to the app sooner than this only sends: little can have changed on the server. */
const PULL_AFTER_MS = 60_000;

/** "push" sends what the student did; "all" also fetches what changed. */
type Mode = "push" | "all";

export interface Me {
  id: string;
  name: string;
  email: string;
}

export type Theme = "system" | "light" | "dark";
export const THEMES: readonly Theme[] = ["system", "light", "dark"];

/** "system" gives the choice back to the phone. (The web preview has no such call.) */
const showTheme = (theme: Theme) => Appearance.setColorScheme?.(theme === "system" ? "unspecified" : theme);

/** Why a change to the profile did not go through: a key of `Strings.profile.errors`. */
export type ProfileError = "offline" | "noStorage" | "tooMany" | "server";

export function profileError(error: unknown): ProfileError {
  if (error instanceof Offline) return "offline";
  if (error instanceof ApiError) return error.code === "noStorage" ? "noStorage" : error.code === "rateLimited" ? "tooMany" : "server";
  return "server";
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
  /** The account has a password (Google and Apple accounts do not). */
  hasPassword: boolean;
}

interface App extends State {
  /** The student as last heard from the server. */
  user: MobileUser | null;
  theme: Theme;
  setTheme(theme: Theme): void;
  siteUrl: string;
  /** These three need a connection and throw when they cannot be done (see `profileError`). */
  saveDetails(change: { name?: string; phone?: string }): Promise<void>;
  changePhoto(from: "camera" | "library"): Promise<"done" | "cancelled" | "denied">;
  removePhoto(): Promise<void>;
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
  hasPassword: false,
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
  const [theme, setThemeState] = useState<Theme>("system");
  const [storage, setStorage] = useState<Storage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const set = useCallback((patch: Partial<State>) => setState((s) => ({ ...s, ...patch })), []);

  const auth = useRef<Auth | null>(null);
  const api = useRef<Api | null>(null);
  const uid = useRef<string | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const queued = useRef<Mode | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulledAt = useRef(0);
  const unsent = useRef(0);
  // The library in memory: answering a card changes it in place of reading it from the phone's storage again.
  const held = useRef<StudyLibrary | null>(null);
  const answers = useRef(0);

  const refreshFrom = useCallback(
    async (db: Storage, id: string) => {
      // A card answered while this reads may be missing from what was read: then read again.
      for (let stale = true; stale; ) {
        const before = answers.current;
        const [snapshot, library, drafts, clock, pending] = await Promise.all([
          db.read<MobileSnapshot>(keys.snapshot(id)),
          loadLibrary(db, id),
          listDrafts(db, id),
          readClock(db, id),
          unsentAnswers(db, id),
        ]);
        stale = before !== answers.current;
        if (!stale && uid.current === id) {
          held.current = library;
          set({ snapshot, library, drafts, skew: clock.skew, pendingAnswers: pending.length });
        }
      }
    },
    [set],
  );

  const refresh = useCallback(async () => {
    if (storage && uid.current) await refreshFrom(storage, uid.current);
  }, [storage, refreshFrom]);

  /** One run at a time; whatever is asked for while it runs is done by one more round after it. */
  const run = useCallback(
    (mode: Mode): Promise<void> => {
      const db = storage;
      const id = uid.current;
      const client = api.current;
      if (!db || !id || !client) return Promise.resolve();
      if (mode === "all") set({ syncing: true });
      if (running.current) {
        queued.current = queued.current === "all" ? "all" : mode;
        return running.current;
      }
      running.current = (async () => {
        const deps = { storage: db, uid: id, api: client, files };
        let reread = false;
        let reached = false;
        try {
          for (let next: Mode | null = mode; next; next = queued.current) {
            queued.current = null;
            unsent.current = 0;
            if (next === "push") {
              const sent = await pushAll(deps);
              if (sent.homework) reread = true;
              if (sent.homework || sent.answers) reached = true;
            } else {
              reread = reached = true;
              // Noted at the start, so a second reason to sync arriving meanwhile does not fetch again.
              pulledAt.current = Date.now();
              await syncAll(deps);
            }
          }
          // With nothing to send, nothing was learnt about the connection.
          if (reached) set({ offline: false, failed: false });
        } catch (error) {
          // The next chance does everything.
          pulledAt.current = 0;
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
          queued.current = null;
          // After sending only answers, what is on screen is still right: no need to read the cards again.
          if (reread) await refreshFrom(db, id);
          else {
            const [pending, drafts] = await Promise.all([unsentAnswers(db, id), listDrafts(db, id)]);
            if (uid.current === id) set({ pendingAnswers: pending.length, drafts });
          }
          set({ syncing: false });
        }
      })();
      return running.current;
    },
    [storage, set, refreshFrom],
  );

  const sync = useCallback(() => run("all"), [run]);
  const catchUp = useCallback(() => run(Date.now() - pulledAt.current < PULL_AFTER_MS ? "push" : "all"), [run]);

  const pushSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (++unsent.current >= PUSH_EVERY) void run("push");
    else timer.current = setTimeout(() => void run("push"), PUSH_AFTER_MS);
  }, [run]);

  // Open the phone's storage and the sign-in. The first launch needs a connection; later ones do not.
  useEffect(() => {
    let alive = true;
    let stop = () => {};
    (async () => {
      set({ status: "loading" });
      const db = await openStorage();
      const saved = await db.read<string>("app:locale");
      if (isLocale(saved)) setLocaleState(saved);
      const look = await db.read<Theme>("app:theme");
      if (look && THEMES.includes(look)) {
        setThemeState(look);
        showTheme(look);
      }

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
          held.current = null;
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
        pulledAt.current = 0;
        await refreshFrom(db, me.id);
        set({ status: "ready", me, signInError: null, hasPassword: user.providerData.some((p) => p.providerId === "password") });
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

  // Sync when the student is signed in, when the app comes back to the screen and when the connection does; send what
  // waits when the app is put away.
  useEffect(() => {
    if (state.status !== "ready") return;
    void catchUp();
    const shown = AppState.addEventListener("change", (next) => {
      if (next === "active") void catchUp();
      else if (next === "background") void run("push");
    });
    const network = Network.addNetworkStateListener((e) => e.isInternetReachable && void catchUp());
    return () => {
      shown.remove();
      network.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state.status, state.me?.id, run, catchUp]);

  /** Runs a change to the profile, shows it, and lets a sync confirm it. */
  const changeProfile = useCallback(
    async (work: (deps: { storage: Storage; uid: string; api: Api; files: typeof files }) => Promise<unknown>) => {
      if (!storage || !uid.current || !api.current) return;
      await work({ storage, uid: uid.current, api: api.current, files });
      await refreshFrom(storage, uid.current);
      // A sync that was already running may carry the old profile: one more round puts it right.
      void sync();
    },
    [storage, refreshFrom, sync],
  );

  const app = useMemo<App>(() => {
    const t = getDictionary(locale);
    const s = strings[locale];
    return {
      ...state,
      locale,
      t,
      s,
      storage,
      user: state.snapshot?.user ?? state.me,
      theme,
      setTheme(next) {
        setThemeState(next);
        showTheme(next);
        void storage?.write("app:theme", next);
      },
      siteUrl: SITE,
      saveDetails: (change) => changeProfile((deps) => saveProfile(deps, change)),
      async changePhoto(from) {
        const picked = await pickAvatar(from);
        if (picked === "denied") return "denied";
        if (!picked) return "cancelled";
        await changeProfile((deps) => uploadAvatar(deps, picked));
        return "done";
      },
      removePhoto: () => changeProfile((deps) => saveProfile(deps, { avatar: null })),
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
        // Nothing is thrown away: what has not been sent waits on this phone for the same student.
        const question = state.pendingAnswers || state.drafts.length ? s.signOutPending : s.profile.signOutAsk;
        Alert.alert(t.common.logout, question, [{ text: t.common.cancel, style: "cancel" }, { text: t.common.logout, style: "destructive", onPress: leave }]);
      },
      retry: () => setAttempt((n) => n + 1),
      sync,
      refresh,
      async rate(cardId, rating, durationMs) {
        const id = uid.current;
        if (!storage || !id) return;
        const library = held.current;
        if (!library) return;
        const answer = await answerCard(storage, id, library, { cardId, rating, durationMs, key: randomUUID(), deviceNow: Date.now() });
        if (!answer) return refreshFrom(storage, id);
        answers.current += 1;
        // A sync may have brought a newer library while the answer was being kept.
        const latest = held.current;
        if (!latest || uid.current !== id) return;
        if (latest !== library) applyAnswer(latest, answer);
        held.current = { ...latest };
        setState((s) => ({ ...s, library: held.current, pendingAnswers: s.pendingAnswers + 1 }));
        pushSoon();
      },
      async join(code) {
        const joined = await api.current!.post<{ courseTitle: string }>("/join", { code });
        await sync();
        return joined.courseTitle;
      },
    };
  }, [state, locale, theme, storage, set, sync, refresh, refreshFrom, pushSoon, changeProfile]);

  return <Context.Provider value={app}>{children}</Context.Provider>;
}
