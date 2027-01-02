import { router } from "expo-router";
import { useState } from "react";
import { profileError, useApp } from "../src/data/app";
import { Button, Field, Screen, T } from "../src/ui/components";

/** Name and phone, as on the site's profile page. Saving needs a connection. */
export default function EditProfile() {
  const { user, saveDetails, t, s } = useApp();
  const [first, ...rest] = (user?.name ?? "").split(" ");
  const [start] = useState({ first: first ?? "", last: rest.join(" "), phone: user?.phone ?? "" });
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const short = (value: string) => value.trim().length < 2;

  async function save() {
    setTried(true);
    setError("");
    // Only what was touched is sent, so nothing this phone has not heard of yet is wiped.
    const renamed = form.first !== start.first || form.last !== start.last;
    const change = {
      ...(renamed ? { name: `${form.first.trim()} ${form.last.trim()}` } : {}),
      ...(form.phone !== start.phone ? { phone: form.phone.trim() } : {}),
    };
    if (renamed && (short(form.first) || short(form.last))) return;
    if (!Object.keys(change).length) return router.back();
    setBusy(true);
    try {
      await saveDetails(change);
      router.back();
    } catch (e) {
      console.warn("[profile]", e);
      setError(s.profile.errors[profileError(e)]);
      setBusy(false);
    }
  }

  const renamed = form.first !== start.first || form.last !== start.last;
  const wrong = (value: string) => (tried && renamed && short(value) ? <T size="small" tone="bad">{t.auth.errors.nameShort}</T> : null);

  return (
    <Screen pull={false}>
      <Field label={t.settings.profile.firstName} value={form.first} onChangeText={(v) => setForm({ ...form, first: v })} autoComplete="given-name" maxLength={60} />
      {wrong(form.first)}
      <Field label={t.settings.profile.lastName} value={form.last} onChangeText={(v) => setForm({ ...form, last: v })} autoComplete="family-name" maxLength={60} />
      {wrong(form.last)}
      <Field label={t.settings.profile.phone} value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" autoComplete="tel" maxLength={40} />
      {error ? <T tone="bad">{error}</T> : null}
      <Button label={t.common.save} onPress={() => void save()} busy={busy} />
    </Screen>
  );
}
