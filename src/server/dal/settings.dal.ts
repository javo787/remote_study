import "server-only";
import { assertPermission } from "@/server/auth";
import type { Locale } from "@/types";

export interface PlatformSettings {
  name: string;
  supportEmail: string;
  commission: number;
  defaultLocale: Locale;
}

// In-memory like the rest of the demo data store (see server/db). NOTE: not yet applied elsewhere.
const g = globalThis as unknown as { __learnioSettings?: PlatformSettings };
g.__learnioSettings ??= { name: "Learnio", supportEmail: "support@learnio.dev", commission: 30, defaultLocale: "en" };

export async function getPlatformSettings(): Promise<PlatformSettings> {
  await assertPermission("settings:platform");
  return { ...g.__learnioSettings! };
}

export async function updatePlatformSettings(input: PlatformSettings) {
  await assertPermission("settings:platform");
  g.__learnioSettings = { ...input };
}
