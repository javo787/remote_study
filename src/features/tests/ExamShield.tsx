import { ShieldAlert } from "lucide-react";
import type { Dictionary } from "@/lib/i18n";
import type { GuardReason } from "@/lib/exam/guard";

/** Ported from javo787/active_study: covers the whole screen while the questions must not be seen. */
export function ExamShield({ t, reason, onResume }: { t: Dictionary["tests"]["guard"]; reason: GuardReason | null; onResume: () => void }) {
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="exam-shield-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900 p-6 text-center text-white">
      <div className="w-full max-w-sm">
        <ShieldAlert className="mx-auto mb-4 size-12 text-amber-400" aria-hidden="true" />
        <h2 id="exam-shield-title" className="mb-2 text-xl font-bold">{t.title}</h2>
        <p className="mb-2 text-base text-slate-200">{t[reason ?? "left_exam_area"]}</p>
        <p className="mb-6 text-sm text-slate-400">{t.recorded}</p>
        <button type="button" onClick={onResume} className="min-h-11 w-full rounded-xl bg-white px-4 py-3 font-semibold text-slate-900 hover:bg-slate-100">
          {t.resume}
        </button>
      </div>
    </div>
  );
}

const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The student's name over the questions: faint, but readable on a screenshot or a photo of the screen. */
export function ExamWatermark({ text }: { text: string }) {
  const tile =
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200"><text x="180" y="100" text-anchor="middle" dominant-baseline="middle" ` +
    `transform="rotate(-24 180 100)" font-family="sans-serif" font-size="14" font-weight="600" fill="#808080" fill-opacity="0.16">${escapeXml(text.slice(0, 40))}</text></svg>`;
  return (
    <div
      aria-hidden="true"
      data-testid="exam-watermark"
      className="pointer-events-none fixed inset-0 z-[60] select-none"
      style={{ backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(tile)}")`, backgroundRepeat: "repeat" }}
    />
  );
}
