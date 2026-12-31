import { router } from "expo-router";
import { useApp } from "../../src/data/app";
import { formatDateTime } from "../../src/shims/date";
import { Card, Screen, SyncLine, T } from "../../src/ui/components";

export default function Homework() {
  const { snapshot, drafts, t, s } = useApp();
  return (
    <Screen>
      <SyncLine />
      {!snapshot ? (
        <Card>
          <T>{s.needsSync}</T>
        </Card>
      ) : snapshot.assignments.length === 0 ? (
        <Card>
          <T>{t.homework.empty}</T>
        </Card>
      ) : (
        snapshot.assignments.map((a) => {
          const draft = drafts.find((d) => d.assignmentId === a.id);
          return (
            <Card key={a.id} onPress={() => router.push(`/homework/${a.id}`)}>
              <T size="heading">{a.title}</T>
              <T size="small" tone="muted">
                {a.courseTitle} · {t.homework.due.replace("{date}", formatDateTime(a.dueAt))}
              </T>
              <T size="small" bold tone={a.status === "graded" ? "ok" : a.status === "missing" || a.status === "returned" ? "bad" : "muted"}>
                {t.homework.status[a.status]}
                {a.score !== undefined ? ` · ${a.score} / ${a.maxScore}` : ""}
              </T>
              {draft ? (
                <T size="small" tone={draft.state === "failed" ? "bad" : "brand"}>
                  {draft.state === "queued" ? s.waiting.replace("{n}", "1") : draft.state === "failed" ? errorText(t, draft.error) : s.draftSaved}
                </T>
              ) : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

function errorText(t: ReturnType<typeof useApp>["t"], code: string | undefined): string {
  const known: Record<string, string> = t.homework.errors;
  return known[code ?? ""] ?? t.auth.errors.generic;
}
