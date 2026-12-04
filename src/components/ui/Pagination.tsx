import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "@/components/ui/Link";
import { cn } from "@/lib/cn";

export function paginate<T>(items: T[], page: number, size = 10) {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page || 1), pageCount);
  return { rows: items.slice((current - 1) * size, current * size), page: current, pageCount, total: items.length };
}

/** Link-based pager that keeps every other query-string filter intact. */
export function Pagination({
  page,
  pageCount,
  basePath,
  params = {},
  labels,
}: {
  page: number;
  pageCount: number;
  basePath: string;
  params?: Record<string, string | undefined>;
  labels: { previous: string; next: string; page: (n: number) => string };
}) {
  if (pageCount <= 1) return null;
  const href = (n: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    if (n > 1) sp.set("page", String(n));
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1).filter((n) => n === 1 || n === pageCount || Math.abs(n - page) <= 1);
  const item = "inline-flex size-9 items-center justify-center rounded-xl text-sm font-semibold transition-colors";

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-line/70 px-4 py-3 sm:px-6">
      <Link
        href={href(page - 1)}
        aria-disabled={page === 1}
        aria-label={labels.previous}
        className={cn(item, "text-ink-2 hover:bg-raised", page === 1 && "pointer-events-none opacity-40")}
      >
        <ChevronLeft className="size-4 flip-rtl" />
      </Link>
      <div className="flex items-center gap-1">
        {pages.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i > 0 && n - (pages[i - 1] ?? 0) > 1 && <span className="px-1 text-muted">…</span>}
            <Link
              href={href(n)}
              aria-label={labels.page(n)}
              aria-current={n === page ? "page" : undefined}
              className={cn(item, n === page ? "bg-brand-dim text-brand-ink ring-1 ring-brand/30" : "text-ink-2 hover:bg-raised")}
            >
              {n}
            </Link>
          </span>
        ))}
      </div>
      <Link
        href={href(page + 1)}
        aria-disabled={page === pageCount}
        aria-label={labels.next}
        className={cn(item, "text-ink-2 hover:bg-raised", page === pageCount && "pointer-events-none opacity-40")}
      >
        <ChevronRight className="size-4 flip-rtl" />
      </Link>
    </nav>
  );
}
