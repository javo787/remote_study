import { useState } from "react";
import { View } from "react-native";
import { LOCALE_META, LOCALES } from "@/lib/i18n";
import { ApiError } from "../../src/core/api";
import { useApp } from "../../src/data/app";
import { Button, Card, Field, Screen, SyncLine, T } from "../../src/ui/components";

export default function Profile() {
  const { me, snapshot, locale, setLocale, sync, syncing, signOut, join, t, s } = useApp();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function enterCode() {
    setBusy(true);
    setMessage(null);
    try {
      const title = await join(code);
      setCode("");
      setMessage({ ok: true, text: t.tests.student.joined.replace("{course}", title) });
    } catch (error) {
      const known: Record<string, string> = t.tests.errors;
      const text = error instanceof ApiError ? (known[error.code] ?? t.auth.errors.generic) : t.auth.errors.network;
      setMessage({ ok: false, text });
    }
    setBusy(false);
  }

  return (
    <Screen>
      <Card>
        <T size="heading">{me?.name}</T>
        <T tone="muted">{me?.email}</T>
        {snapshot?.courses.map((course) => (
          <T key={course.id}>• {course.title}</T>
        ))}
      </Card>

      <Card>
        <T size="heading">{t.tests.student.join}</T>
        <Field label={t.tests.student.joinHint} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={40} />
        {message ? <T tone={message.ok ? "ok" : "bad"}>{message.text}</T> : null}
        <Button label={t.tests.student.joinButton} onPress={() => void enterCode()} busy={busy} disabled={!code.trim()} />
      </Card>

      <Card>
        <T size="heading">{t.common.language}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {LOCALES.map((l) => (
            <Button key={l} kind={l === locale ? "main" : "plain"} label={LOCALE_META[l].native} onPress={() => setLocale(l)} />
          ))}
        </View>
      </Card>

      <Card>
        <SyncLine />
        <Button kind="plain" label={s.syncNow} onPress={() => void sync()} busy={syncing} />
      </Card>

      <Button kind="plain" label={t.common.logout} onPress={signOut} />
    </Screen>
  );
}
