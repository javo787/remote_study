"use client";

import { Mail, Phone, User } from "lucide-react";
import { useActionState } from "react";
import { useI18n } from "@/components/layout/Providers";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import type { UserDto } from "@/server/dal/dto";
import { instructorCopy, LANG_NAME } from "./instructor-copy";
import { UploadButton } from "@/features/media/UploadButton";
import { updateProfileAction } from "./actions";

export function ProfileForm({ profile, countries, showTeacherFields, emailLocked = false }: { profile: UserDto; countries: string[]; showTeacherFields: boolean; emailLocked?: boolean }) {
  const { t, locale } = useI18n();
  const c = instructorCopy[locale];
  const p = t.settings.profile;
  const [state, action] = useActionState(updateProfileAction, null);
  const failed = state && !state.ok ? state : null;
  const v = failed?.values;

  const [first = "", ...rest] = profile.name.split(" ");
  const last = rest.join(" ");
  const countryList = profile.country && !countries.includes(profile.country) ? [profile.country, ...countries] : countries;
  const fe = (key: string) => {
    const code = failed?.fieldErrors?.[key]?.[0];
    if (!code) return undefined;
    return code === "emailTaken" ? p.emailTaken : code === "invalidVideo" ? c.videoInvalid : code === "invalidYears" ? c.years : (t.auth.errors[code as keyof typeof t.auth.errors] ?? code);
  };

  return (
    <form action={action} noValidate className="space-y-6">
      <div className="flex items-center gap-4">
        <Avatar src={profile.avatar} name={profile.name} hue={profile.hue} size="xl" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-ink">{profile.name}</p>
          <p className="truncate text-sm text-muted">{profile.email}</p>
          {profile.role !== "student" && (
            <div className="mt-2">
              <UploadButton kind="avatar" />
            </div>
          )}
        </div>
      </div>

      {state?.ok && <Alert tone="ok">{p.saved}</Alert>}
      {failed && failed.error !== "invalid" && <Alert tone="bad">{t.auth.errors[failed.error as keyof typeof t.auth.errors] ?? t.auth.errors.generic}</Alert>}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={p.firstName} htmlFor="firstName" error={fe("firstName")} required>
          <Input id="firstName" name="firstName" icon={<User />} autoComplete="given-name" placeholder={p.firstNamePlaceholder} defaultValue={v?.firstName ?? first} invalid={!!fe("firstName")} />
        </Field>
        <Field label={p.lastName} htmlFor="lastName" error={fe("lastName")} required>
          <Input id="lastName" name="lastName" icon={<User />} autoComplete="family-name" placeholder={p.lastNamePlaceholder} defaultValue={v?.lastName ?? last} invalid={!!fe("lastName")} />
        </Field>
        <Field label={p.email} htmlFor="email" error={fe("email")} required>
          <Input id="email" name="email" type="email" icon={<Mail />} autoComplete="email" placeholder={p.emailPlaceholder} defaultValue={v?.email ?? profile.email} invalid={!!fe("email")} readOnly={emailLocked} className={emailLocked ? "cursor-not-allowed opacity-70" : undefined} />
        </Field>
        <Field label={p.phone} htmlFor="phone" error={fe("phone")}>
          <Input id="phone" name="phone" type="tel" icon={<Phone />} autoComplete="tel" placeholder={p.phonePlaceholder} defaultValue={v?.phone ?? profile.phone ?? ""} invalid={!!fe("phone")} />
        </Field>
        <Field label={p.country} htmlFor="country" className="sm:col-span-2">
          <Select id="country" name="country" defaultValue={v?.country ?? profile.country ?? ""}>
            <option value="">{p.selectCountry}</option>
            {countryList.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        {showTeacherFields && (
          <>
            <Field label={p.headline} htmlFor="headline" error={fe("headline")} className="sm:col-span-2">
              <Input id="headline" name="headline" placeholder={p.headlinePlaceholder} defaultValue={v?.headline ?? profile.headline ?? ""} />
            </Field>
            <Field label={p.bio} htmlFor="bio" error={fe("bio")} className="sm:col-span-2">
              <Textarea id="bio" name="bio" rows={5} placeholder={p.bioPlaceholder} defaultValue={v?.bio ?? profile.bio ?? ""} />
            </Field>
            <Field label={c.experience} htmlFor="experienceYears" error={fe("experienceYears")}>
              <Input id="experienceYears" name="experienceYears" inputMode="numeric" maxLength={2} defaultValue={v?.experienceYears ?? profile.experienceYears?.toString() ?? ""} invalid={!!fe("experienceYears")} />
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-medium text-ink">{c.langs}</legend>
              <p className="mt-0.5 text-xs text-muted">{c.langsHint}</p>
              <div className="mt-2 flex flex-wrap gap-4">
                {Object.entries(LANG_NAME).map(([code, name]) => (
                  <label key={code} className="inline-flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" name="languages" value={code} defaultChecked={(v?.languages ? v.languages.split(",") : (profile.languages ?? [])).includes(code)} className="size-4 accent-[var(--primary)]" />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label={c.video} htmlFor="introVideo" error={fe("introVideo")} hint={c.videoHint} className="sm:col-span-2">
              <Input id="introVideo" name="introVideo" type="url" placeholder="https://youtu.be/…" defaultValue={v?.introVideo ?? (profile.introVideo ? `https://youtu.be/${profile.introVideo}` : "")} invalid={!!fe("introVideo")} />
            </Field>
          </>
        )}
      </div>
      <div className="flex justify-end">
        <SubmitButton size="lg" pendingLabel={t.common.saving}>
          {t.common.save}
        </SubmitButton>
      </div>
    </form>
  );
}
