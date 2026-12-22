"use client";

import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Field, Select } from "@/components/ui/Form";
import { ProgressBar } from "@/components/ui/Progress";
import { fmt } from "@/lib/i18n";
import type { ImportPreview, PackageOutcome } from "@/server/dal/anki.dal";
import { importApkgAction, prepareApkgUploadAction, previewApkgAction } from "../actions";
import type { Area } from "../schema";
import { useErrorText } from "../useErrorText";
import { discardStaged, sendFile } from "./sendFile";

/**
 * An Anki package, from the teacher's disk to the deck: it is sent to the bucket (the server only hands out the address),
 * the server reads it there and says what is inside, the teacher picks a deck of it, and the server adds the cards.
 */
export interface Run {
  name: string;
  phase: "uploading" | "reading" | "ready" | "adding" | "failed";
  percent: number;
  /** The deck of the file that was picked; `null` is all of it. */
  pick: string | null;
  preview: ImportPreview | null;
  /** The preview is being read again for another deck. */
  busy: boolean;
  error: string | null;
}

export function usePackageImport(area: Area, deckId: string, onDone: (outcome: PackageOutcome) => void) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const [run, setRun] = useState<Run | null>(null);
  /** Counts the files taken on: an answer that comes for an older one is dropped. */
  const current = useRef(0);
  /** The file waiting in the bucket. */
  const staged = useRef<string | null>(null);
  const request = useRef<XMLHttpRequest | null>(null);

  const patch = (token: number, change: Partial<Run>) => {
    if (current.current === token) setRun((old) => old && { ...old, ...change });
  };
  const failed = (read: { ok: boolean; error?: string }) => errorText(read.ok ? "generic" : (read.error ?? "generic"));

  /** Stops what is going on and throws away the file in the bucket. */
  const forget = useCallback(() => {
    current.current++;
    request.current?.abort();
    request.current = null;
    const key = staged.current;
    staged.current = null;
    if (key) discardStaged(deckId, key);
  }, [deckId]);
  // Leaving by a link inside the app unmounts this; closing the tab or following an outside link does not, so the page
  // going away is listened for too. A page kept for the "back" button may come back as it was and keeps its file.
  useEffect(() => forget, [forget]);
  useEffect(() => {
    const gone = (event: PageTransitionEvent) => {
      if (!event.persisted) forget();
    };
    window.addEventListener("pagehide", gone);
    return () => window.removeEventListener("pagehide", gone);
  }, [forget]);

  /** A step whose server call fails outright (no connection, a server error): the panel says so instead of waiting for ever. */
  const attempt = async (token: number, work: () => Promise<void>, onFail: (message: string) => void) => {
    try {
      await work();
    } catch {
      if (current.current === token) onFail(errorText("generic"));
    }
  };

  const start = async (file: File) => {
    forget();
    const token = current.current;
    setRun({ name: file.name, phase: "uploading", percent: 0, pick: null, preview: null, busy: false, error: null });
    const fail = (message: string) => patch(token, { phase: "failed", error: message });

    await attempt(
      token,
      async () => {
        const ticket = await prepareApkgUploadAction(deckId, { name: file.name, size: file.size });
        if (current.current !== token) return;
        if (!ticket.ok || !ticket.data) return fail(failed(ticket));
        const { key, url, headers } = ticket.data;
        try {
          await sendFile(url, headers, file, (percent) => patch(token, { percent }), request);
        } catch {
          if (current.current === token) fail(t.cards.editor.uploadFailed);
          return;
        }
        if (current.current !== token) return;
        // From here on the file is in the bucket, and whatever happens to it, it is removed when the panel is closed.
        staged.current = key;
        patch(token, { phase: "reading", percent: 100 });
        const read = await previewApkgAction(deckId, key, null);
        if (current.current !== token) return;
        if (!read.ok || !read.data) return fail(failed(read));
        patch(token, { phase: "ready", preview: read.data });
      },
      fail,
    );
  };

  const choose = async (pick: string | null) => {
    const token = current.current;
    const key = staged.current;
    if (!key) return;
    patch(token, { pick, busy: true, error: null });
    await attempt(
      token,
      async () => {
        const read = await previewApkgAction(deckId, key, pick);
        if (current.current !== token) return;
        if (!read.ok || !read.data) return patch(token, { busy: false, error: failed(read) });
        patch(token, { busy: false, preview: read.data });
      },
      (message) => patch(token, { busy: false, error: message }),
    );
  };

  const add = async () => {
    const token = current.current;
    const key = staged.current;
    if (!key || !run) return;
    patch(token, { phase: "adding", error: null });
    await attempt(
      token,
      async () => {
        const res = await importApkgAction(locale, area, deckId, key, run.pick);
        if (current.current !== token) return;
        // Cards that did not fit leave the file in the bucket: another deck of it may.
        if (!res.ok || !res.data) return patch(token, { phase: "ready", error: failed(res) });
        staged.current = null;
        current.current++;
        setRun(null);
        onDone(res.data);
      },
      (message) => patch(token, { phase: "ready", error: message }),
    );
  };

  const cancel = () => {
    forget();
    setRun(null);
  };

  return { run, start, choose, add, cancel };
}

const REASONS = ["empty", "tooLong", "duplicate", "unsupported"] as const;

export function PackagePanel({ run, onPick, onAdd, onCancel }: { run: Run; onPick: (deck: string | null) => void; onAdd: () => void; onCancel: () => void }) {
  const { t } = useI18n();
  const e = t.cards.editor;
  const { preview } = run;
  const working = run.phase === "uploading" || run.phase === "reading";

  const left = preview ? REASONS.map((reason) => [reason, preview.left[reason]] as const).filter(([, n]) => n > 0) : [];
  const leftTotal = left.reduce((sum, [, n]) => sum + n, 0);
  const blocked = !preview ? null : preview.tooMany ? e.pkgTooMany : preview.add > preview.room ? fmt(e.pkgNoRoom, { room: preview.room, add: preview.add }) : preview.add === 0 ? e.pkgNothing : null;
  const canAdd = !!preview && blocked === null && !run.busy && run.phase === "ready";

  return (
    <div className="space-y-3 rounded-xl bg-raised p-4" aria-live="polite" aria-busy={working || run.busy || run.phase === "adding"}>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-semibold text-ink">{run.name}</p>
        {run.phase !== "adding" && (
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {run.phase === "failed" ? t.common.close : t.common.cancel}
          </Button>
        )}
      </div>

      {run.phase === "uploading" && (
        <div className="space-y-1.5">
          <ProgressBar value={run.percent} label={fmt(e.pkgUploading, { percent: run.percent })} />
          <p className="text-xs text-muted">{fmt(e.pkgUploading, { percent: run.percent })}</p>
        </div>
      )}
      {run.phase === "reading" && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {e.pkgReading}
        </p>
      )}

      {run.phase === "failed" && run.error && <Alert tone="bad">{run.error}</Alert>}

      {preview && (
        <div className={run.busy ? "space-y-3 opacity-60" : "space-y-3"}>
          {preview.decks.length > 1 && (
            <Field label={e.pkgDeck} htmlFor="package-deck">
              <Select id="package-deck" value={run.pick ?? ""} disabled={run.busy || run.phase === "adding"} onChange={(ev) => onPick(ev.target.value || null)}>
                <option value="">{fmt(e.pkgAll, { n: preview.decks.filter((d) => !d.name.includes("::")).reduce((sum, d) => sum + d.cards, 0) })}</option>
                {preview.decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name.split("::").join(" › ")} ({d.cards})
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">
              {fmt(e.pkgFound, { n: preview.found })}
              <span className="ms-3 text-[var(--st-ok-fg)]">{fmt(e.pkgAdd, { n: preview.add })}</span>
            </p>
            {preview.duplicates > 0 && <p className="text-[13px] text-muted">{fmt(e.pkgHave, { n: preview.duplicates })}</p>}
            {leftTotal > 0 && (
              <p className="text-[13px] font-medium text-[var(--st-warn-fg)]">
                {fmt(e.pkgLeft, { n: leftTotal })} <span className="font-normal text-muted">({left.map(([reason, n]) => fmt(e.pkgLeftWhy[reason], { n })).join(" · ")})</span>
              </p>
            )}
            {preview.media.images + preview.media.sounds > 0 && <p className="text-[13px] text-muted">{fmt(e.pkgMedia, { images: preview.media.images, sounds: preview.media.sounds })}</p>}
          </div>

          {preview.sample.length > 0 && (
            <ul className="space-y-1.5 text-[13px]">
              {preview.sample.slice(0, 4).map((c, i) => (
                <li key={i} className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{c.front}</span>
                  <span aria-hidden="true" className="text-muted">
                    →
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink-2">{c.back}</span>
                </li>
              ))}
              {preview.ready > 4 && <li className="text-xs text-muted">…</li>}
            </ul>
          )}

          {blocked && <p className="text-sm font-medium text-[var(--st-warn-fg)]">{blocked}</p>}
          {run.error && run.phase !== "failed" && <Alert tone="bad">{run.error}</Alert>}

          <Button onClick={onAdd} disabled={!canAdd}>
            {run.phase === "adding" && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            {e.importButton}
          </Button>
        </div>
      )}
    </div>
  );
}
