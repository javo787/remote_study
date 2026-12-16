/**
 * Pure rules of the "install the app" offer: which kind of install the browser supports and when to ask.
 * No browser objects in here, so they are easy to test.
 */

/** native = the browser can show its own install dialog (Chrome, Edge, Samsung Internet);
 *  ios = Safari / Chrome on iPhone and iPad: only "Add to Home Screen" by hand;
 *  ios-inapp = a browser inside another app (Instagram, Facebook...), which cannot add to the home screen at all. */
export type InstallMode = "installed" | "native" | "ios" | "ios-inapp" | "none";

export interface Environment {
  standalone: boolean;
  hasPrompt: boolean;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}

export const isIos = (ua: string, platform: string, touchPoints: number) =>
  /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && touchPoints > 1); // iPadOS pretends to be a Mac

const IN_APP = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|Snapchat|Twitter/i;
export const isInAppBrowser = (ua: string) => IN_APP.test(ua);

export function resolveMode(env: Environment): InstallMode {
  if (env.standalone) return "installed";
  if (isIos(env.userAgent, env.platform, env.maxTouchPoints)) return isInAppBrowser(env.userAgent) ? "ios-inapp" : "ios";
  return env.hasPrompt ? "native" : "none";
}

/** What this browser remembers about the offer. */
export interface InstallMemory {
  /** how many times the person said "not now" */
  dismissed: number;
  lastDismissedAt: number;
  /** browser sessions that reached the cabinet */
  visits: number;
  /** the offer was shown at least once */
  offeredAt?: number;
  installed: boolean;
}

export const EMPTY_MEMORY: InstallMemory = { dismissed: 0, lastDismissedAt: 0, visits: 0, installed: false };

const DAY = 24 * 60 * 60 * 1000;
/** Days to stay quiet after the 1st and the 2nd "not now". After the 3rd the offer never comes by itself again. */
const QUIET_DAYS: Record<number, number> = { 1: 7, 2: 30 };

/**
 * Should the offer open on its own now?
 *  - right after registration: yes, once, unless the app is already installed;
 *  - otherwise only from the second visit on, never twice in a row, and with a growing pause after each "not now".
 * The settings page always has an install button, so nobody needs to be nagged.
 */
export function shouldAutoOffer(memory: InstallMemory, justRegistered: boolean, now: number): boolean {
  if (memory.installed) return false;
  if (justRegistered) return true;
  if (memory.dismissed === 0) return memory.offeredAt === undefined && memory.visits >= 2;
  const quiet = QUIET_DAYS[memory.dismissed];
  return quiet !== undefined && now - memory.lastDismissedAt >= quiet * DAY;
}

export function parseMemory(raw: string | null): InstallMemory {
  if (!raw) return { ...EMPTY_MEMORY };
  try {
    const v = JSON.parse(raw) as Partial<InstallMemory>;
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
    return {
      dismissed: num(v.dismissed),
      lastDismissedAt: num(v.lastDismissedAt),
      visits: num(v.visits),
      offeredAt: typeof v.offeredAt === "number" ? v.offeredAt : undefined,
      installed: v.installed === true,
    };
  } catch {
    return { ...EMPTY_MEMORY };
  }
}
