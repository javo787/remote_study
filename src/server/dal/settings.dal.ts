import "server-only";
import { assertPermission } from "@/server/auth";
import { getStore } from "@/server/db";
import type { Locale } from "@/types";

export interface PlatformSettings {
  name: string;
  supportEmail: string;
  commission: number;
  defaultLocale: Locale;
}

const DEFAULTS: PlatformSettings = { name: "Anvil Academy", supportEmail: "support@anvil.test", commission: 30, defaultLocale: "en" };

// NOTE: stored, but not yet applied elsewhere in the app.
export async function getPlatformSettings(): Promise<PlatformSettings> {
  await assertPermission("settings:platform");
  const { settings } = await getStore();
  const row = await settings.findOne({ id: "platform" });
  return row ? { name: row.name, supportEmail: row.supportEmail, commission: row.commission, defaultLocale: row.defaultLocale } : { ...DEFAULTS };
}

export async function updatePlatformSettings(input: PlatformSettings) {
  await assertPermission("settings:platform");
  const { settings } = await getStore();
  const changed = await settings.update({ id: "platform" }, { $set: { ...input } });
  if (!changed) await settings.insert({ id: "platform", ...input });
}
