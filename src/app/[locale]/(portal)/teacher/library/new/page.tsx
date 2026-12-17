import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { Alert } from "@/components/ui/Alert";
import Link from "@/components/ui/Link";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { textParam, type SearchParams } from "@/features/library/params";
import { UploadForm } from "@/features/library/UploadForm";
import { getDictionary, withLocale } from "@/lib/i18n";
import { libraryLimits, listUploadCourses, uploadsReady } from "@/server/dal/library.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).library.form.newTitle };
}

export default async function NewMaterialPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SearchParams> }) {
  const locale = await resolveLocale(params);
  const wanted = textParam((await searchParams).course);
  const l = getDictionary(locale).library;
  const [courses, ready] = await Promise.all([listUploadCourses(), uploadsReady()]);
  const { maxFileBytes, totalBytes } = libraryLimits();

  return (
    <div className="mx-auto max-w-2xl">
      <Link href={withLocale(locale, "/teacher/library")} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition hover:text-ink">
        <ArrowLeft className="size-4 flip-rtl" aria-hidden="true" />
        {l.form.back}
      </Link>
      <PageHeader title={l.form.newTitle} />
      {!ready ? (
        <Alert tone="info">{l.noStorage} {l.noStorageHelp}</Alert>
      ) : courses.length === 0 ? (
        <Alert tone="info">{l.noCourses}</Alert>
      ) : (
        <RimCard>
          <UploadForm courses={courses} initialCourseId={courses.find((c) => c.id === wanted)?.id} maxFileBytes={maxFileBytes} totalBytes={totalBytes} />
        </RimCard>
      )}
    </div>
  );
}
