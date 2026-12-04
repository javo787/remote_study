"use client";

import { RotateCcw, ShieldOff } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { setCertificateStatusAction } from "./actions";

export function CertificateStatusButton({ id, status }: { id: string; status: "issued" | "revoked" }) {
  const { t, locale } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const revoke = status === "issued";
  return (
    <>
      <Button
        size="sm"
        variant={revoke ? "danger" : "soft"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await setCertificateStatusAction(id, revoke ? "revoked" : "issued", locale);
            setError(!res.ok);
          })
        }
      >
        {revoke ? <ShieldOff className="size-3.5" aria-hidden="true" /> : <RotateCcw className="size-3.5" aria-hidden="true" />}
        {revoke ? t.admin.certificates.revoke : t.admin.certificates.reinstate}
      </Button>
      {error && (
        <span role="alert" className="ms-2 text-xs text-[var(--st-bad-fg)]">
          {t.auth.errors.generic}
        </span>
      )}
    </>
  );
}
