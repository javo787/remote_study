import type { ReactNode } from "react";

/** Navy hero banner shared by the public Courses and Instructors pages. */
export function PageBanner({ eyebrow, title, subtitle }: { eyebrow: string; title: ReactNode; subtitle: string }) {
  return (
    <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
      <div className="relative isolate overflow-hidden rounded-[28px] bg-brand-navy px-6 py-14 text-center text-white sm:py-20">
        <span aria-hidden="true" className="absolute -start-24 top-6 -z-10 size-[28rem] rounded-full border border-brand/25" />
        <span aria-hidden="true" className="absolute -start-10 top-20 -z-10 size-[22rem] rounded-full border border-brand/15" />
        <span aria-hidden="true" className="absolute -end-12 -top-10 -z-10 size-52 rounded-full border border-brand/30" />
        <span aria-hidden="true" className="dot-grid absolute start-10 top-10 -z-10 hidden h-16 w-24 text-white/25 sm:block" />
        <span aria-hidden="true" className="dot-grid absolute bottom-10 end-24 -z-10 hidden h-16 w-24 text-white/25 sm:block" />
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">{eyebrow}</p>
        <h1 className="mt-4 text-balance text-4xl font-bold tracking-tight sm:text-6xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-2xl text-balance text-base text-white/80 sm:text-xl">{subtitle}</p>
      </div>
    </section>
  );
}
