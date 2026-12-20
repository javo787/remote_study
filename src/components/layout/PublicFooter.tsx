import { Globe, Infinity as InfinityIcon, ShieldCheck } from "lucide-react";
import Link from "@/components/ui/Link";
import { NewsletterForm } from "@/features/landing/NewsletterForm";
import { getDictionary, withLocale } from "@/lib/i18n";
import { fmt } from "@/lib/i18n";
import type { Locale } from "@/types";
import { Logo } from "./Logo";
import { SocialLinks } from "./SocialLinks";

export function PublicFooter({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  const f = t.public.footer;
  const l = (path: string) => withLocale(locale, path);

  const columns = [
    {
      title: f.company,
      links: [
        { label: f.instructors, href: l("/instructors") },
        { label: f.becomeInstructor, href: l("/dashboard/teach") },
      ],
    },
    {
      title: f.learn,
      links: [
        { label: f.allCourses, href: l("/courses") },
        { label: f.dashboard, href: l("/dashboard") },
      ],
    },
  ];

  return (
    <footer className="bg-brand-navy text-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.3fr_1fr_1.2fr] lg:px-8">
        <div>
          <Logo href={l("/")} light />
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/70">{f.blurb}</p>
          <p className="mt-6 text-2xl font-bold tracking-tight">
            {f.tagline.map((word, i) => (
              <span key={word} className={i === 1 ? "me-2 text-brand" : "me-2"}>
                {word}
              </span>
            ))}
          </p>
          <SocialLinks locale={locale} className="mt-8" />
        </div>

        <nav aria-label="Footer" className="grid grid-cols-2 gap-8">
          {columns.map((col) => (
            <div key={col.title}>
              <h2 className="text-sm font-semibold text-white">{col.title}</h2>
              <ul className="mt-4 space-y-3">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-white/70 transition hover:text-white">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div>
          <h2 className="text-sm font-semibold">{f.newsletterTitle}</h2>
          <p className="mt-2 mb-4 text-sm text-white/70">{f.newsletterBody}</p>
          <NewsletterForm />
          <p className="mt-3 text-xs text-white/50">{f.privacyNote}</p>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-5 text-xs text-white/60 sm:px-6 md:flex-row lg:px-8">
          <p>{fmt(t.common.footerRights, { year: new Date().getFullYear() })}</p>
          <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <li className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-brand" aria-hidden="true" />
              {f.secure}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <InfinityIcon className="size-4 text-brand" aria-hidden="true" />
              {f.lifetime}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Globe className="size-4 text-brand" aria-hidden="true" />
              {f.anywhere}
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
