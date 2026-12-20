import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader, SectionTitle } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { AddToHub, ArchiveHubButton, CreateHubForm, EditHubButton, RemoveFromHub } from "@/features/hubs/HubControls";
import { fmt, getDictionary } from "@/lib/i18n";
import { getHubsOverview, type HubMetrics } from "@/server/dal/hubs.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).hubs.title };
}

const show = (n: number | null, unit = "%") => (n === null ? "—" : `${n}${unit}`);

/** The rooms side by side: the same measures for every hub, so the owner can see which room really beats a city centre. */
export default async function HubsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await resolveLocale(params);
  const h = getDictionary(locale).hubs;
  const { hubs, freeMentors, freeCourses } = await getHubsOverview();

  const metric = (label: string, value: string, bad = false) => (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className={bad ? "mt-0.5 text-lg font-bold tabular-nums text-[var(--st-bad-fg)]" : "mt-0.5 text-lg font-bold tabular-nums text-ink"}>{value}</dd>
    </div>
  );
  const board = (m: HubMetrics) => (
    <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {metric(h.metrics.students, String(m.students))}
      {metric(h.metrics.attendance, show(m.attendanceRate))}
      {metric(h.metrics.homework, show(m.homeworkRate))}
      {metric(h.metrics.tests, show(m.testAvg))}
      {metric(h.metrics.progress, show(m.progressRate))}
      {metric(h.metrics.lowAttendance, String(m.lowAttendance), m.lowAttendance > 0)}
    </dl>
  );

  return (
    <>
      <PageHeader title={h.title} subtitle={h.subtitle} />
      <div className="space-y-8">
        <RimCard>
          <SectionTitle title={h.newTitle} />
          <div className="max-w-md">
            <CreateHubForm />
          </div>
        </RimCard>

        {hubs.length === 0 ? (
          <EmptyState icon={<Building2 />} title={h.empty}>
            {h.emptyHint}
          </EmptyState>
        ) : (
          <ul className="space-y-5">
            {hubs.map((hub) => (
              <li key={hub.id}>
                <RimCard className={hub.status === "archived" ? "opacity-70" : undefined}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
                        {hub.name}
                        {hub.status === "archived" && <Badge tone="neutral">{h.archived}</Badge>}
                      </p>
                      {hub.city && <p className="text-sm text-muted">{hub.city}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <EditHubButton id={hub.id} name={hub.name} city={hub.city} />
                      <ArchiveHubButton id={hub.id} archived={hub.status === "archived"} />
                    </div>
                  </div>
                  {board(hub.metrics)}

                  <div className="mt-6 grid gap-6 md:grid-cols-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">{h.mentors}</p>
                      {hub.mentors.length === 0 ? (
                        <p className="mt-1 text-sm text-muted">{h.noMentors}</p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {hub.mentors.map((m) => (
                            <li key={m.id} className="flex items-center justify-between gap-2 text-sm text-ink-2">
                              <span className="truncate">{m.name}</span>
                              <RemoveFromHub kind="mentor" id={m.id} name={m.name} />
                            </li>
                          ))}
                        </ul>
                      )}
                      {hub.status === "active" && <AddToHub hubId={hub.id} kind="mentor" options={freeMentors.map((m) => ({ id: m.id, label: m.name }))} />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-ink">{h.groups}</p>
                      {hub.groups.length === 0 ? (
                        <p className="mt-1 text-sm text-muted">{h.noGroups}</p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {hub.groups.map((g) => (
                            <li key={g.id} className="flex items-center justify-between gap-2 text-sm text-ink-2">
                              <span className="truncate">
                                {g.title} <span className="text-muted">· {fmt(h.studentsN, { n: g.students })}</span>
                              </span>
                              <RemoveFromHub kind="course" id={g.id} name={g.title} />
                            </li>
                          ))}
                        </ul>
                      )}
                      {hub.status === "active" && <AddToHub hubId={hub.id} kind="course" options={freeCourses.map((c) => ({ id: c.id, label: c.title }))} />}
                    </div>
                  </div>
                </RimCard>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
