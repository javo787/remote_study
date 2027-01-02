import { router } from "expo-router";
import { SRS } from "@/lib/srs/types";
import { nextTurn } from "../../src/core/study";
import { useApp } from "../../src/data/app";
import { formatDateTime } from "../../src/shims/date";
import { Button, Card, Screen, SyncLine, T } from "../../src/ui/components";

export default function Today() {
  const { user, snapshot, library, drafts, skew, t, s } = useApp();
  const now = Date.now() + skew;
  if (!snapshot) {
    return (
      <Screen>
        <SyncLine />
        <Card>
          <T>{s.needsSync}</T>
        </Card>
      </Screen>
    );
  }

  const lesson = snapshot.schedule.find((l) => Date.parse(l.startsAt) + l.durationMin * 60_000 > now);
  const turn = library ? nextTurn(library, now) : null;
  const cards = turn ? turn.left.new + turn.left.learning + turn.left.review : 0;
  const handedIn = new Set(drafts.filter((d) => d.state === "queued").map((d) => d.assignmentId));
  const work = snapshot.assignments.filter((a) => a.canSubmit && a.status !== "submitted" && !handedIn.has(a.id));

  return (
    <Screen>
      <T size="title">{user?.name}</T>
      <SyncLine />

      <Card>
        <T size="small" tone="muted">
          {s.nextClass}
        </T>
        {lesson ? (
          <>
            <T size="heading">{lesson.title}</T>
            <T tone="muted">
              {lesson.courseTitle} · {formatDateTime(lesson.startsAt)}
            </T>
          </>
        ) : (
          <T>{s.noClasses}</T>
        )}
      </Card>

      <Card>
        <T size="heading">{s.cardsLeft.replace("{n}", String(cards))}</T>
        {turn ? (
          <T tone="muted">
            {turn.answeredToday >= SRS.streakMinAnswers
              ? t.cards.study.goalReached
              : t.cards.study.goal.replace("{n}", String(turn.answeredToday)).replace("{goal}", String(SRS.streakMinAnswers))}
          </T>
        ) : null}
        {cards > 0 ? <Button label={t.cards.student.start} onPress={() => router.push("/study")} /> : null}
      </Card>

      <T size="heading">{work.length ? s.homeworkToDo.replace("{n}", String(work.length)) : s.noHomework}</T>
      {work.slice(0, 3).map((a) => (
        <Card key={a.id} onPress={() => router.push(`/homework/${a.id}`)}>
          <T bold>{a.title}</T>
          <T size="small" tone={Date.parse(a.dueAt) < now ? "bad" : "muted"}>
            {t.homework.due.replace("{date}", formatDateTime(a.dueAt))}
          </T>
        </Card>
      ))}
    </Screen>
  );
}
