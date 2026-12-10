import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Text, useThemeColor } from "@/components/Themed";
import { FontSize, FontWeight, Radius, Spacing } from "@/constants/theme";

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Compact inline error banner for forms and non-blocking action failures.
 */
export function ErrorBanner({
  message,
  onRetry,
  retryLabel = "Retry",
  onDismiss,
  style,
}: ErrorBannerProps) {
  const danger = useThemeColor({}, "danger");
  const dangerMuted = useThemeColor({}, "dangerMuted");

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.container,
        { backgroundColor: dangerMuted, borderColor: danger },
        style,
      ]}>
      <Ionicons name="alert-circle-outline" size={18} color={danger} style={styles.icon} />
      <Text style={[styles.message, { color: danger }]}>{message}</Text>
      {onRetry && (
        <Pressable onPress={onRetry} hitSlop={8} style={styles.action}>
          <Text style={[styles.retryLabel, { color: danger }]}>{retryLabel}</Text>
        </Pressable>
      )}
      {onDismiss && (
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityLabel="Dismiss error"
          style={styles.dismiss}>
          <Ionicons name="close" size={16} color={danger} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.md,
  },
  icon: {
    marginRight: Spacing.sm,
  },
  message: {
    flex: 1,
    fontSize: FontSize.sm,
    lineHeight: 20,
  },
  action: {
    marginLeft: Spacing.sm,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.xs,
  },
  retryLabel: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold as any,
  },
  dismiss: {
    marginLeft: Spacing.xs,
    padding: Spacing.xs,
  },
});
