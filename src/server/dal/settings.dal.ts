import "server-only";
import { assertPermission } from "@/server/auth";
import { cached, invalidate } from "@/server/cache";
import { getStore } from "@/server/db";
import type { Locale } from "@/types";

export interface PlatformSettings {
  name: string;
  supportEmail: string;
  commission: number;
  defaultLocale: Locale;
  /** Prices, finance and revenue are hidden everywhere while this is off. Nothing is deleted. */
  paymentsEnabled: boolean;
}

const DEFAULTS: PlatformSettings = { name: "Anvil Academy", supportEmail: "support@anvil.test", commission: 30, defaultLocale: "en", paymentsEnabled: false };

// NOTE: stored, but only `paymentsEnabled` is applied elsewhere in the app so far.
export async function getPlatformSettings(): Promise<PlatformSettings> {
  await assertPermission("settings:platform");
  const { settings } = await getStore();
  const row = await settings.findOne({ id: "platform" });
  return row
    ? { name: row.name, supportEmail: row.supportEmail, commission: row.commission, defaultLocale: row.defaultLocale, paymentsEnabled: row.paymentsEnabled === true }
    : { ...DEFAULTS };
}

export async function updatePlatformSettings(input: PlatformSettings) {
  await assertPermission("settings:platform");
  const { settings } = await getStore();
  const changed = await settings.update({ id: "platform" }, { $set: { ...input } });
  if (!changed) await settings.insert({ id: "platform", ...input });
  await invalidate("settings:");
}

/**
 * Whether prices, finance and revenue are shown. Open to everyone (public pages and every role need it), so it
 * returns nothing but this one flag. Off unless an admin switched it on.
 */
export async function arePaymentsEnabled(): Promise<boolean> {
  return cached("settings:payments", 30, async () => {
    const { settings } = await getStore();
    const row = await settings.findOne({ id: "platform" }, { fields: ["paymentsEnabled"] });
    return row?.paymentsEnabled === true;
  });
}
