"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useI18n } from "@/components/layout/Providers";
import { ROLE_HINT_KEY } from "@/components/layout/RoleHint";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input } from "@/components/ui/Form";
import { enrollCourseAction, joinCourseAction } from "@/features/tests/actions";
import { useErrorText } from "@/features/tests/useErrorText";
import { withLocale } from "@/lib/i18n";
import type { Role } from "@/types";

type Visitor = { role: Role | null; enrolled: boolean };

/**
 * The call to action on a public course page. The page itself is cached and cannot know who is looking, so everyone
 * starts with "sign up" (right for guests, and what search engines see). A browser that has been inside the cabinet
 * asks the server who it is and the button becomes what that student can actually do: enroll, enter the code of a
 * paid course, or carry on learning.
 */
export function EnrollPanel({ courseId, paid, paymentsEnabled }: { courseId: string; paid: boolean; paymentsEnabled: boolean }) {
  const { t, locale } = useI18n();
  const p = t.public.coursePage;
  const s = t.tests.student;
  const router = useRouter();
  const errorText = useErrorText();
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [checking, setChecking] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let hint: string | null = null;
    try {
      hint = window.localStorage.getItem(ROLE_HINT_KEY);
    } catch {
      /* storage blocked: treated as a guest */
    }
    if (!hint) return;
    let alive = true;
    setChecking(true);
    fetch(`/api/courses/${encodeURIComponent(courseId)}/enrollment`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Visitor>) : Promise.reject(new Error("state"))))
      .then((v) => alive && setVisitor(v))
      .catch(() => undefined) // offline or an error: the sign-up button stays, nothing breaks
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [courseId]);

  const open = () => router.push(withLocale(locale, `/dashboard/courses/${courseId}`));
  const run = (work: () => ReturnType<typeof enrollCourseAction>) => {
    setError(null);
    start(async () => {
      const res = await work();
      if (res.ok) open();
      else setError(errorText(res.error));
    });
  };
  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    run(() => joinCourseAction(locale, code, courseId));
  };

  // A teacher, a mentor or an admin has nothing to enroll in.
  if (visitor?.role && visitor.role !== "student") return null;

  if (visitor?.role === "student" && visitor.enrolled) {
    return (
      <ButtonLink href={withLocale(locale, `/dashboard/courses/${courseId}`)} size="lg">
        {p.continue}
        <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
      </ButtonLink>
    );
  }

  if (visitor?.role === "student" && !paid) {
    return (
      <>
        <Button size="lg" disabled={pending} onClick={() => run(() => enrollCourseAction(locale, courseId))}>
          {p.enrollNow}
          <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
        </Button>
        {error && <Alert tone="bad" className="w-full">{error}</Alert>}
      </>
    );
  }

  if (visitor?.role === "student") {
    return (
      <div className="w-full max-w-md space-y-3">
        <p className="text-sm text-muted">{paymentsEnabled ? p.paidHint : p.codeOnlyHint}</p>
        <form onSubmit={submitCode} className="flex flex-col gap-3 sm:flex-row">
          <div className="min-w-0 flex-1">
            <Input aria-label={s.joinHint} placeholder={s.joinHint} value={code} maxLength={16} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          </div>
          <Button type="submit" size="lg" disabled={pending || !code.trim()}>{s.joinButton}</Button>
        </form>
        {error && <Alert tone="bad">{error}</Alert>}
      </div>
    );
  }

  // Guest (or still finding out who is looking): the same button as before.
  return (
    <>
      <ButtonLink href={withLocale(locale, "/auth/register")} size="lg" aria-disabled={checking || undefined} className={checking ? "pointer-events-none opacity-50" : undefined}>
        {p.enroll}
        <ArrowRight className="size-4 flip-rtl" aria-hidden="true" />
      </ButtonLink>
      <p className="max-w-md text-sm text-muted">{p.codeHint}</p>
    </>
  );
}
