"use client";

import { HardDrive, PlugZap, ShieldCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SectionTitle } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { RimCard } from "@/components/ui/RimCard";
import { fmt } from "@/lib/i18n";
import { formatBytes } from "@/lib/library";
import type { StorageCheck } from "@/server/dal/library.dal";
import { checkStorageAction, setupStorageCorsAction } from "./actions";
import { useLibraryError } from "./useLibraryError";

/** Admin: is the storage connected, how full is it, and does it work from this site. */
export function StorageCard({ configured, usedBytes, limitBytes }: { configured: boolean; usedBytes: number; limitBytes: number }) {
  const { t, locale } = useI18n();
  const s = t.library.storage;
  const errorText = useLibraryError();
  const [pending, start] = useTransition();
  const [check, setCheck] = useState<StorageCheck | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const size = (bytes: number) => formatBytes(bytes, t.library.units, locale);
  const used = fmt(s.used, { used: size(usedBytes), limit: size(limitBytes) });

  function run(work: () => Promise<void>) {
    start(async () => {
      setNotice(null);
      try {
        await work();
      } catch {
        setNotice({ tone: "bad", text: errorText("generic") });
      }
    });
  }

  const test = () =>
    run(async () => {
      setCheck(null);
      const res = await checkStorageAction();
      if (res.ok) setCheck(res.data!);
      else setNotice({ tone: "bad", text: errorText(res.error) });
    });

  const allow = () =>
    run(async () => {
      const res = await setupStorageCorsAction();
      setCheck(null);
      setNotice(res.ok ? { tone: "ok", text: s.corsSaved } : { tone: "bad", text: s.corsFailed });
    });

  return (
    <RimCard className="mb-6 space-y-4">
      <SectionTitle
        title={
          <span className="inline-flex items-center gap-2">
            <HardDrive className="size-4 text-brand" aria-hidden="true" />
            {s.title}
          </span>
        }
        action={<Badge tone={configured ? "ok" : "warn"} dot>{configured ? s.connected : s.notConnected}</Badge>}
      />
      <div>
        <p className="mb-1.5 text-sm text-ink-2">{used}</p>
        <ProgressBar value={limitBytes ? Math.round((usedBytes / limitBytes) * 100) : 0} label={used} />
      </div>
      {!configured ? (
        <Alert tone="info">{s.notConnectedHint}</Alert>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="soft" disabled={pending} onClick={test}>
            <PlugZap className="size-3.5" aria-hidden="true" />
            {pending ? s.checking : s.check}
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={allow}>
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            {s.allowUploads}
          </Button>
        </div>
      )}
      {check && (
        <div className="space-y-2">
          <Alert tone={check.ok ? "ok" : "bad"}>{check.ok ? s.checkOk : fmt(s.checkFail, { detail: check.detail ?? "" })}</Alert>
          {check.ok && <Alert tone={check.cors ? "ok" : "bad"}>{check.cors ? s.corsOk : s.corsMissing}</Alert>}
          {check.ok && !check.download && <Alert tone="info">{s.downloadWarn}</Alert>}
        </div>
      )}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
    </RimCard>
  );
}
