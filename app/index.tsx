import { StyleSheet } from "react-native";
import { Redirect } from "expo-router";

import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingState } from "@/components/ui/LoadingState";
import { OfflineScreen } from "@/components/ui/OfflineScreen";
import { Screen } from "@/components/ui/Screen";
import { Spacing } from "@/constants/theme";
import { useAppState } from "@/context/AppStateContext";
import { isConnectivityError } from "@/lib/errors";

// Entry point: sends the user to the right place based on real auth /
// apartment state, or renders a recoverable state if bootstrap fails.
// See context/AppStateContext.tsx.
export default function Index() {
  const { isLoading, bootstrapError, retryBootstrap, currentUser, apartment } = useAppState();

  if (isLoading) {
    return (
      <Screen style={styles.centered}>
        <LoadingState label="Loading Roomly..." />
      </Screen>
    );
  }

  if (bootstrapError) {
    if (isConnectivityError(bootstrapError)) {
      return (
        <OfflineScreen
          message={bootstrapError.message}
          onRetry={retryBootstrap}
          retrying={isLoading}
        />
      );
    }

    return (
      <Screen style={styles.centered}>
        <ErrorState
          title="Couldn't load Roomly"
          message={bootstrapError.message}
          onRetry={bootstrapError.retryable ? retryBootstrap : undefined}
          retrying={isLoading}
        />
      </Screen>
    );
  }

  if (!currentUser) return <Redirect href="/(auth)/welcome" />;
  if (!apartment) return <Redirect href="/onboarding/apartment" />;
  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.xl,
  },
});
