import type { MobileSnapshot, MobileUser, PhotoTicket, ProfileChange } from "@/lib/mobile";
import { Offline, type Api } from "./api";
import type { Files } from "./homework";
import { keys, type Storage } from "./storage";

/**
 * Changes to the student's own profile. Unlike cards and homework they need a connection: a name or a photo is not
 * something to apply days later. What the server accepted is kept on the phone, so it shows without one.
 */

export interface ProfileDeps {
  storage: Storage;
  uid: string;
  api: Api;
  files: Files;
}

export async function saveProfile({ storage, uid, api }: ProfileDeps, change: ProfileChange): Promise<MobileUser> {
  const { user } = await api.post<{ user?: MobileUser }>("/profile", change);
  if (!user?.id) throw new Offline();
  const snapshot = await storage.read<MobileSnapshot>(keys.snapshot(uid));
  if (snapshot) await storage.write(keys.snapshot(uid), { ...snapshot, user } satisfies MobileSnapshot);
  return user;
}

/** Sends the picture straight to the site's photo storage, then puts it on the profile. */
export async function uploadAvatar(deps: ProfileDeps, uri: string): Promise<MobileUser> {
  try {
    const ticket = await deps.api.post<PhotoTicket>("/profile/photo", {});
    await deps.files.upload(uri, ticket);
    return await saveProfile(deps, { avatar: ticket.delivery });
  } finally {
    deps.files.discard(uri);
  }
}
