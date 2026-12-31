import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useState } from "react";
import { Image, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "../src/data/app";
import { appleAvailable, google } from "../src/data/social";
import { Button, Field, Screen, T, useColors } from "../src/ui/components";

export default function SignIn() {
  const { signIn, signInWith, resetPassword, signInError, t, s } = useApp();
  const c = useColors();
  const dark = useColorScheme() === "dark";
  const [apple, setApple] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function enter() {
    setNote("");
    setBusy(true);
    await signIn(email, password);
    setBusy(false);
  }

  useEffect(() => {
    void appleAvailable().then(setApple);
  }, []);

  async function enterWith(provider: "google" | "apple") {
    if (busy) return;
    setNote("");
    setBusy(true);
    await signInWith(provider);
    setBusy(false);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen pull={false}>
        <View style={{ alignItems: "center", gap: 12, paddingVertical: 24 }}>
          <Image source={require("../assets/splash-icon.png")} style={{ width: 88, height: 88 }} />
          <T size="title">Anvil Academy</T>
          <T tone="muted" center>
            {s.signInHint}
          </T>
        </View>
        <Field label={t.auth.login.email} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
        <Field label={t.auth.login.password} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={() => void enter()} />
        {signInError ? <T tone="bad">{s.signInErrors[signInError]}</T> : null}
        {note ? <T tone="muted">{note}</T> : null}
        <Button label={t.auth.login.submit} onPress={() => void enter()} busy={busy} disabled={!email || !password} />
        {google || apple ? (
          <View style={{ gap: 12, alignItems: "center" }}>
            <T tone="muted">{t.auth.social.or}</T>
            {apple ? (
              // Apple's own button: its rules allow no other look.
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={12}
                style={{ alignSelf: "stretch", height: 48 }}
                onPress={() => void enterWith("apple")}
              />
            ) : null}
            {google ? (
              <google.GoogleSigninButton
                size={google.GoogleSigninButton.Size.Wide}
                color={dark ? google.GoogleSigninButton.Color.Dark : google.GoogleSigninButton.Color.Light}
                disabled={busy}
                onPress={() => void enterWith("google")}
              />
            ) : null}
          </View>
        ) : null}
        <Button
          kind="plain"
          label={t.auth.login.forgot}
          onPress={() => {
            if (!email) return setNote(s.enterEmail);
            void resetPassword(email).then((sent) => setNote(sent ? s.resetSent : ""));
          }}
        />
      </Screen>
    </SafeAreaView>
  );
}
