"use client";

import { Package, Pencil, Search, Trash2, Upload } from "lucide-react";
import { useDeferredValue, useMemo, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { RimCard } from "@/components/ui/RimCard";
import { parseCards } from "@/lib/cards/import";
import { decodeTextFile } from "@/lib/exam/parser";
import { fmt } from "@/lib/i18n";
import { DECK_LIMITS } from "@/lib/srs/types";
import type { ImportOptions } from "@/server/dal/anki.dal";
import type { ActionResult } from "@/types";
import { addCardAction, deleteCardAction, importCardsAction, updateCardAction } from "../actions";
import type { Area } from "../schema";
import { findCards, indexCards } from "../search";
import { useErrorText } from "../useErrorText";
import { PackagePanel, usePackageImport } from "./ImportPackage";

export interface CardRow {
  id: string;
  front: string;
  back: string;
  extra?: string;
}

/** Runs one action at a time and keeps its error, so each part below reads as "do this, then that". */
function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const errorText = useErrorText();
  const run = <T,>(work: () => Promise<ActionResult<T>>, done: (data: T | undefined) => void) =>
    start(async () => {
      setError(null);
      const res = await work();
      if (res.ok) done(res.data);
      else setError(errorText(res.error));
    });
  return { pending, error, run };
}

const submitsOnCtrlEnter = (event: KeyboardEvent, submit: () => void) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    submit();
  }
};

function Status({ note, error }: { note: string | null; error: string | null }) {
  if (error) return <Alert tone="bad">{error}</Alert>;
  if (!note) return null;
  return (
    <p role="status" className="text-sm font-medium text-[var(--st-ok-fg)]">
      {note}
    </p>
  );
}

/** Below this many cards the whole list is seen at a glance; from here on a search box earns its place. */
const SEARCH_FROM = 8;
const SEARCH_MAX = 100;

export function CardsEditor({ area, deckId, cards, imports, initialQuery = "" }: { area: Area; deckId: string; cards: CardRow[]; imports: ImportOptions; initialQuery?: string }) {
  const { t } = useI18n();
  const e = t.cards.editor;
  const full = cards.length >= DECK_LIMITS.cardsPerDeck;
  return (
    <div className="space-y-6">
      <div className={imports.allowed ? "grid items-start gap-6 xl:grid-cols-2" : "max-w-2xl"}>
        <AddCard area={area} deckId={deckId} full={full} />
        {imports.allowed && <ImportCards area={area} deckId={deckId} full={full} packages={imports.packages} />}
      </div>
      {!imports.allowed && <p className="max-w-2xl text-[13px] text-muted">{e.importLocked}</p>}
      <CardList area={area} deckId={deckId} cards={cards} full={full} initialQuery={initialQuery} />
    </div>
  );
}

/** The cards of the deck, with a search box once there are enough of them to need one. Each keeps its number in the deck. */
function CardList({ area, deckId, cards, full, initialQuery }: { area: Area; deckId: string; cards: CardRow[]; full: boolean; initialQuery: string }) {
  const { t } = useI18n();
  const e = t.cards.editor;
  const index = useMemo(() => indexCards(cards), [cards]);
  const [query, setQuery] = useState(initialQuery);
  const asked = useDeferredValue(query);
  const hits = useMemo(() => findCards(index, asked), [index, asked]);
  const searching = asked.trim() !== "";

  return (
    <RimCard pad="none" id="card-list" className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold text-ink">{e.list}</h2>
        <Badge tone={full ? "warn" : "neutral"}>{fmt(e.limit, { n: cards.length, max: DECK_LIMITS.cardsPerDeck })}</Badge>
      </div>
      {(cards.length >= SEARCH_FROM || initialQuery !== "") && (
        <div className="border-t border-line/70 px-5 pt-3 pb-2 sm:px-6">
          <Input
            type="search"
            icon={<Search />}
            value={query}
            onChange={(ev) => setQuery(ev.target.value)}
            placeholder={e.searchPlaceholder}
            aria-label={e.search}
            maxLength={SEARCH_MAX}
            autoComplete="off"
            spellCheck={false}
          />
          <p role="status" className="mt-2 min-h-4 text-xs text-muted">
            {searching && hits.length > 0 ? fmt(e.searchFound, { n: hits.length, total: cards.length }) : ""}
          </p>
        </div>
      )}
      {cards.length === 0 ? (
        <p className="border-t border-line/70 px-5 py-10 text-center text-sm text-muted sm:px-6">{e.empty}</p>
      ) : hits.length === 0 ? (
        <div className="flex flex-col items-center gap-3 border-t border-line/70 px-5 py-10 text-center sm:px-6">
          <p className="text-sm text-muted">{e.searchNone}</p>
          <Button size="sm" variant="ghost" onClick={() => setQuery("")}>
            {e.searchClear}
          </Button>
        </div>
      ) : (
        <ol className="divide-y divide-line/70 border-t border-line/70">
          {hits.map(({ card, number }) => (
            <CardItem key={card.id} area={area} deckId={deckId} card={card} number={number} />
          ))}
        </ol>
      )}
    </RimCard>
  );
}

function AddCard({ area, deckId, full }: { area: Area; deckId: string; full: boolean }) {
  const { t, locale } = useI18n();
  const e = t.cards.editor;
  const { pending, error, run } = useRun();
  const [v, setV] = useState({ front: "", back: "", extra: "" });
  const [note, setNote] = useState<string | null>(null);
  const ready = v.front.trim() !== "" && v.back.trim() !== "" && !full;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready || pending) return;
    setNote(null);
    run(
      () => addCardAction(locale, area, deckId, v),
      (data) => {
        setNote(data && data.added === 0 ? e.duplicate : e.added);
        setV({ front: "", back: "", extra: "" });
        document.getElementById("card-front")?.focus();
      },
    );
  };
  const typing = (key: keyof typeof v) => ({
    value: v[key],
    onChange: (ev: { target: { value: string } }) => {
      setNote(null);
      setV((old) => ({ ...old, [key]: ev.target.value }));
    },
    onKeyDown: (ev: KeyboardEvent) => submitsOnCtrlEnter(ev, submit),
  });

  return (
    <RimCard as="form" onSubmit={submit} className="space-y-4">
      <h2 className="text-base font-semibold text-ink">{e.add}</h2>
      <Field label={e.front} htmlFor="card-front" required>
        <Textarea id="card-front" rows={2} className="min-h-20" maxLength={DECK_LIMITS.front} {...typing("front")} />
      </Field>
      <Field label={e.back} htmlFor="card-back" required>
        <Textarea id="card-back" rows={2} className="min-h-20" maxLength={DECK_LIMITS.back} {...typing("back")} />
      </Field>
      <Field label={e.extra} htmlFor="card-extra" hint={e.extraHint}>
        <Input id="card-extra" maxLength={DECK_LIMITS.extra} {...typing("extra")} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!ready || pending}>
          {e.addButton}
        </Button>
        <span className="text-xs text-muted">Ctrl + Enter</span>
      </div>
      <Status note={note} error={error} />
    </RimCard>
  );
}

const UPLOAD_BUTTON =
  "inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-ink ring-1 ring-inset ring-line hover:bg-raised focus-within:ring-2 focus-within:ring-brand has-[:disabled]:pointer-events-none has-[:disabled]:opacity-50";

function ImportCards({ area, deckId, full, packages }: { area: Area; deckId: string; full: boolean; packages: boolean }) {
  const { t, locale } = useI18n();
  const e = t.cards.editor;
  const { pending, error, run } = useRun();
  const [source, setSource] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const parsed = useMemo(() => parseCards(source), [source]);
  const read = useDeferredValue(parsed);
  const ready = parsed.cards.length > 0 && !full;
  const pack = usePackageImport(area, deckId, (outcome) => setNote(fmt(e.pkgImported, { ...outcome })));

  return (
    <RimCard className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-ink">{e.import}</h2>
        <p className="mt-1 text-[13px] text-muted">{e.importHint}</p>
      </div>

      {!pack.run && (
        <Textarea
          aria-label={e.import}
          className="min-h-40 font-mono text-[13px]"
          value={source}
          maxLength={DECK_LIMITS.source}
          placeholder={e.importPlaceholder}
          spellCheck={false}
          onChange={(ev) => {
            setNote(null);
            setSource(ev.target.value);
          }}
        />
      )}

      <div className="flex flex-wrap gap-2">
        <label className={UPLOAD_BUTTON}>
          <Upload className="size-4" aria-hidden="true" />
          {e.upload}
          <input
            type="file"
            accept=".txt,.tsv,.csv,.text,text/plain,text/csv,text/tab-separated-values"
            className="sr-only"
            onChange={async (ev) => {
              const input = ev.target;
              const file = input.files?.[0];
              if (file && file.size <= DECK_LIMITS.source * 4) {
                setNote(null);
                pack.cancel();
                setSource(decodeTextFile(await file.arrayBuffer()).slice(0, DECK_LIMITS.source));
              }
              input.value = "";
            }}
          />
        </label>
        {packages && (
          <label className={UPLOAD_BUTTON}>
            <Package className="size-4" aria-hidden="true" />
            {e.uploadPackage}
            <input
              type="file"
              accept=".apkg,.colpkg"
              className="sr-only"
              disabled={full}
              onChange={(ev) => {
                const input = ev.target;
                const file = input.files?.[0];
                input.value = "";
                if (!file) return;
                setNote(null);
                void pack.start(file);
              }}
            />
          </label>
        )}
      </div>
      <p className="-mt-2 text-xs text-muted">{packages ? e.packageHint : e.packageOff}</p>

      {pack.run && <PackagePanel run={pack.run} onPick={pack.choose} onAdd={pack.add} onCancel={pack.cancel} />}

      {!pack.run && source.trim() !== "" && (
        <div className="space-y-3 rounded-xl bg-raised p-4" aria-live="polite">
          <p className="text-sm font-semibold text-ink">
            {e.preview}: {fmt(e.found, { n: read.cards.length })}
            {read.skipped > 0 && <span className="ms-2 font-medium text-[var(--st-warn-fg)]">{fmt(e.skippedLines, { n: read.skipped })}</span>}
          </p>
          {read.cards.length > 0 && (
            <ul className="space-y-1.5 text-[13px]">
              {read.cards.slice(0, 4).map((c, i) => (
                <li key={i} className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{c.front}</span>
                  <span aria-hidden="true" className="text-muted">
                    →
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink-2">{c.back}</span>
                </li>
              ))}
              {read.cards.length > 4 && <li className="text-xs text-muted">…</li>}
            </ul>
          )}
          {read.media.images + read.media.sounds > 0 && <p className="text-[13px] text-muted">{fmt(e.pkgMedia, { images: read.media.images, sounds: read.media.sounds })}</p>}
          {read.issues.length > 0 && (
            <ul className="space-y-1 text-xs text-[var(--st-warn-fg)]">
              {read.issues.slice(0, 5).map((issue) => (
                <li key={issue.line}>
                  {fmt(e.line, { n: issue.line })}: {e.issues[issue.kind]} <span className="text-muted">“{issue.excerpt}”</span>
                </li>
              ))}
              {read.issues.length > 5 && <li>…</li>}
            </ul>
          )}
        </div>
      )}

      {!pack.run && (
        <Button
          disabled={!ready || pending}
          onClick={() => {
            setNote(null);
            run(
              () => importCardsAction(locale, area, deckId, source),
              (data) => {
                setSource("");
                setNote(fmt(e.imported, { added: data?.added ?? 0, duplicates: data?.duplicates ?? 0, skipped: data?.skipped ?? 0 }));
              },
            );
          }}
        >
          {e.importButton}
        </Button>
      )}
      <Status note={note} error={error} />
    </RimCard>
  );
}

function CardItem({ area, deckId, card, number }: { area: Area; deckId: string; card: CardRow; number: number }) {
  const { t, locale } = useI18n();
  const e = t.cards.editor;
  const { pending, error, run } = useRun();
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [v, setV] = useState({ front: card.front, back: card.back, extra: card.extra ?? "" });
  const ready = v.front.trim() !== "" && v.back.trim() !== "";

  if (mode === "edit") {
    const save = () => ready && !pending && run(() => updateCardAction(locale, area, deckId, card.id, v), () => setMode("view"));
    const typing = (key: keyof typeof v) => ({
      value: v[key],
      onChange: (ev: { target: { value: string } }) => setV((old) => ({ ...old, [key]: ev.target.value })),
      onKeyDown: (ev: KeyboardEvent) => submitsOnCtrlEnter(ev, save),
    });
    return (
      <li className="space-y-3 bg-raised/50 px-5 py-4 sm:px-6">
        <Field label={e.front} htmlFor={`front-${card.id}`}>
          <Textarea id={`front-${card.id}`} rows={2} className="min-h-16" maxLength={DECK_LIMITS.front} {...typing("front")} />
        </Field>
        <Field label={e.back} htmlFor={`back-${card.id}`}>
          <Textarea id={`back-${card.id}`} rows={2} className="min-h-16" maxLength={DECK_LIMITS.back} {...typing("back")} />
        </Field>
        <Field label={e.extra} htmlFor={`extra-${card.id}`}>
          <Input id={`extra-${card.id}`} maxLength={DECK_LIMITS.extra} {...typing("extra")} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!ready || pending} onClick={save}>
            {e.save}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setV({ front: card.front, back: card.back, extra: card.extra ?? "" });
              setMode("view");
            }}
          >
            {t.common.cancel}
          </Button>
        </div>
        {error && <Alert tone="bad">{error}</Alert>}
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
      <span className="w-7 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-muted">{number}</span>
      <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-2">
        <p className="min-w-0 whitespace-pre-line break-words text-sm font-medium text-ink">{card.front}</p>
        <div className="min-w-0 text-sm text-ink-2">
          <p className="whitespace-pre-line break-words">{card.back}</p>
          {card.extra && <p className="mt-0.5 whitespace-pre-line break-words text-xs text-muted">{card.extra}</p>}
        </div>
      </div>
      {mode === "remove" ? (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <span className="text-xs text-[var(--st-bad-fg)]">{e.removeConfirm}</span>
          <Button size="sm" variant="danger" disabled={pending} onClick={() => run(() => deleteCardAction(locale, area, deckId, card.id), () => setMode("view"))}>
            {e.remove}
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setMode("view")}>
            {t.common.cancel}
          </Button>
        </div>
      ) : (
        <div className="flex shrink-0 gap-1">
          <Button size="icon" variant="ghost" className="size-8" aria-label={`${e.edit}: ${card.front}`} onClick={() => setMode("edit")}>
            <Pencil className="size-4" aria-hidden="true" />
          </Button>
          <Button size="icon" variant="ghost" className="size-8" aria-label={`${e.remove}: ${card.front}`} onClick={() => setMode("remove")}>
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}
      {error && (
        <div className="w-full">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
    </li>
  );
}
