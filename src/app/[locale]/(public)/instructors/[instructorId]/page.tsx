import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { Avatar } from "@/components/ui/Avatar";
import Link from "@/components/ui/Link";
import { Rating, Stars } from "@/components/ui/Rating";
import { CourseCard } from "@/features/courses/CourseCard";
import { instructorCopy, LANG_NAME } from "@/features/users/instructor-copy";
import { youTubeEmbedUrl } from "@/lib/media";
import { categoryName, getDictionary, withLocale } from "@/lib/i18n";
import { clip, localeUrl, pageMetadata } from "@/lib/seo";
import { listPublicCourses } from "@/server/dal/courses.dal";
import { formatDateTime } from "@/lib/date";
import { listInstructors, publicReviews, upcomingClasses } from "@/server/dal/users.dal";
import { resolveLocale } from "@/server/locale";

type Params = Promise<{ locale: string; instructorId: string }>;

/** Only people in the public list have a page: a hidden senior teacher or a suspended account is a 404. */
const find = async (id: string) => (await listInstructors()).find((i) => i.id === id);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const i = await find((await params).instructorId);
  if (!i) notFound();
  return pageMetadata({ locale, path: `/instructors/${i.id}`, title: i.name, description: clip([i.name, i.headline, i.bio].filter(Boolean).join(". ")) });
}

export default async function InstructorPage({ params }: { params: Params }) {
  const locale = await resolveLocale(params);
  const i = await find((await params).instructorId);
  if (!i) notFound();
  const t = getDictionary(locale);
  const c = instructorCopy[locale];
  const courses = (await listPublicCourses({ limit: 1000 })).filter((x) => x.instructor.id === i.id);
  const reviews = await publicReviews(courses.map((x) => x.id));
  const classes = await upcomingClasses(courses.filter((x) => x.format === "live").map((x) => x.id));
  const stats = [
    { label: c.students, value: i.students },
    { label: c.courses, value: courses.length },
    { label: c.reviews, value: i.reviewsCount },
    { label: c.experience, value: i.experienceYears ?? 0 },
  ].filter((s) => s.value > 0);

  return (
    <article className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <JsonLd data={{ "@context": "https://schema.org", "@type": "Person", name: i.name, jobTitle: i.headline, description: i.bio, image: i.avatar, url: localeUrl(locale, `/instructors/${i.id}`) }} />
      <Link href={withLocale(locale, "/instructors")} className="text-sm text-muted hover:text-brand-ink">{t.public.nav.instructors}</Link>

      <header className="mt-4 flex flex-col items-center gap-5 rounded-[28px] bg-brand-navy p-6 text-center text-white sm:flex-row sm:p-8 sm:text-start">
        <Avatar src={i.avatar} name={i.name} hue={i.hue} size="xl" className="!size-36 !rounded-3xl !text-4xl" />
        <div className="min-w-0">
          <h1 className="text-balance text-3xl font-bold sm:text-4xl">{i.name}</h1>
          {i.headline && <p className="mt-1 text-white/85">{i.headline}</p>}
          <p className="mt-2 text-sm text-white/70">{i.subjects.map((id) => categoryName(t, id, id)).join(", ")}</p>
          {!!i.languages?.length && <p className="mt-1 text-sm text-white/70">{i.languages.map((l) => LANG_NAME[l]).filter(Boolean).join(", ")}</p>}
          <div className="mt-3">
            {i.reviewsCount ? <Rating value={i.rating ?? 0} count={String(i.reviewsCount)} className="!text-white" /> : <span className="text-sm font-semibold">{c.fresh}</span>}
          </div>
          {courses.length > 0 && (
            <a href="#courses" className="mt-4 inline-flex rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-[var(--on-primary)]">{c.seeCourses}</a>
          )}
        </div>
      </header>

      {stats.length > 0 && (
        <dl className="mt-4 flex justify-around rounded-3xl bg-surface p-4 text-center ring-1 ring-line/70">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse">
              <dt className="text-xs text-muted">{s.label}</dt>
              <dd className="text-2xl font-bold text-ink">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {i.introVideo && (
        <div className="mt-6 aspect-video max-w-2xl overflow-hidden rounded-3xl bg-black ring-1 ring-line/70">
          <iframe src={youTubeEmbedUrl(i.introVideo)} title={`${c.video}: ${i.name}`} loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen className="size-full" />
        </div>
      )}

      {i.bio && (
        <section className="mt-10">
          <h2 className="text-xl font-bold text-ink">{c.about}</h2>
          <p className="mt-3 max-w-2xl whitespace-pre-line leading-relaxed text-ink-2">{i.bio}</p>
        </section>
      )}

      {classes.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-bold text-ink">{c.next}</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {classes.map((s) => (
              <li key={s.id} className="rounded-2xl bg-surface p-4 ring-1 ring-line/70">
                <p className="font-semibold text-ink">{formatDateTime(s.startsAt, locale)}</p>
                <p className="mt-0.5 text-sm text-muted">{s.title} · {s.durationMin} {c.min}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="courses" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-bold text-ink">{c.teaches}</h2>
        {courses.length ? (
          <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((x) => (
              <li key={x.id} className="flex">
                <CourseCard course={x} locale={locale} href={withLocale(locale, `/courses/${x.id}`)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-muted">{c.noCourses}</p>
        )}
      </section>

      {reviews.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-bold text-ink">{c.reviews}</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {reviews.map((r) => (
              <li key={r.id} className="rounded-3xl bg-surface p-5 ring-1 ring-line/70">
                <Stars value={r.rating} />
                <p className="mt-2 font-semibold text-ink">{r.title}</p>
                <p className="mt-1 text-sm text-ink-2">{r.text}</p>
                <p className="mt-2 text-sm text-muted">{r.author}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
