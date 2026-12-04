import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { TabsNav } from "@/components/ui/TabsNav";
import { getDictionary, withLocale } from "@/lib/i18n";
import { resolveLocale } from "@/server/locale";

/** My courses: Live / Recorded tabs (route-based) + a shortcut to the public catalogue. */
export default async function StudentCoursesLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const t = getDictionary(locale);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <TabsNav
          ariaLabel={t.nav.items.myCourses}
          items={[
            { href: withLocale(locale, "/dashboard/courses/live"), label: t.student.courses.live.title },
            { href: withLocale(locale, "/dashboard/courses/recorded"), label: t.student.courses.recorded.title },
          ]}
        />
        <ButtonLink href={withLocale(locale, "/courses")} variant="outline">
          <Search className="size-4" aria-hidden="true" />
          {t.student.courses.browse}
        </ButtonLink>
      </div>
      {children}
    </>
  );
}
