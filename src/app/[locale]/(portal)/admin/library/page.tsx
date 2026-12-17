import { Library, Plus } from "lucide-react";
import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterForm } from "@/components/ui/FilterForm";
import { Input, Select } from "@/components/ui/Form";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { ManagedList } from "@/features/library/ManagedList";
import { textParam, type SearchParams } from "@/features/library/params";
import { StorageCard } from "@/features/library/StorageCard";
import { getDictionary, withLocale } from "@/lib/i18n";
import { getStorageStatus, listManagedMaterials, listUploadCourses } from "@/server/dal/library.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return { title: getDictionary(await resolveLocale(params)).library.title };
}

export default async function AdminLibraryPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SearchParams> }) {
  const locale = await resolveLocale(params);
  const query = await searchParams;
  const q = textParam(query.q);
  const courseId = textParam(query.course);
  const t = getDictionary(locale);
  const l = t.library;
  const [status, materials, courses] = await Promise.all([getStorageStatus(), listManagedMaterials({ courseId, q }), listUploadCourses()]);

  return (
    <>
      <PageHeader
        title={l.title}
        subtitle={l.adminSubtitle}
        actions={
          status.configured && courses.length > 0 ? (
            <ButtonLink href={withLocale(locale, "/teacher/library/new")}>
              <Plus className="size-4" aria-hidden="true" />
              {l.add}
            </ButtonLink>
          ) : undefined
        }
      />
      <StorageCard {...status} />

      {(materials.length > 0 || q || courseId) && (
        <FilterForm wideActions action={withLocale(locale, "/admin/library")} applyLabel={t.common.filter} resetLabel={t.common.reset}>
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
          <EmptyState icon={<Library />} title={q || courseId ? l.emptyFiltered : l.empty}>
            {q || courseId ? null : l.emptyTeacher}
          </EmptyState>
        </RimCard>
      ) : (
        <ManagedList materials={materials} courses={courses} t={t} locale={locale} />
      )}
    </>
  );
}
