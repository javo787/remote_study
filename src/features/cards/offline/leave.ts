import { openStore } from "./idb-store";
import { forgetUid, readUid, rememberUid } from "./identity";

/**
 * Removes one student's copy of the cards from this device. What stays is what has to: the answers the server has not
 * received yet. They are ratings of cards and carry none of the text, and they are sent when that student is back.
 * Says whether the copy is gone; `false` means the browser would not let it go, and it is worth trying again later.
 */
export async function wipeCards(uid: string): Promise<boolean> {
  try {
    const store = await openStore();
    try {
      await store.clear(uid, false);
      return true;
    } finally {
      store.close();
    }
  } catch {
    return false;
  }
}

/**
 * Somebody leaves this device: they signed out, or the server says nobody is signed in. The cards they were given are for
 * studying inside this app, with or without a connection. They are not a file anyone can take along, and they do not stay
 * for whoever uses the device next.
 *
 * Whose copy it is stays written down until the copy is gone: a page that is left before the wiping is done (signing out
 * loads another page at once) must not leave a copy that nothing points at, so the next page finds the note and tries again.
 */
export async function leaveDevice(): Promise<void> {
  const uid = readUid();
  if (uid && (await wipeCards(uid))) forgetUid();
}

/**
 * Somebody is signed in on this device. If it last served somebody else, who left without signing out (the session ran
 * out), that person's copy of the cards goes first, and only then is the new person written down, for the same reason.
 */
export async function arriveOnDevice(uid: string): Promise<void> {
  const before = readUid();
  if (before && before !== uid && !(await wipeCards(before))) return;
  rememberUid(uid);
}
