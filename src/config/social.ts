/**
 * The academy's pages on social networks, shown as logo buttons in the footer of the public pages.
 *
 * To show a network, paste the address of the academy's page into its `href`. A network with an empty `href`
 * is not shown, and while every `href` is empty the whole "Follow us" block stays out of the footer, so the site
 * never shows a logo that leads nowhere. The order of this list is the order on the page.
 *
 * An address is shown only if it is a plain `https://` address on the network's own domain (see NETWORKS below);
 * anything else is dropped, and `npm test` fails so the typo is found before it is missed on the site.
 */

export const SOCIAL_NETWORKS = ["instagram", "telegram", "youtube", "facebook", "tiktok", "whatsapp"] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

export interface SocialLink {
  network: SocialNetwork;
  /** Address of the academy's page on that network. Empty: not shown. */
  href: string;
}

export const SOCIAL_LINKS: readonly SocialLink[] = [
  { network: "instagram", href: "" }, // https://www.instagram.com/<name>/
  { network: "telegram", href: "" }, // https://t.me/<name>
  { network: "youtube", href: "" }, // https://www.youtube.com/@<name>
  { network: "facebook", href: "" }, // https://www.facebook.com/<name>
  { network: "tiktok", href: "" }, // https://www.tiktok.com/@<name>
  { network: "whatsapp", href: "" }, // https://wa.me/<number, digits only>
];

/** How a brand writes its name (never translated) and the domains its pages live on. */
const NETWORKS: Record<SocialNetwork, { name: string; hosts: readonly string[] }> = {
  instagram: { name: "Instagram", hosts: ["instagram.com"] },
  telegram: { name: "Telegram", hosts: ["t.me", "telegram.me"] },
  youtube: { name: "YouTube", hosts: ["youtube.com", "youtu.be"] },
  facebook: { name: "Facebook", hosts: ["facebook.com", "fb.com", "fb.me"] },
  tiktok: { name: "TikTok", hosts: ["tiktok.com"] },
  whatsapp: { name: "WhatsApp", hosts: ["wa.me", "whatsapp.com"] },
};

export interface ActiveSocialLink extends SocialLink {
  /** The network as its brand writes it, e.g. "YouTube". */
  name: string;
}

/** The address as a URL if it is plain https with no login in it and belongs to the network (the domain or a subdomain of it). */
function parse(network: SocialNetwork, href: string): URL | null {
  let url: URL;
  try {
    url = new URL(href.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const onNetwork = NETWORKS[network].hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  return onNetwork ? url : null;
}

export function isValidSocialHref(network: SocialNetwork, href: string): boolean {
  return parse(network, href) !== null;
}

/** The links to show, in the order of the list: only those with a valid address. */
export function activeSocialLinks(links: readonly SocialLink[] = SOCIAL_LINKS): ActiveSocialLink[] {
  const shown: ActiveSocialLink[] = [];
  for (const { network, href } of links) {
    const url = parse(network, href);
    if (url) shown.push({ network, name: NETWORKS[network].name, href: url.href });
  }
  return shown;
}
