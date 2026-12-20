import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";

/** One chip per course, to look at one course's classes and deadlines. Shown only when there is a choice to make. */
export function CourseFilter({ courses, active, hrefFor, labels }: { courses: Array<{ id: string; title: string }>; active?: string; hrefFor: (courseId?: string) => string; labels: { all: string; filter: string } }) {
  if (courses.length < 2) return null;
  const chip = "inline-flex max-w-[16rem] shrink-0 items-center truncate rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand";
  return (
    <nav aria-label={labels.filter} className="scroll-thin flex gap-2 overflow-x-auto border-b border-line/70 px-4 py-3 sm:px-6">
      <Link href={hrefFor()} aria-current={!active ? "true" : undefined} className={cn(chip, !active ? "bg-brand text-[var(--on-primary)] ring-brand" : "text-ink-2 ring-line hover:bg-raised")}>
        {labels.all}
      </Link>
      {courses.map((c) => (
        <Link key={c.id} href={hrefFor(c.id)} aria-current={active === c.id ? "true" : undefined} className={cn(chip, active === c.id ? "bg-brand text-[var(--on-primary)] ring-brand" : "text-ink-2 ring-line hover:bg-raised")} title={c.title}>
          {c.title}
        </Link>
      ))}
    </nav>
  );
}
