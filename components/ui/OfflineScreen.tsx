import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Text, useThemeColor } from "@/components/Themed";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { DEFAULT_ERROR_MESSAGES } from "@/lib/errors";
import { FontSize, FontWeight, Radius, Spacing } from "@/constants/theme";

interface OfflineScreenProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}

/**
 * Full-screen fallback for offline or server-unreachable states.
 */
export function OfflineScreen({
  title = "Can't connect right now",
  message = DEFAULT_ERROR_MESSAGES.NETWORK_OFFLINE,
  onRetry,
  retryLabel = "Try again",
  retrying = false,
  secondaryActionLabel,
  onSecondaryAction,
}: OfflineScreenProps) {
  const primary = useThemeColor({}, "primary");
  const primaryMuted = useThemeColor({}, "primaryMuted");
  const textMuted = useThemeColor({}, "textMuted");

  return (
    <Screen style={styles.screen}>
      <View style={styles.content}>
        <View style={[styles.iconBadge, { backgroundColor: primaryMuted }]}>
          <Ionicons name="cloud-offline-outline" size={36} color={primary} />
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={[styles.message, { color: textMuted }]}>{message}</Text>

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
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.xl,
  },
  content: {
    alignItems: "center",
    width: "100%",
    maxWidth: 420,
  },
  iconBadge: {
    width: 72,
    height: 72,
    borderRadius: Radius.pill,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.bold as any,
    textAlign: "center",
  },
  message: {
    fontSize: FontSize.md,
    textAlign: "center",
    lineHeight: 22,
    marginTop: Spacing.sm,
  },
  actions: {
    width: "100%",
    gap: Spacing.sm,
    marginTop: Spacing.xl,
  },
});
