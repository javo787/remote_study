"use client";

import { Download } from "lucide-react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { RimCard } from "@/components/ui/RimCard";
import { AppTile, IosSteps } from "./InstallParts";
import { useInstall } from "./useInstall";

/** Settings card: the install button (or the iPhone steps) for people who closed the offer or never saw it. Nothing when the browser cannot install. */
export function InstallCard() {
  const { t } = useI18n();
  const p = t.pwa;
  const { mode, ready, install } = useInstall();
  if (!ready || mode === "none") return null;

  return (
    <RimCard pad="lg" className="max-w-3xl">
      <div className="max-w-xl space-y-4">
        <div className="flex items-start gap-3">
          <AppTile />
          <div className="min-w-0 flex-1 pt-1">
            <h2 className="text-lg font-semibold text-ink">{p.card.title}</h2>
            <p className="mt-1 text-sm text-muted">{mode === "ios" ? p.ios.why : p.card.subtitle}</p>
          </div>
        </div>
        {mode === "installed" && <Alert tone="ok">{p.installed}</Alert>}
        {mode === "ios-inapp" && <Alert tone="info">{p.inApp}</Alert>}
        {mode === "ios" && <IosSteps />}
        {mode === "native" && (
          <Button onClick={() => void install()}>
            <Download className="size-5" aria-hidden="true" />
            {p.install}
          </Button>
        )}
      </div>
    </RimCard>
  );
}
