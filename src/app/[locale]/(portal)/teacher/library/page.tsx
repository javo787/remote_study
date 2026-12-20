import { Library, Plus } from "lucide-react";
import type { Metadata } from "next";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterForm } from "@/components/ui/FilterForm";
import { Input, Select } from "@/components/ui/Form";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { ManagedList } from "@/features/library/ManagedList";
import { textParam, type SearchParams } from "@/features/library/params";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listManagedMaterials, listUploadCourses, uploadsReady } from "@/server/dal/library.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).library.title };
}

export default async function TeacherLibraryPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SearchParams> }) {
  const locale = await resolveLocale(params);
  const query = await searchParams;
  const q = textParam(query.q);
  const courseId = textParam(query.course);
  const t = getDictionary(locale);
  const l = t.library;
  const [materials, courses, ready] = await Promise.all([listManagedMaterials({ courseId, q }), listUploadCourses(), uploadsReady()]);
  const addHref = withLocale(locale, `/teacher/library/new${courseId ? `?course=${encodeURIComponent(courseId)}` : ""}`);
  const add = ready && courses.length > 0 && (
    <ButtonLink href={addHref}>
      <Plus className="size-4" aria-hidden="true" />
      {l.add}
    </ButtonLink>
  );

  return (
    <>
      <PageHeader title={l.title} subtitle={l.teacherSubtitle} actions={add || undefined} />
      {query.uploaded === "1" && <Alert tone="ok" className="mb-5">{l.form.uploaded}</Alert>}
      {!ready && <Alert tone="info" className="mb-5">{l.noStorage} {l.noStorageHelp}</Alert>}
      {courses.length === 0 && <Alert tone="info" className="mb-5">{l.noCourses}</Alert>}

      {(materials.length > 0 || q || courseId) && (
        <FilterForm wideActions action={withLocale(locale, "/teacher/library")} applyLabel={t.common.filter} resetLabel={t.common.reset}>
          <Input name="q" type="search" defaultValue={q} placeholder={l.search} aria-label={l.search} />
          <Select name="course" defaultValue={courseId ?? ""} aria-label={t.common.course}>
            <option value="">{l.allCourses}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </FilterForm>
      )}

      {materials.length === 0 ? (
        <RimCard>
          <EmptyState icon={<Library />} title={q || courseId ? l.emptyFiltered : l.empty} action={add || undefined}>
            {q || courseId ? null : l.emptyTeacher}
          </EmptyState>
        </RimCard>
      ) : (
        <ManagedList materials={materials} courses={courses} t={t} locale={locale} />
      )}
    </>
  );
}
