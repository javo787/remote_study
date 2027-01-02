import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Children, Fragment, isValidElement, useState, type ComponentProps, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { T, useColors } from "./components";

/** The pieces of a settings screen: a person's picture, titled groups of rows, and a row that drops down. */

type Icon = ComponentProps<typeof Ionicons>["name"];

/** The photo, kept on the phone once seen; without one, the person's initials. */
export function Avatar({ uri, name, size = 96 }: { uri?: string; name: string; size?: number }) {
  const c = useColors();
  const round = { width: size, height: size, borderRadius: size / 2 };
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <View style={[round, styles.avatar, { backgroundColor: c.brand }]}>
      <Text style={{ color: c.onBrand, fontSize: size * 0.36, fontWeight: "700" }}>{initials}</Text>
      {uri ? <Image source={{ uri }} style={[round, StyleSheet.absoluteFill]} contentFit="cover" cachePolicy="disk" transition={150} accessibilityLabel={name} /> : null}
    </View>
  );
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  const c = useColors();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={{ gap: 6 }}>
      {title ? (
        <View style={{ paddingHorizontal: 4 }}>
          <T size="small" tone="muted" bold>
            {title}
          </T>
        </View>
      ) : null}
      <View style={[styles.group, { backgroundColor: c.card, borderColor: c.line }]}>
        {rows.map((row, i) => (
          <Fragment key={row.key}>
            {i > 0 ? <View style={[styles.divider, { backgroundColor: c.line }]} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

interface RowProps {
  icon: Icon;
  label: string;
  value?: string;
  onPress?: () => void;
  /** What is at the end of a row that can be pressed. */
  end?: Icon | null;
  danger?: boolean;
  busy?: boolean;
}

export function Row({ icon, label, value, onPress, end = "chevron-forward", danger, busy }: RowProps) {
  const c = useColors();
  const ink = danger ? c.bad : c.ink;
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress || busy} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Ionicons name={icon} size={20} color={danger ? c.bad : c.muted} />
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
      {value !== undefined ? (
        <Text numberOfLines={1} style={[styles.value, { color: c.muted }]}>
          {value}
        </Text>
      ) : null}
      {busy ? <ActivityIndicator size="small" color={c.muted} /> : onPress && end ? <Ionicons name={end} size={18} color={c.muted} /> : null}
    </Pressable>
  );
}

/** A row that shows the chosen option and drops the others down under itself. */
export function Select<V extends string>({ icon, label, value, options, onChange }: { icon: Icon; label: string; value: V; options: Array<{ value: V; label: string }>; onChange: (value: V) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Row icon={icon} label={label} value={options.find((o) => o.value === value)?.label ?? ""} end={open ? "chevron-up" : "chevron-down"} onPress={() => setOpen(!open)} />
      {open
        ? options.map((o) => (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: o.value === value }}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              style={({ pressed }) => [styles.option, { borderColor: c.line }, pressed && styles.pressed]}
            >
              <Text style={[styles.label, { color: o.value === value ? c.brand : c.ink, fontWeight: o.value === value ? "700" : "400" }]}>{o.label}</Text>
              {o.value === value ? <Ionicons name="checkmark" size={20} color={c.brand} /> : null}
            </Pressable>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  group: { borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 48 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 10 },
  label: { flexGrow: 1, flexShrink: 1, fontSize: 15 },
  // A long label wraps before the value is cut: a phone number must be readable whole.
  value: { flexShrink: 0, maxWidth: "62%", fontSize: 15, textAlign: "right" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingLeft: 48, paddingRight: 16, borderTopWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
});
