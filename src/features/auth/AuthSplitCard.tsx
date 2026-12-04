import type { ReactNode } from "react";
import { Logo } from "@/components/layout/Logo";
import { RimCard } from "@/components/ui/RimCard";
import { Sparkles } from "lucide-react";

/** Split layout used by every auth screen: navy brand panel on the start side, form on the other. */
export function AuthSplitCard({
  logoHref,
  sideTitle,
  sideBody,
  children,
}: {
  logoHref: string;
  sideTitle: string;
  sideBody: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-72px)] w-full max-w-5xl items-center px-4 py-10 sm:px-6">
      <RimCard pad="none" className="grid w-full overflow-hidden !rounded-[28px] shadow-soft md:grid-cols-[minmax(0,340px)_1fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0e1633] p-8 text-white md:flex">
          <span aria-hidden="true" className="absolute -start-16 -top-16 size-56 rounded-full border border-white/10" />
          <span aria-hidden="true" className="absolute -start-6 -top-6 size-36 rounded-full border border-white/10" />
          <span aria-hidden="true" className="absolute -bottom-20 -end-20 size-64 rounded-full bg-brand/20 blur-2xl" />
          <span aria-hidden="true" className="dot-grid absolute bottom-8 start-8 h-16 w-24 text-white/20" />
          <div className="relative">
            <Logo href={logoHref} light />
          </div>
          <div className="relative">
            <Sparkles className="mb-4 size-6 text-brand" aria-hidden="true" />
            <h2 className="text-balance text-2xl font-semibold leading-snug">{sideTitle}</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/70">{sideBody}</p>
          </div>
        </aside>
        <div className="p-6 sm:p-10 lg:p-12">
          <div className="mb-8 md:hidden">
            <Logo href={logoHref} />
          </div>
          {children}
        </div>
      </RimCard>
    </div>
  );
}
