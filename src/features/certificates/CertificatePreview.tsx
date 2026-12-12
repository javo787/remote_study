import { Award } from "lucide-react";
import { formatDate } from "@/lib/date";
import { fmt, getDictionary } from "@/lib/i18n";
import type { CertificateDto } from "@/server/dal/certificates.dal";
import type { Locale } from "@/types";

/**
 * On-screen version of the certificate. It is paper, so it keeps its own light palette in dark mode.
 * Sizes use container-query width units so the whole sheet scales as one piece.
 */
export function CertificatePreview({ cert, locale }: { cert: CertificateDto; locale: Locale }) {
  const t = getDictionary(locale);
  const c = t.certificates;
  return (
    <div className="w-full" style={{ containerType: "inline-size" }}>
      <article
        aria-label={`${c.heading}: ${cert.course.title}`}
        className="relative aspect-[1.414/1] w-full overflow-hidden rounded-2xl bg-[#fffaf2] text-[#111827] shadow-soft ring-1 ring-[#ff6a3d]/25"
      >
        <span aria-hidden="true" className="absolute inset-[2.2cqw] rounded-[1.2cqw] border-[0.35cqw] border-[#ff6a3d]" />
        <span aria-hidden="true" className="absolute inset-[3.4cqw] rounded-[0.9cqw] border border-[#ffc8a8]" />
        <span aria-hidden="true" className="absolute -end-[6cqw] -top-[6cqw] size-[22cqw] rounded-full bg-[#ff6a3d]/10" />
        <span aria-hidden="true" className="absolute -bottom-[8cqw] -start-[6cqw] size-[26cqw] rounded-full bg-[#ff8a00]/10" />

        <div className="relative flex h-full flex-col items-center justify-between px-[8cqw] py-[6cqw] text-center">
          <div className="flex flex-col items-center">
            <span className="inline-flex items-center gap-[0.8cqw] text-[3cqw] font-bold tracking-tight">
              <Award className="size-[3.6cqw] text-[#ff6a3d]" aria-hidden="true" />
              <span>
                Anvil <span className="text-[#ff6a3d]">Academy</span>
              </span>
            </span>
            <p className="mt-[1.6cqw] text-[1.5cqw] font-semibold uppercase tracking-[0.3em] text-[#ff6a3d]">{c.heading}</p>
          </div>

          <div className="w-full">
            <p className="text-[1.6cqw] text-[#6b7280]">{c.certifies}</p>
            <p className="mt-[1.2cqw] text-balance text-[4.6cqw] font-bold leading-tight">{cert.student.name}</p>
            <p className="mt-[1.6cqw] text-[1.6cqw] text-[#6b7280]">{c.completed}</p>
            <p className="mt-[1.2cqw] text-balance text-[2.8cqw] font-semibold leading-snug">{cert.course.title}</p>
            <p className="mt-[1cqw] text-[1.4cqw] text-[#6b7280]">{fmt(t.common.hours, { n: cert.course.hours })}</p>
          </div>

          <div className="grid w-full grid-cols-3 items-end gap-[3cqw] text-[1.3cqw]">
            <div className="border-t border-[#9ca3af] pt-[0.8cqw] text-start">{fmt(c.issuedOn, { date: formatDate(cert.issuedAt, locale) })}</div>
            <div className="border-t border-[#9ca3af] pt-[0.8cqw] text-start">
              <p className="font-semibold">{cert.instructor.name}</p>
              <p className="text-[#6b7280]">{c.signature}</p>
            </div>
            <div className="border-t border-[#9ca3af] pt-[0.8cqw] text-start">
              <p className="text-[#6b7280]">{c.code}</p>
              <p className="font-mono font-semibold">{cert.code}</p>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
