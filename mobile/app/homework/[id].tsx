import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Image, View } from "react-native";
import { MAX_WORK_PHOTOS } from "@/lib/media";
import type { MobileAssignment } from "@/lib/mobile";
import type { Draft, Photo } from "../../src/core/homework";
import { keys } from "../../src/core/storage";
import { useApp } from "../../src/data/app";
import { files, pickPhotos } from "../../src/data/files";
import { formatDateTime } from "../../src/shims/date";
import { Button, Card, Field, Screen, SyncLine, T } from "../../src/ui/components";

export default function Assignment() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { snapshot, t } = useApp();
  const work = snapshot?.assignments.find((a) => a.id === id);
  if (!work) {
    return (
      <Screen>
        <T>{t.homework.errors.notFound}</T>
      </Screen>
    );
  }
  // A new form once the server has the work: it then shows what was actually received.
  return <Work key={`${work.id}:${work.submittedAt ?? ""}`} work={work} />;
}

function Work({ work }: { work: MobileAssignment }) {
  const { me, storage, drafts, refresh, sync, t, s } = useApp();
  const saved = drafts.find((d) => d.assignmentId === work.id);
  const [form, setForm] = useState(() => ({
    answer: saved?.answer ?? work.answer ?? "",
    link: saved?.link ?? work.link ?? "",
    photos: saved?.photos ?? work.images.map((url): Photo => ({ url })),
  }));
  const latest = useRef(form);
  const [problem, setProblem] = useState("");
  const errors: Record<string, string> = t.homework.errors;

  async function save(next: typeof form, state: Draft["state"]) {
    if (!storage || !me) return;
    const draft: Draft = { assignmentId: work.id, ...next, state, savedAt: Date.now() };
    await storage.write(keys.draft(me.id, work.id), draft);
    await refresh();
  }

  /** Every change is kept at once: a closed app loses nothing. */
  function change(patch: Partial<typeof form>) {
    latest.current = { ...latest.current, ...patch };
    setForm(latest.current);
    setProblem("");
    void save(latest.current, "draft");
  }

  async function add(from: "camera" | "library") {
    const room = MAX_WORK_PHOTOS - latest.current.photos.length;
    const picked = await pickPhotos(from, room).catch(() => null);
    if (picked === "denied") return setProblem(s.cameraDenied);
    if (!picked) return setProblem(t.auth.errors.generic);
    if (picked.length) change({ photos: [...latest.current.photos, ...picked.map((local) => ({ local }))].slice(0, MAX_WORK_PHOTOS) });
  }

  function remove(photo: Photo) {
    if (photo.local) files.discard(photo.local);
    change({ photos: latest.current.photos.filter((p) => p !== photo) });
  }

  async function handIn() {
    const { answer, link, photos } = latest.current;
    if (!answer.trim() && !link.trim() && !photos.length) return setProblem(errors.empty!);
    if (link.trim() && !/^https:\/\/\S+\.\S+/.test(link.trim())) return setProblem(errors.invalidLink!);
    await save(latest.current, "queued");
    await sync();
  }

  function confirm() {
    Alert.alert(t.homework.turnIn, work.title, [{ text: t.common.cancel, style: "cancel" }, { text: t.homework.turnIn, onPress: () => void handIn() }]);
  }

  return (
    <Screen>
      <T size="title">{work.title}</T>
      <T tone="muted">
        {work.courseTitle} · {t.homework.due.replace("{date}", formatDateTime(work.dueAt))} · {t.homework.outOf.replace("{n}", String(work.maxScore))}
      </T>
      <T bold>
        {t.homework.status[work.status]}
        {work.late ? ` · ${t.homework.late}` : ""}
        {work.score !== undefined ? ` · ${work.score} / ${work.maxScore}` : ""}
      </T>
      {work.feedback ? (
        <Card>
          <T size="small" tone="muted">
            {t.homework.teacherComment}
          </T>
          <T>{work.feedback}</T>
        </Card>
      ) : null}
      <SyncLine />
      {saved ? (
        <T tone={saved.state === "failed" ? "bad" : "brand"}>{saved.state === "queued" ? s.queued : saved.state === "failed" ? (errors[saved.error ?? ""] ?? t.auth.errors.generic) : s.draftSaved}</T>
      ) : null}

      {!work.canSubmit ? (
        <>
          <T tone="muted">{work.status === "graded" ? t.homework.gradedNote : t.homework.closedNote}</T>
          {work.answer ? <T>{work.answer}</T> : null}
          {work.images.map((uri) => (
            <Image key={uri} source={{ uri }} style={{ width: "100%", aspectRatio: 1, borderRadius: 12 }} resizeMode="contain" />
          ))}
        </>
      ) : (
        <>
          <Field label={t.homework.answer} value={form.answer} onChangeText={(answer) => change({ answer })} multiline maxLength={5000} />
          <T size="small" bold>
            {t.homework.photos}
          </T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {form.photos.map((photo, i) => (
              <View key={photo.local ?? photo.url ?? i} style={{ width: 104, gap: 4 }}>
                <Image source={{ uri: photo.local ?? photo.url }} style={{ width: 104, height: 104, borderRadius: 12 }} />
                <Button kind="plain" label={t.homework.removePhoto} onPress={() => remove(photo)} />
              </View>
            ))}
          </View>
          {form.photos.length < MAX_WORK_PHOTOS ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button kind="plain" label={s.takePhoto} onPress={() => void add("camera")} />
              </View>
              <View style={{ flex: 1 }}>
                <Button kind="plain" label={s.fromGallery} onPress={() => void add("library")} />
              </View>
            </View>
          ) : null}
          <Field label={t.homework.link} value={form.link} onChangeText={(link) => change({ link })} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://" maxLength={500} />
          {problem ? <T tone="bad">{problem}</T> : null}
          <Button label={work.submittedAt ? t.homework.turnInAgain : t.homework.turnIn} onPress={confirm} disabled={saved?.state === "queued"} />
        </>
      )}
    </Screen>
  );
}
