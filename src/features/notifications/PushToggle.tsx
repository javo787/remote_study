"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import type { FirebaseWebConfig } from "@/lib/firebase-config";
import { disablePush, enablePush, pushStatus, type PushStatus } from "./push";

/** Settings card to turn Web Push on or off for this browser. Renders nothing until it knows the browser's state. */
export function PushToggle({ config, userId }: { config: FirebaseWebConfig; userId: string }) {
  const { t, locale } = useI18n();
  const p = t.notifications.push;
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  // Browser state is only known on the client.
  useEffect(() => setStatus(pushStatus(config, userId)), [config, userId]);
  if (status === null || status === "unavailable") return null;

  const toggle = () => {
    setFailed(false);
    startTransition(async () => {
      try {
        if (status === "on") {
          await disablePush(config);
          setStatus(pushStatus(config, userId));
        } else {
          const next = await enablePush(config, locale, userId);
          if (next === "failed") setFailed(true);
          else setStatus(next);
        }
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
          <BellRing className="size-5 text-brand" aria-hidden="true" />
          {p.title}
        </h2>
        <p className="mt-1 text-sm text-muted">{p.subtitle}</p>
      </div>
      {failed && <Alert tone="bad">{p.failed}</Alert>}
      {status === "unsupported" && <Alert tone="info">{p.unsupported}</Alert>}
      {status === "denied" && <Alert tone="info">{p.denied}</Alert>}
      {status === "on" && <Alert tone="ok">{p.enabled}</Alert>}
      {(status === "on" || status === "off") && (
        <Button variant={status === "on" ? "outline" : "solid"} onClick={toggle} disabled={pending} aria-busy={pending}>
          {status === "on" ? p.disable : p.enable}
        </Button>
      )}
    </div>
  );
}
