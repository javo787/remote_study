"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { fmt, withLocale } from "@/lib/i18n";
import type { ActionResult } from "@/types";
import { copyDeckAction, deleteDeckAction, setDeckStatusAction } from "../actions";
import type { Area } from "../schema";
import { useErrorText } from "../useErrorText";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const errorText = useErrorText();
  const go = <T,>(work: () => Promise<ActionResult<T>>, done?: (data: T | undefined) => void) =>
    start(async () => {
      setError(null);
      const res = await work();
      // A redirecting action returns nothing.
      if (!res) return;
      if (res.ok) done?.(res.data);
      else setError(errorText(res.error));
    });
  return { pending, error, go };
}

/** Publishing hands the deck to the students of the course; moving it back to drafts hides it again. */
export function PublishButton({ area, deckId, status }: { area: Area; deckId: string; status: string }) {
  const { t, locale } = useI18n();
  const m = t.cards.manage;
  const { pending, error, go } = useAction();
  const [note, setNote] = useState<string | null>(null);
  const live = status === "published";
  return (
    <>
      <Button
        size="sm"
        variant={live ? "outline" : "solid"}
        disabled={pending}
        onClick={() => {
          setNote(null);
          go(
            () => setDeckStatusAction(locale, area, deckId, live ? "draft" : "published"),
            () => setNote(live ? m.unpublished : m.published),
          );
        }}
      >
        {live ? m.unpublish : m.publish}
      </Button>
      {note && !error && (
        <span role="status" className="text-xs font-medium text-[var(--st-ok-fg)]">
          {note}
        </span>
      )}
      {error && (
        <span role="alert" className="text-xs font-medium text-[var(--st-bad-fg)]">
          {error}
        </span>
      )}
    </>
  );
}

/** A draft copy of the deck for another course, or for the same one. */
export function CopyDeck({ area, deckId, courses, courseId }: { area: Area; deckId: string; courses: Array<{ id: string; title: string }>; courseId: string }) {
  const { t, locale } = useI18n();
  const s = t.cards.settings;
  const router = useRouter();
  const { pending, error, go } = useAction();
  const [target, setTarget] = useState(courseId);
  return (
    <RimCard className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-ink">{s.copy}</h2>
        <p className="mt-1 text-[13px] text-muted">{s.copyHint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-48 flex-1">
          <Select aria-label={s.copy} value={target} onChange={(ev) => setTarget(ev.target.value)}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </div>
        <Button variant="outline" disabled={pending} onClick={() => go(() => copyDeckAction(locale, area, deckId, target), (id) => id && router.push(withLocale(locale, `/${area}/cards/${id}`)))}>
          {s.copyButton}
        </Button>
      </div>
      {error && <Alert tone="bad">{error}</Alert>}
    </RimCard>
  );
}

/** Deleting takes the cards and every student's progress with it, so it asks twice. */
export function DeleteDeck({ area, deckId, title }: { area: Area; deckId: string; title: string }) {
  const { t, locale } = useI18n();
  const s = t.cards.settings;
  const { pending, error, go } = useAction();
  const [asking, setAsking] = useState(false);
  return (
    <RimCard className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-ink">{s.danger}</h2>
        <p className="mt-1 text-[13px] text-muted">{s.dangerHint}</p>
      </div>
      {asking ? (
        <div className="space-y-3">
          <Alert tone="bad">{fmt(s.deleteConfirm, { title })}</Alert>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" disabled={pending} onClick={() => go(() => deleteDeckAction(locale, area, deckId))}>
              {s.deleteButton}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setAsking(false)}>
              {t.common.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="danger" onClick={() => setAsking(true)}>
          {s.deleteButton}
        </Button>
      )}
      {error && <Alert tone="bad">{error}</Alert>}
    </RimCard>
  );
}
