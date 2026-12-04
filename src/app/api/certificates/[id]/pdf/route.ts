import { NextResponse } from "next/server";
import { buildCertificatePdf } from "@/features/certificates/pdf";
import { DEFAULT_LOCALE, LOCALE_COOKIE, getDictionary, isLocale } from "@/lib/i18n";
import { getCertificateForDownload } from "@/server/dal/certificates.dal";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/certificates/:id/pdf?lang=ru — owner or admin only (enforced in the DAL). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const cookie = req.headers.get("cookie")?.match(new RegExp(`${LOCALE_COOKIE}=([a-z]{2})`))?.[1];
  const wanted = url.searchParams.get("lang") ?? cookie;
  const locale = isLocale(wanted) ? wanted : DEFAULT_LOCALE;

  try {
    const cert = await getCertificateForDownload(id);
    const bytes = await buildCertificatePdf(cert, locale);
    const filename = `${getDictionary(locale).pdf.filename}-${cert.code}.pdf`.replace(/[^\w.-]+/g, "_");
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (error instanceof ForbiddenError) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    if (error instanceof NotFoundError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    console.error("certificate pdf failed", error);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
