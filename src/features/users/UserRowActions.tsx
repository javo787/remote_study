"use client";

import { Ban, EllipsisVertical, RotateCcw, ShieldCheck, UserRound } from "lucide-react";
import Link from "@/components/ui/Link";
import { useEffect, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { Dropdown, dropdownItemClass } from "@/components/ui/Dropdown";
import { cn } from "@/lib/cn";
import { withLocale } from "@/lib/i18n";
import type { Role } from "@/types";
import { setStatusAction } from "./user-actions";
import { UserRoleModal } from "./UserRoleModal";

export interface ManagedUser {
  id: string;
  name: string;
  role: Role;
  status: "active" | "suspended";
}

/** Status toggle + feedback shared by the table row menu and the profile page controls. */
function useAccountActions(user: ManagedUser) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(id);
  }, [notice]);

  const toggleStatus = () => {
    const next = user.status === "active" ? "suspended" : "active";
    startTransition(async () => {
      const result = await setStatusAction(user.id, next);
      if (result.ok) setNotice({ tone: "ok", text: t.admin.users.statusUpdated });
      else setNotice({ tone: "bad", text: result.error === "self" ? t.admin.users.cannotSelf : (t.auth.errors[result.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic) });
    });
  };

  return { pending, notice, setNotice, toggleStatus };
}

function Notice({ notice }: { notice: { tone: "ok" | "bad"; text: string } | null }) {
  return (
    <span role={notice?.tone === "bad" ? "alert" : "status"} className={cn("text-xs font-medium", notice ? (notice.tone === "bad" ? "text-[var(--st-bad-fg)]" : "text-[var(--st-ok-fg)]") : "sr-only")}>
      {notice?.text}
    </span>
  );
}

const disabledItem = "disabled:pointer-events-none disabled:opacity-50";

/** Row menu: view profile, change role, suspend / reinstate. */
export function UserRowActions({ user, isSelf }: { user: ManagedUser; isSelf: boolean }) {
  const { t, locale } = useI18n();
  const [roleOpen, setRoleOpen] = useState(false);
  const { pending, notice, setNotice, toggleStatus } = useAccountActions(user);
  const suspended = user.status === "suspended";

  return (
    <div className="flex items-center justify-end gap-2">
      <Notice notice={notice} />
      <Dropdown
        label={`${t.common.actions}: ${user.name}`}
        trigger={<EllipsisVertical className="size-4" aria-hidden="true" />}
        triggerClassName="inline-flex size-9 items-center justify-center rounded-xl text-muted transition hover:bg-raised hover:text-ink aria-expanded:bg-raised"
      >
        <Link href={withLocale(locale, `/admin/users/${user.id}`)} role="menuitem" className={dropdownItemClass}>
          <UserRound aria-hidden="true" />
          {t.admin.users.viewProfile}
        </Link>
        <button type="button" role="menuitem" disabled={isSelf} title={isSelf ? t.admin.users.cannotSelf : undefined} onClick={() => setRoleOpen(true)} className={cn(dropdownItemClass, disabledItem)}>
          <ShieldCheck aria-hidden="true" />
          {t.admin.users.changeRole}
        </button>
        <button type="button" role="menuitem" disabled={isSelf || pending} title={isSelf ? t.admin.users.cannotSelf : undefined} onClick={toggleStatus} className={cn(dropdownItemClass, disabledItem, !suspended && !isSelf && "text-[var(--st-bad-fg)] hover:text-[var(--st-bad-fg)]")}>
          {suspended ? <RotateCcw aria-hidden="true" /> : <Ban aria-hidden="true" />}
          {suspended ? t.admin.users.reinstate : t.admin.users.suspend}
        </button>
      </Dropdown>
      <UserRoleModal user={user} open={roleOpen} onClose={() => setRoleOpen(false)} onSaved={(text) => setNotice({ tone: "ok", text })} />
    </div>
  );
}

/** Same controls as buttons, for the profile page. */
export function UserAccountControls({ user, isSelf }: { user: ManagedUser; isSelf: boolean }) {
  const { t } = useI18n();
  const [roleOpen, setRoleOpen] = useState(false);
  const { pending, notice, setNotice, toggleStatus } = useAccountActions(user);
  const suspended = user.status === "suspended";

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button variant="soft" disabled={isSelf} onClick={() => setRoleOpen(true)}>
          <ShieldCheck className="size-4" aria-hidden="true" />
          {t.admin.users.changeRole}
        </Button>
        <Button variant={suspended ? "outline" : "danger"} disabled={isSelf || pending} onClick={toggleStatus}>
          {suspended ? <RotateCcw className="size-4" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
          {suspended ? t.admin.users.reinstate : t.admin.users.suspend}
        </Button>
      </div>
      {isSelf && <p className="mt-2 text-xs text-muted">{t.admin.users.cannotSelf}</p>}
      <div className="mt-2 min-h-4">
        <Notice notice={notice} />
      </div>
      <UserRoleModal user={user} open={roleOpen} onClose={() => setRoleOpen(false)} onSaved={(text) => setNotice({ tone: "ok", text })} />
    </div>
  );
}
