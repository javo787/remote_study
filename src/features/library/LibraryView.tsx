import { Library } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterForm } from "@/components/ui/FilterForm";
import { Input, Select } from "@/components/ui/Form";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { getDictionary } from "@/lib/i18n";
import { MATERIAL_KINDS } from "@/lib/library";
import { listMyMaterials } from "@/server/dal/library.dal";
import type { Locale } from "@/types";
import { MaterialShelf } from "./MaterialCard";
import { textParam, type SearchParams } from "./params";

/** The reader's shelf: the same page for a student and for the mentor in the room. */
export async function LibraryView({
  locale,
  action,
  params,
  subtitle,
  emptyText,
  noCourses,
}: {
  locale: Locale;
  /** Path of this page, for the filter form. */
  action: string;
  params: SearchParams;
  subtitle: string;
  emptyText: string;
  /** Shown to someone who is on no course yet, instead of the filters. */
  noCourses?: { text: string; href: string; label: string };
}) {
  const t = getDictionary(locale);
  const l = t.library;
  const q = textParam(params.q);
  const courseId = textParam(params.course);
  const kind = MATERIAL_KINDS.find((k) => k === params.kind);
  const { courses, materials } = await listMyMaterials({ courseId, kind, q });
  const filtered = !!(q || courseId || kind);

  return (
    <>
      <PageHeader title={l.title} subtitle={subtitle} />
      {courses.length === 0 ? (
        <RimCard>
          <EmptyState
            icon={<Library />}
            title={l.empty}
            action={noCourses && <ButtonLink href={noCourses.href}>{noCourses.label}</ButtonLink>}
          >
            {noCourses?.text ?? emptyText}
          </EmptyState>
        </RimCard>
      ) : (
        <>
          <FilterForm wideActions action={action} applyLabel={t.common.filter} resetLabel={t.common.reset}>
            <Input name="q" type="search" defaultValue={q} placeholder={l.search} aria-label={l.search} />
            {courses.length > 1 && (
              <Select name="course" defaultValue={courseId ?? ""} aria-label={t.common.course}>
                <option value="">{l.allCourses}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            )}
            <Select name="kind" defaultValue={kind ?? ""} aria-label={t.common.type}>
              <option value="">{l.allKinds}</option>
              {MATERIAL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {l.kinds[k]}
                </option>
              ))}
            </Select>
          </FilterForm>
          {materials.length === 0 ? (
            <RimCard>
              <EmptyState icon={<Library />} title={filtered ? l.emptyFiltered : l.empty}>
                {filtered ? null : emptyText}
              </EmptyState>
            </RimCard>
          ) : (
            <MaterialShelf courses={courses.filter((c) => !courseId || c.id === courseId)} materials={materials} t={t} locale={locale} />
          )}
        </>
      )}
    </>
  );
}
