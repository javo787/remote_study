import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, View } from "react-native";
import { LOCALE_META, LOCALES } from "@/lib/i18n";
import { ApiError } from "../../src/core/api";
import { profileError, THEMES, useApp } from "../../src/data/app";
import { Button, Card, Field, Screen, SyncLine, T, useColors } from "../../src/ui/components";
import { Avatar, Row, Section, Select } from "../../src/ui/list";

type Note = { ok: boolean; text: string } | null;

export default function Profile() {
  const { user, snapshot, locale, setLocale, theme, setTheme, hasPassword, resetPassword, changePhoto, removePhoto, sync, syncing, signOut, join, siteUrl, t, s } = useApp();
  const c = useColors();
  const p = s.profile;
  const [menu, setMenu] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoNote, setPhotoNote] = useState<Note>(null);
  const [accountNote, setAccountNote] = useState<Note>(null);
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinNote, setJoinNote] = useState<Note>(null);

  async function photo(change: () => Promise<unknown>) {
    setMenu(false);
    setPhotoNote(null);
    setUploading(true);
    try {
      if ((await change()) === "denied") setPhotoNote({ ok: false, text: s.cameraDenied });
    } catch (error) {
      console.warn("[photo]", error);
      setPhotoNote({ ok: false, text: p.errors[profileError(error)] });
    }
    setUploading(false);
  }

  function askPassword() {
    if (!user) return;
    Alert.alert(p.changePassword, p.passwordAsk.replace("{email}", user.email), [
      { text: t.common.cancel, style: "cancel" },
      {
        text: p.send,
        onPress: () => void resetPassword(user.email).then((sent) => setAccountNote(sent ? { ok: true, text: p.passwordSent } : { ok: false, text: t.auth.errors.generic })),
      },
    ]);
  }

  async function enterCode() {
    setJoining(true);
    setJoinNote(null);
    try {
      const title = await join(code);
      setCode("");
      setJoinNote({ ok: true, text: t.tests.student.joined.replace("{course}", title) });
    } catch (error) {
      const known: Record<string, string> = t.tests.errors;
      const text = error instanceof ApiError ? (known[error.code] ?? t.auth.errors.generic) : t.auth.errors.network;
      setJoinNote({ ok: false, text });
    }
    setJoining(false);
  }

  const edit = () => router.push("/edit-profile");

  return (
    <Screen>
      <View style={{ alignItems: "center", gap: 4, paddingVertical: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={p.changePhoto} disabled={uploading} onPress={() => setMenu(!menu)}>
          <Avatar uri={user?.avatar} name={user?.name ?? ""} />
          <View style={{ position: "absolute", right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: c.bg, backgroundColor: c.card, alignItems: "center", justifyContent: "center" }}>
            {uploading ? <ActivityIndicator size="small" color={c.brand} /> : <Ionicons name="camera" size={16} color={c.ink} />}
          </View>
        </Pressable>
        <View style={{ marginTop: 8 }}>
          <T size="title" center>
            {user?.name}
          </T>
        </View>
        <T tone="muted" center>
          {user?.email}
        </T>
        {photoNote ? (
          <T size="small" tone={photoNote.ok ? "ok" : "bad"} center>
            {photoNote.text}
          </T>
        ) : null}
      </View>

      {menu ? (
        <Section>
          <Row key="camera" icon="camera-outline" label={s.takePhoto} end={null} onPress={() => void photo(() => changePhoto("camera"))} />
          <Row key="gallery" icon="images-outline" label={s.fromGallery} end={null} onPress={() => void photo(() => changePhoto("library"))} />
          {user?.avatar ? <Row key="remove" icon="trash-outline" label={p.removePhoto} danger end={null} onPress={() => void photo(removePhoto)} /> : null}
        </Section>
      ) : null}

      <Section title={p.details}>
        <Row key="name" icon="person-outline" label={p.name} value={user?.name ?? ""} onPress={edit} />
        <Row key="phone" icon="call-outline" label={t.settings.profile.phone} value={user?.phone ?? p.notSet} onPress={edit} />
      </Section>

      {snapshot?.courses.length ? (
        <Section title={p.courses}>
          {snapshot.courses.map((course) => (
            <Row key={course.id} icon="school-outline" label={course.title} />
          ))}
        </Section>
      ) : snapshot ? (
        // The code field is for a student who is on no course yet.
        <Card>
          <T size="heading">{t.tests.student.join}</T>
          <Field label={t.tests.student.joinHint} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={40} />
          {joinNote ? <T tone={joinNote.ok ? "ok" : "bad"}>{joinNote.text}</T> : null}
          <Button label={t.tests.student.joinButton} onPress={() => void enterCode()} busy={joining} disabled={!code.trim()} />
        </Card>
      ) : null}
      {joinNote?.ok && snapshot?.courses.length ? <T tone="ok">{joinNote.text}</T> : null}

      <Section title={p.settings}>
        <Select key="language" icon="language-outline" label={t.common.language} value={locale} options={LOCALES.map((l) => ({ value: l, label: LOCALE_META[l].native }))} onChange={setLocale} />
        <Select key="theme" icon="contrast-outline" label={p.theme} value={theme} options={THEMES.map((value) => ({ value, label: p.themes[value] }))} onChange={setTheme} />
      </Section>

      <Section title={p.account}>
        {hasPassword ? <Row key="password" icon="key-outline" label={p.changePassword} onPress={askPassword} /> : null}
        <Row key="site" icon="globe-outline" label={p.openSite} end="open-outline" onPress={() => void Linking.openURL(`${siteUrl}/${locale}/dashboard`)} />
      </Section>
      {accountNote ? (
        <T size="small" tone={accountNote.ok ? "ok" : "bad"}>
          {accountNote.text}
        </T>
      ) : null}

      <Section title={p.data}>
        <Row key="sync" icon="sync-outline" label={s.syncNow} busy={syncing} end={null} onPress={() => void sync()} />
      </Section>
      <View style={{ paddingHorizontal: 4 }}>
        <SyncLine />
      </View>

      <Section>
        <Row key="logout" icon="log-out-outline" label={t.common.logout} danger end={null} onPress={signOut} />
      </Section>
      <T size="small" tone="muted" center>
        Anvil Academy · {p.version.replace("{v}", Constants.expoConfig?.version ?? "")}
      </T>
    </Screen>
  );
}
