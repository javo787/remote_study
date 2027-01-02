import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { AppProvider, useApp } from "../src/data/app";
import { Button, T, useColors } from "../src/ui/components";

function Gate() {
  const { status, retry, t, s } = useApp();
  const c = useColors();
  if (status === "loading" || status === "needsInternet") {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 32, gap: 16, backgroundColor: c.bg }}>
        {status === "loading" ? (
          <ActivityIndicator size="large" color={c.brand} />
        ) : (
          <>
            <T center>{s.firstLaunch}</T>
            <Button label={t.common.tryAgain} onPress={retry} />
          </>
        )}
      </View>
    );
  }
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: c.card }, headerTintColor: c.ink, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={status === "ready"}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="study" options={{ title: t.cards.title }} />
        <Stack.Screen name="homework/[id]" options={{ title: t.homework.title }} />
        <Stack.Screen name="edit-profile" options={{ title: s.profile.details }} />
      </Stack.Protected>
      <Stack.Protected guard={status === "signedOut"}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Root() {
  return (
    <AppProvider>
      <StatusBar style="auto" />
      <Gate />
    </AppProvider>
  );
}
