"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { cn } from "@/lib/cn";
import type { Category } from "@/server/db/schema";

export interface CareerTab {
  id: string;
  name: string;
  icon: Category["icon"];
  /** The cards of this category, rendered on the server. */
  panel: ReactNode;
}

/**
 * Category tabs for the landing page. Every category's cards are already in the page, so the page can be
 * served from cache; the tabs only choose which list is visible. Without JavaScript they stay plain
 * links (`?category=…`), and a shared link with `?category=` opens on that tab.
 */
export function CareerTabs({ tabs, label, allHref, viewAll, homeHref }: { tabs: CareerTab[]; label: string; allHref: string; viewAll: string; homeHref: string }) {
  const [activeId, setActiveId] = useState(tabs[0]?.id);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("category");
    if (wanted && tabs.some((t) => t.id === wanted)) setActiveId(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read the address once, on arrival
  }, []);

  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <>
      <nav aria-label={label} className="no-scrollbar -mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
        {tabs.map((c) => {
          const on = c.id === active?.id;
          return (
            <a
              key={c.id}
              href={`${homeHref}?category=${c.id}#career`}
              aria-current={on ? "true" : undefined}
              onClick={(e) => {
                e.preventDefault();
                setActiveId(c.id);
                window.history.replaceState(null, "", `${homeHref}?category=${c.id}#career`);
              }}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition",
                on ? "bg-brand text-[var(--on-primary)] shadow-sm" : "bg-surface text-ink-2 ring-1 ring-line/70 hover:text-brand-ink hover:ring-brand/40",
              )}
            >
              <CategoryIcon icon={c.icon} className="size-4" />
              {c.name}
            </a>
          );
        })}
      </nav>

      {tabs.map((c) => (
        <div key={c.id} hidden={c.id !== active?.id}>
          {c.panel}
        </div>
      ))}

      <div className="mt-10 flex justify-center">
        <ButtonLink href={`${allHref}${active ? `?category=${active.id}` : ""}`} variant="outline" size="lg">
          {viewAll}
          <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
        </ButtonLink>
      </div>
    </>
  );
}
