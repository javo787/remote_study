import { type ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "../data/app";

/** The site's colours: the orange accent on a quiet background. */
const light = { bg: "#f7f8fb", card: "#ffffff", ink: "#151823", muted: "#5b6275", line: "#e3e6ee", brand: "#ff8a00", onBrand: "#1a1204", bad: "#c0352b", ok: "#1d7a46", info: "#2563c9" };
const dark: typeof light = { bg: "#0f1117", card: "#181b24", ink: "#f1f2f6", muted: "#a2a8b8", line: "#2b2f3c", brand: "#ff8a00", onBrand: "#1a1204", bad: "#ff7a6e", ok: "#56c98a", info: "#76a9ff" };

export const useColors = () => (useColorScheme() === "dark" ? dark : light);

/** A scrolling screen; pulling it down syncs. A footer stays at the bottom, under the thumb, while the rest scrolls. */
export function Screen({ children, pull = true, footer }: { children: ReactNode; pull?: boolean; footer?: ReactNode }) {
  const c = useColors();
  const { sync, syncing } = useApp();
  const body = (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={pull ? <RefreshControl refreshing={syncing} onRefresh={() => void sync()} tintColor={c.brand} /> : undefined}
    >
      {children}
    </ScrollView>
  );
  if (!footer) return body;
  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: c.bg }}>
      {body}
      <View style={styles.footer}>{footer}</View>
    </SafeAreaView>
  );
}

export function Card({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  const c = useColors();
  const style = [styles.card, { backgroundColor: c.card, borderColor: c.line }];
  if (!onPress) return <View style={style}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...style, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

type Tone = "ink" | "muted" | "bad" | "ok" | "brand";
const sizes = { title: 22, heading: 17, body: 15, small: 13, card: 26 } as const;

export function T({ children, size = "body", tone = "ink", bold, center }: { children: ReactNode; size?: keyof typeof sizes; tone?: Tone; bold?: boolean; center?: boolean }) {
  const c = useColors();
  const heavy = bold || size === "title" || size === "heading";
  return <Text style={{ color: c[tone], fontSize: sizes[size], lineHeight: sizes[size] * 1.4, fontWeight: heavy ? "700" : "400", textAlign: center ? "center" : "auto" }}>{children}</Text>;
}

export function Button({ label, onPress, kind = "main", disabled, busy, note, color }: { label: string; onPress: () => void; kind?: "main" | "plain"; disabled?: boolean; busy?: boolean; note?: string; color?: string }) {
  const c = useColors();
  const main = kind === "main";
  const ink = color ?? (main ? c.onBrand : c.ink);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: main ? c.brand : c.card, borderColor: color ?? (main ? c.brand : c.line) }, (pressed || disabled) && styles.pressed]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <>
          <Text style={[styles.buttonText, { color: ink }]}>{label}</Text>
          {note ? <Text style={{ color: c.muted, fontSize: 12 }}>{note}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, ...input }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T size="small" bold>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...input}
        style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.card }, input.multiline && styles.area]}
      />
    </View>
  );
}

/** Whether what the student did has reached the server. */
export function SyncLine() {
  const { syncing, offline, failed, pendingAnswers, drafts, s } = useApp();
  const waiting = pendingAnswers + drafts.filter((d) => d.state === "queued").length;
  const text = syncing ? s.syncing : offline ? s.offline : failed ? s.failed : waiting ? undefined : s.allSent;
  return (
    <View>
      {text ? (
        <T size="small" tone={failed ? "bad" : "muted"}>
          {text}
        </T>
      ) : null}
      {waiting && !syncing ? (
        <T size="small" tone="muted">
          {s.waiting.replace("{n}", String(waiting))}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 12, paddingBottom: 40 },
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  button: { minHeight: 48, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 6 },
  buttonText: { fontSize: 15, fontWeight: "700", textAlign: "center" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minHeight: 46 },
  area: { minHeight: 130, textAlignVertical: "top" },
  pressed: { opacity: 0.6 },
});
