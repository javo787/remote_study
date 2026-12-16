import { beforeEach, describe, expect, it, vi } from "vitest";
import { can } from "@/lib/rbac";
import type { Role } from "@/types";

let current: { id: string; role: Role; name: string; email: string; hue: number };

vi.mock("@/server/auth", () => ({
  assertPermission: async (permission: string) => {
    const { ForbiddenError } = await import("@/server/errors");
    if (!can(current.role, permission as never)) throw new ForbiddenError();
    return current;
  },
  getCurrentUser: async () => current,
}));

import { invalidate } from "@/server/cache";
import { getStore } from "@/server/db";
import { openMemoryStore } from "@/server/db/memory";
import { arePaymentsEnabled, getPlatformSettings, updatePlatformSettings } from "./settings.dal";

const as = (role: Role) => {
  current = { id: role, role, name: role, email: `${role}@x.test`, hue: 0 };
};
const base = { name: "Anvil Academy", supportEmail: "s@x.test", commission: 30, defaultLocale: "ru" as const };

beforeEach(async () => {
  (globalThis as { __learnioStore?: unknown }).__learnioStore = Promise.resolve(openMemoryStore());
  await invalidate("settings:");
  as("admin");
});

describe("payments switch", () => {
  it("is off until an admin turns it on, even when the stored row predates the field", async () => {
    const { settings } = await getStore();
    await settings.insert({ id: "platform", ...base });
    expect(await arePaymentsEnabled()).toBe(false);
    expect((await getPlatformSettings()).paymentsEnabled).toBe(false);
  });

  it("is off when no settings row exists at all", async () => {
    expect(await arePaymentsEnabled()).toBe(false);
  });

  it("turns on and off again without touching prices or transactions", async () => {
    const { courses, transactions } = await getStore();
    const [coursesBefore, txBefore] = [await courses.count({}), await transactions.count({})];
    await updatePlatformSettings({ ...base, paymentsEnabled: true });
    expect(await arePaymentsEnabled()).toBe(true);
    await updatePlatformSettings({ ...base, paymentsEnabled: false });
    expect(await arePaymentsEnabled()).toBe(false);
    expect([await courses.count({}), await transactions.count({})]).toEqual([coursesBefore, txBefore]);
  });

  it("can be read by anyone, but only an admin can change it", async () => {
    as("student");
    expect(await arePaymentsEnabled()).toBe(false);
    await expect(updatePlatformSettings({ ...base, paymentsEnabled: true })).rejects.toThrow();
  });
});
