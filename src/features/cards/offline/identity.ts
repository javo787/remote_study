/**
 * Which student's cards this device works with when it has no connection to ask. Written by the cabinet while the
 * student is signed in (see RoleHint) and read by the study screen to find their copy of the cards. It is a pointer, not
 * a credential: whoever it names, the server decides what an answer is worth, and refuses answers of someone else.
 */
export const UID_HINT_KEY = "anvil:uid";

export function rememberUid(uid: string): void {
  try {
    window.localStorage.setItem(UID_HINT_KEY, uid);
  } catch {
    /* storage blocked: studying then needs a connection to start */
  }
}

export function readUid(): string | null {
  try {
    return window.localStorage.getItem(UID_HINT_KEY);
  } catch {
    return null;
  }
}

export function forgetUid(): void {
  try {
    window.localStorage.removeItem(UID_HINT_KEY);
  } catch {
    /* nothing to forget */
  }
}
