import { Award, Download } from "lucide-react";
import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { RimCard } from "@/components/ui/RimCard";
import { CertificateList, CertificatesInProgress } from "@/features/certificates/CertificateList";
import { CertificatePreview } from "@/features/certificates/CertificatePreview";
import { getDictionary, withLocale } from "@/lib/i18n";
import { listCertificatesInProgress, listMyCertificates } from "@/server/dal/certificates.dal";
import { resolveLocale } from "@/server/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await resolveLocale(params);
  return { title: getDictionary(locale).certificates.title };
}

export default async function StudentCertificatesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ id?: string }> }) {
  const locale = await resolveLocale(params);
  const { id } = await searchParams;
  const t = getDictionary(locale);
  const [certs, inProgress] = await Promise.all([listMyCertificates(), listCertificatesInProgress()]);
  const active = certs.find((c) => c.id === id) ?? certs[0];

  return (
    <>
      <PageHeader title={t.certificates.title} subtitle={t.certificates.subtitle} />
      <div className="grid gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <CertificateList items={certs} activeId={active?.id} basePath={withLocale(locale, "/dashboard/certificates")} locale={locale} />
          <CertificatesInProgress items={inProgress} locale={locale} />
        </div>
        <div>
          {active ? (
            <div className="space-y-4">
              <CertificatePreview cert={active} locale={locale} />
              <div className="flex justify-end">
                <ButtonLink href={`/api/certificates/${active.id}/pdf?lang=${locale}`} prefetch={false} size="lg" download>
                  <Download className="size-4" aria-hidden="true" />
                  {t.certificates.download}
                </ButtonLink>
              </div>
            </div>
          ) : (
            <RimCard pad="none">
              <EmptyState icon={<Award />} title={t.certificates.select}>
                {t.certificates.earnedEmpty}
              </EmptyState>
            </RimCard>
          )}
        </div>
      </div>
    </>
  );
}
