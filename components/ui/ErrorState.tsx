import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Text, useThemeColor } from "@/components/Themed";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FontSize, FontWeight, Radius, Spacing } from "@/constants/theme";

interface ErrorStateProps {
  title?: string;
  message: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Recoverable error card with icon, message, and optional Retry / secondary actions.
 */
export function ErrorState({
  title = "Something went wrong",
  message,
  icon = "alert-circle-outline",
  onRetry,
  retryLabel = "Try again",
  retrying = false,
  secondaryActionLabel,
  onSecondaryAction,
  style,
}: ErrorStateProps) {
  const danger = useThemeColor({}, "danger");
  const dangerMuted = useThemeColor({}, "dangerMuted");
  const textMuted = useThemeColor({}, "textMuted");

  return (
    <Card style={[styles.card, style]}>
      <View style={[styles.iconBadge, { backgroundColor: dangerMuted }]}>
        <Ionicons name={icon} size={28} color={danger} />
      </View>

      <Text style={styles.title}>{title}</Text>
      <Text style={[styles.message, { color: textMuted }]}>{message}</Text>

      {(onRetry || (secondaryActionLabel && onSecondaryAction)) && (
        <View style={styles.actions}>
          {onRetry && (
            <Button
              label={retrying ? "Retrying..." : retryLabel}
              icon="refresh-outline"
              onPress={onRetry}
              disabled={retrying}
            />
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <Button
              label={secondaryActionLabel}
              variant="ghost"
              onPress={onSecondaryAction}
              disabled={retrying}
            />
          )}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    width: "100%",
    maxWidth: 420,
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: Radius.pill,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.md,
  },
  title: {
    fontSize: FontSize.lg,
    fontWeight: FontWeight.semibold as any,
    textAlign: "center",
  },
  message: {
    fontSize: FontSize.sm,
    textAlign: "center",
    lineHeight: 20,
    marginTop: Spacing.xs,
  },
  actions: {
    width: "100%",
    gap: Spacing.sm,
    marginTop: Spacing.lg,
  },
});
