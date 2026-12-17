"use client";

import { FileUp, LoaderCircle, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/Progress";
import { fmt, withLocale } from "@/lib/i18n";
import { ACCEPT, BIG_FILE_BYTES, extensionOf, fileType, formatBytes, kindFor, MATERIAL_LIMITS } from "@/lib/library";
import type { LibraryCourse, UploadTicket } from "@/server/dal/library.dal";
import { cancelUploadAction, completeUploadAction, createUploadAction } from "./actions";
import { MaterialFields, type FieldValues } from "./MaterialFields";
import { useLibraryError } from "./useLibraryError";

const titleFrom = (fileName: string) =>
  fileName.replace(/\.[^.]+$/, "").replace(/[_\s]+/g, " ").trim().slice(0, MATERIAL_LIMITS.title);

/** Sends the file straight to storage. `XMLHttpRequest` because `fetch` cannot report upload progress. */
function send(ticket: UploadTicket, file: File, onProgress: (percent: number) => void, ref: MutableRefObject<XMLHttpRequest | null>): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    ref.current = xhr;
    xhr.open("PUT", ticket.url);
    for (const [name, value] of Object.entries(ticket.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.floor((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`status ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("aborted"));
    xhr.send(file);
  });
}

export function UploadForm({
  courses,
  initialCourseId,
  maxFileBytes,
  totalBytes,
}: {
  courses: LibraryCourse[];
  initialCourseId?: string;
  maxFileBytes: number;
  totalBytes: number;
}) {
  const { t, locale } = useI18n();
  const l = t.library;
  const f = l.form;
  const router = useRouter();
  const errorText = useLibraryError();
  const [file, setFile] = useState<File | null>(null);
  const [values, setValues] = useState<FieldValues>({
    title: "",
    author: "",
    description: "",
    kind: "book",
    courseIds: initialCourseId ? [initialCourseId] : courses.length === 1 ? [courses[0]!.id] : [],
    published: true,
  });
  const [step, setStep] = useState<{ phase: "sending" | "checking"; percent: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const request = useRef<XMLHttpRequest | null>(null);
  const onPage = useRef(true);
  const size = (bytes: number) => formatBytes(bytes, l.units, locale);

  // Leaving the page inside the app stops the upload; closing the tab asks first.
  const abort = useCallback(() => request.current?.abort(), []);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
      abort();
    };
  }, [abort]);
  useEffect(() => {
    if (!step) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [step]);

  const message = (code: string) =>
    errorText(code, { max: size(maxFileBytes), limit: size(totalBytes), ext: file ? extensionOf(file.name).toUpperCase() : "" });

  function pick(input: HTMLInputElement) {
    const next = input.files?.[0] ?? null;
    setError(null);
    setFile(null);
    if (!next) return;
    const ext = extensionOf(next.name);
    const refused = !fileType(ext) ? "badType" : next.size > maxFileBytes || next.size === 0 ? "tooBig" : null;
    if (refused) {
      input.value = "";
      setError(message(refused));
      return;
    }
    setFile(next);
    setValues((v) => ({ ...v, title: v.title || titleFrom(next.name), kind: kindFor(ext) }));
  }

  async function upload(chosen: File) {
    const created = await createUploadAction({ ...values, fileName: chosen.name, size: chosen.size });
    if (!created.ok) {
      setFieldErrors(created.fieldErrors ?? {});
      return message(created.error);
    }
    const ticket = created.data!;
    try {
      await send(ticket, chosen, (percent) => setStep({ phase: "sending", percent }), request);
    } catch {
      await cancelUploadAction(ticket.id);
      return message("uploadFailed");
    }
    if (!onPage.current) return message("uploadFailed");
    setStep({ phase: "checking", percent: 100 });
    // The file has arrived: a lost answer must not throw the upload away, so ask a few times.
    for (let attempt = 1; ; attempt++) {
      try {
        const done = await completeUploadAction(locale, ticket.id);
        return done.ok ? null : message(done.error);
      } catch (cause) {
        if (attempt >= 3) throw cause;
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError(message("noFile"));
    setError(null);
    setFieldErrors({});
    setStep({ phase: "sending", percent: 0 });
    let failed: string | null;
    try {
      failed = await upload(file);
    } catch {
      failed = message("uploadFailed");
    }
    if (!onPage.current) return;
    if (failed) {
      setStep(null);
      setError(failed);
      return;
    }
    router.push(`${withLocale(locale, "/teacher/library")}?uploaded=1`);
  }

  const ext = file ? extensionOf(file.name) : "";

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="material-file" className="block text-sm font-medium text-ink">
          {f.file}
          <span className="ms-0.5 text-[var(--bad)]" aria-hidden="true">*</span>
        </label>
        <label
          htmlFor="material-file"
          className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line bg-field px-4 py-6 text-center transition hover:border-brand focus-within:border-brand"
        >
          <FileUp className="size-7 text-brand" aria-hidden="true" />
          <span className="max-w-full break-all text-sm font-semibold text-ink">{file ? `${file.name} · ${size(file.size)}` : f.file}</span>
          <span className="text-xs text-muted">{fmt(f.fileHint, { max: size(maxFileBytes) })}</span>
          <input id="material-file" type="file" accept={ACCEPT} disabled={!!step} onChange={(e) => pick(e.target)} className="sr-only" />
        </label>
      </div>

      {file && file.size > BIG_FILE_BYTES && <Alert tone="info">{fmt(f.bigFile, { size: size(file.size) })}</Alert>}
      {(ext === "pptx" || ext === "ppt") && <Alert tone="info">{f.pdfTip}</Alert>}

      <MaterialFields values={values} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} courses={courses} errors={fieldErrors} idPrefix="upload" disabled={!!step} />

      {error && <Alert tone="bad">{error}</Alert>}

      {step ? (
        <div className="space-y-2" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-sm font-medium text-ink">
            <span className="inline-flex items-center gap-2">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {step.phase === "sending" ? fmt(f.uploading, { percent: step.percent }) : f.checking}
            </span>
            {step.phase === "sending" && (
              <Button size="sm" variant="ghost" onClick={() => request.current?.abort()}>
                <X className="size-3.5" aria-hidden="true" />
                {f.cancelUpload}
              </Button>
            )}
          </div>
          <ProgressBar value={step.percent} label={f.upload} />
        </div>
      ) : (
        <Button type="submit" className="w-full sm:w-auto">
          <Upload className="size-4" aria-hidden="true" />
          {f.upload}
        </Button>
      )}
    </form>
  );
}
