"use client";

import { X } from "lucide-react";
import { useActionState, useState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { UploadButton } from "@/features/media/UploadButton";
import { fmt } from "@/lib/i18n";
import { MAX_WORK_PHOTOS, workThumb } from "@/lib/media";
import { submitWorkAction } from "./actions";

/** The student's hand-in form: a written answer and/or a link. Handing in again replaces the earlier version until it is graded. */
export function SubmitWorkForm({ assignmentId, answer, link, images: saved = [], again }: { assignmentId: string; answer?: string; link?: string; images?: string[]; again: boolean }) {
  const { t, locale } = useI18n();
  const h = t.homework;
  const [state, action] = useActionState(submitWorkAction.bind(null, assignmentId, locale), null);
  // The photos live on the phone until "Hand in" is pressed: a failed save keeps them, a retry sends the same ones.
  const [images, setImages] = useState<string[]>(saved);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values ?? { answer: answer ?? "", link: link ?? "" };
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    return code ? (t.auth.errors[code as keyof typeof t.auth.errors] ?? code) : undefined;
  };
  return (
    <form action={action} className="space-y-4" noValidate>
      {state?.ok && <Alert tone="ok">{h.handedIn}</Alert>}
      {failed && failed.error !== "invalid" && <Alert tone="bad">{h.errors[failed.error as keyof typeof h.errors] ?? t.auth.errors.generic}</Alert>}
      <Field label={h.answer} htmlFor="hw-answer" hint={h.answerHint} error={fe("answer")}>
        <Textarea id="hw-answer" name="answer" rows={7} maxLength={5000} defaultValue={v.answer} invalid={!!fe("answer")} />
      </Field>
      <div>
        <p className="text-sm font-semibold text-ink">{h.photos}</p>
        <p className="mt-0.5 text-xs text-muted">{fmt(h.photosHint, { n: MAX_WORK_PHOTOS })}</p>
        {images.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {images.map((src, i) => (
              <li key={src} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary already resizes and picks the format */}
                <img src={workThumb(src)} alt={fmt(h.photoN, { n: i + 1 })} className="size-24 rounded-xl object-cover ring-1 ring-line" />
                <button
                  type="button"
                  aria-label={`${h.removePhoto}: ${fmt(h.photoN, { n: i + 1 })}`}
                  onClick={() => setImages((list) => list.filter((u) => u !== src))}
                  className="absolute -end-2 -top-2 inline-flex size-8 items-center justify-center rounded-full border border-line bg-surface text-ink shadow transition hover:bg-raised"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
                <input type="hidden" name="images" value={src} />
              </li>
            ))}
          </ul>
        )}
        {images.length < MAX_WORK_PHOTOS && (
          <div className="mt-3">
            <UploadButton kind="work" onDone={(url) => setImages((list) => (list.includes(url) || list.length >= MAX_WORK_PHOTOS ? list : [...list, url]))} />
          </div>
        )}
      </div>
      <Field label={h.link} htmlFor="hw-link" hint={h.linkHint} error={fe("link")}>
        <Input id="hw-link" name="link" type="url" inputMode="url" maxLength={500} placeholder="https://" defaultValue={v.link} invalid={!!fe("link")} />
      </Field>
      <SubmitButton pendingLabel={t.common.saving}>{again ? h.turnInAgain : h.turnIn}</SubmitButton>
    </form>
  );
}
