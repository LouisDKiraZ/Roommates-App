import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { Text, useThemeColor } from "@/components/Themed";
import { FontSize, Spacing } from "@/constants/theme";

interface LoadingStateProps {
  label?: string;
  size?: "small" | "large";
  style?: StyleProp<ViewStyle>;
}

/**
 * Reusable inline or full-area loading indicator respecting the active theme.
 */
export function LoadingState({
  label,
  size = "large",
  style,
}: LoadingStateProps) {
  const primary = useThemeColor({}, "primary");
  const textMuted = useThemeColor({}, "textMuted");

  return (
    <View style={[styles.container, style]} accessibilityRole="progressbar">
      <ActivityIndicator color={primary} size={size} />
      {label ? (
        <Text style={[styles.label, { color: textMuted }]}>{label}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.lg,
  },
  label: {
    marginTop: Spacing.md,
    fontSize: FontSize.sm,
    textAlign: "center",
  },
});
