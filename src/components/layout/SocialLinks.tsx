import { SocialIcon } from "@/components/ui/SocialIcons";
import { activeSocialLinks, SOCIAL_LINKS, type SocialLink } from "@/config/social";
import { getDictionary } from "@/lib/i18n";
import { SITE_NAME } from "@/lib/seo";
import type { Locale } from "@/types";

/** A 44 px round button (a finger-sized target) that fills with the site's accent colour on hover and keyboard focus. */
const BUTTON =
  "inline-flex size-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white " +
  "transition-colors duration-200 hover:border-brand hover:bg-brand hover:text-[var(--on-primary)] " +
  "focus-visible:border-brand focus-visible:bg-brand focus-visible:text-[var(--on-primary)] " +
  "active:translate-y-px motion-reduce:transition-none";

/**
 * "Follow us": logo buttons that open the academy's pages on social networks (the list is in config/social.ts), for the
 * dark footer. Draws nothing, not even its heading, until at least one address is filled in there. `links` is for tests;
 * the site always uses the real list.
 */
export function SocialLinks({ locale, links = SOCIAL_LINKS, className }: { locale: Locale; links?: readonly SocialLink[]; className?: string }) {
  const shown = activeSocialLinks(links);
  if (shown.length === 0) return null;
  return (
    <div className={className}>
      <h2 id="footer-social" className="text-sm font-semibold text-white">
        {getDictionary(locale).public.footer.social}
      </h2>
      <ul aria-labelledby="footer-social" className="mt-4 flex flex-wrap gap-3">
        {shown.map(({ network, name, href }) => (
          <li key={network}>
            <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${SITE_NAME} — ${name}`} className={BUTTON}>
              <SocialIcon network={network} className="size-5" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
