"use client";

import { X } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/i18n";
import type { Role } from "@/types";
import { changeRoleAction } from "./user-actions";

const ROLES: Role[] = ["student", "teacher", "mentor", "admin"];

export interface RoleModalUser {
  id: string;
  name: string;
  role: Role;
}

/**
 * Controlled <dialog> (the shared ModalButton owns its own trigger, which cannot live inside a
 * closing dropdown menu). The native element provides focus trapping and Escape handling.
 */
export function UserRoleModal({
  user,
  open,
  onClose,
  onSaved,
}: {
  user: RoleModalUser;
  open: boolean;
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby={`role-modal-${user.id}`}
      className="m-auto w-[min(92vw,30rem)] rounded-3xl bg-surface p-0 text-ink shadow-2xl ring-1 ring-line backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id={`role-modal-${user.id}`} className="text-lg font-semibold">
                {t.admin.users.roleModal.title}
              </h2>
              <p className="mt-1 text-sm text-muted">{fmt(t.admin.users.roleModal.body, { name: user.name })}</p>
            </div>
            <button type="button" onClick={onClose} aria-label={t.common.close} className="rounded-lg p-1.5 text-muted transition hover:bg-raised hover:text-ink">
              <X className="size-4" />
            </button>
          </div>
          <RoleForm user={user} onClose={onClose} onSaved={onSaved} />
        </div>
      )}
    </dialog>
  );
}

function RoleForm({ user, onClose, onSaved }: { user: RoleModalUser; onClose: () => void; onSaved?: (message: string) => void }) {
  const { t } = useI18n();
  const [state, action] = useActionState(changeRoleAction, null);

  useEffect(() => {
    if (state?.ok) {
      onSaved?.(t.admin.users.roleUpdated);
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to a new result
  }, [state]);

  const failed = state && !state.ok ? state : null;
  const message = failed
    ? failed.error === "self"
      ? t.admin.users.cannotSelf
      : (t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic)
    : null;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="userId" value={user.id} />
      {message && <Alert tone="bad">{message}</Alert>}
      <fieldset>
        <legend className="sr-only">{t.admin.users.filters.role}</legend>
        <div className="grid gap-2">
          {ROLES.map((r) => (
            <label
              key={r}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold ring-1 ring-inset ring-line transition",
                "has-[:checked]:bg-brand-dim has-[:checked]:text-brand-ink has-[:checked]:ring-2 has-[:checked]:ring-brand has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand",
              )}
            >
              <input type="radio" name="role" value={r} defaultChecked={user.role === r} className="size-4 accent-[var(--primary)]" />
              {t.common.roles[r]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>
          {t.common.cancel}
        </Button>
        <SubmitButton pendingLabel={t.common.saving}>{t.admin.users.roleModal.save}</SubmitButton>
      </div>
    </form>
  );
}

