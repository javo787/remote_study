import { describe, expect, it } from "vitest";
import { activeSocialLinks, isValidSocialHref, SOCIAL_LINKS, SOCIAL_NETWORKS, type SocialLink, type SocialNetwork } from "./social";

const slot = (network: SocialNetwork, href: string): SocialLink => ({ network, href });

describe("isValidSocialHref", () => {
  it("accepts the usual addresses of each network, with or without www, m. and short forms", () => {
    const good: [SocialNetwork, string][] = [
      ["instagram", "https://instagram.com/anvil.academy"],
      ["instagram", "https://www.instagram.com/anvil.academy/"],
      ["telegram", "https://t.me/anvil_academy"],
      ["telegram", "https://t.me/+AbCdEf123"],
      ["youtube", "https://www.youtube.com/@anvilacademy"],
      ["youtube", "https://youtu.be/abc123"],
      ["facebook", "https://m.facebook.com/anvil.academy"],
      ["tiktok", "https://vm.tiktok.com/ZMabc/"],
      ["whatsapp", "https://wa.me/992900000000"],
    ];
    for (const [network, href] of good) expect(isValidSocialHref(network, href), `${network} ${href}`).toBe(true);
  });

  it("refuses an address that could harm a visitor or lead to the wrong place", () => {
    const bad = [
      "", // nothing filled in yet
      "   ",
      "instagram.com/anvil", // no scheme: the browser would read it as a page of our own site
      "http://instagram.com/anvil", // not encrypted
      "javascript:alert(1)", // a script
      "https://user:pw@instagram.com/anvil", // a login inside the address
      "https://instagram.com.evil.example/anvil", // starts like the network, belongs to someone else
      "https://notinstagram.com/anvil", // the network's name glued to another word
      "https://t.me/anvil", // a good address, but Telegram's, not Instagram's
    ];
    for (const href of bad) expect(isValidSocialHref("instagram", href), href).toBe(false);
  });
});

describe("activeSocialLinks", () => {
  it("shows nothing while the addresses are still empty", () => {
    expect(activeSocialLinks([slot("instagram", ""), slot("telegram", "  ")])).toEqual([]);
  });

  it("keeps the order of the list, names the network and drops what is not valid", () => {
    const shown = activeSocialLinks([
      slot("telegram", "https://t.me/anvil_academy"),
      slot("youtube", ""),
      slot("instagram", "http://instagram.com/anvil"),
      slot("facebook", "https://www.facebook.com/anvil.academy"),
    ]);
    expect(shown).toEqual([
      { network: "telegram", name: "Telegram", href: "https://t.me/anvil_academy" },
      { network: "facebook", name: "Facebook", href: "https://www.facebook.com/anvil.academy" },
    ]);
  });
});

describe("SOCIAL_LINKS, the list the site really uses", () => {
  it("has a slot for every network the site can draw, each one once", () => {
    expect(SOCIAL_LINKS.map((l) => l.network).sort()).toEqual([...SOCIAL_NETWORKS].sort());
  });

  it("holds only addresses that belong to their own network", () => {
    for (const l of SOCIAL_LINKS) {
      if (l.href.trim()) expect(isValidSocialHref(l.network, l.href), `${l.network}: ${l.href}`).toBe(true);
    }
  });
});
