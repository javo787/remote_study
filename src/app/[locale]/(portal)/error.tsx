"use client";

import { TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { RimCard } from "@/components/ui/RimCard";

export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  return (
    <RimCard pad="none" className="mx-auto mt-10 max-w-xl">
      <EmptyState
        icon={<TriangleAlert />}
        title={t.common.somethingWrong}
        action={<Button onClick={reset}>{t.common.tryAgain}</Button>}
      >
        {t.common.somethingWrongBody}
        {error.digest && <span className="mt-2 block text-xs opacity-70">#{error.digest}</span>}
      </EmptyState>
    </RimCard>
  );
}
