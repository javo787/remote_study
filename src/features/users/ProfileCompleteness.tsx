import Link from "@/components/ui/Link";
import { RimCard } from "@/components/ui/RimCard";
import { withLocale } from "@/lib/i18n";
import type { UserDto } from "@/server/dal/dto";
import type { Locale } from "@/types";
import { instructorCopy } from "./instructor-copy";

/** What a student sees on the teacher's public page, as a checklist: the teacher fills the profile in on their own. */
export function ProfileCompleteness({ profile, locale }: { profile: UserDto; locale: Locale }) {
  const c = instructorCopy[locale];
  const items = [
    { label: c.fPhoto, done: !!profile.avatar },
    { label: c.fHeadline, done: !!profile.headline },
    { label: c.fBio, done: !!profile.bio },
    { label: c.langs, done: !!profile.languages?.length },
    { label: c.experience, done: !!profile.experienceYears },
    { label: c.video, done: !!profile.introVideo },
  ];
  const done = items.filter((i) => i.done).length;
  const percent = Math.round((done / items.length) * 100);
  const missing = items.filter((i) => !i.done).map((i) => i.label);
  return (
    <RimCard pad="lg">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold text-ink">{c.pcTitle.replace("{n}", String(percent))}</h2>
        <Link href={withLocale(locale, `/instructors/${profile.id}`)} className="shrink-0 text-sm font-semibold text-brand-ink hover:underline">{c.pcView}</Link>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-line/70" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-3 text-sm text-muted">{missing.length ? `${c.pcMissing}: ${missing.join(", ")}` : c.pcDone}</p>
    </RimCard>
  );
}
