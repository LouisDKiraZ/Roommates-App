import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

import { Text, useThemeColor } from "@/components/Themed";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Screen } from "@/components/ui/Screen";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useAppState } from "@/context/AppStateContext";
import { useWallpaper, VIBRANT_PRESETS, DARK_PRESETS } from "@/context/WallpaperContext";
import { toAppError } from "@/lib/errors";
import {
  formatRequestTimestamp,
  getRequesterAvatarColor,
  getRequesterInitials,
} from "@/lib/joinRequests";
import { Accent, FontSize, FontWeight, Radius, Spacing } from "@/constants/theme";
import type { IncomingJoinRequest } from "@/types";

type RespondingState = { id: string; action: "accept" | "reject" } | null;
type FeedbackState = { type: "accepted" | "rejected"; message: string } | null;

export default function ApartmentScreen() {
  const {
    apartment,
    currentUser,
    logout,
    incomingJoinRequests,
    respondToJoinRequest,
    refreshApartmentData,
  } = useAppState();
  const { wallpaper, setPreset, pickImageFromGallery, resetToDefault } = useWallpaper();
  const textMuted = useThemeColor({}, "textMuted");
  const border = useThemeColor({}, "border");
  const primary = useThemeColor({}, "primary");
  const primaryMuted = useThemeColor({}, "primaryMuted");
  const cardBg = useThemeColor({}, "card");
  const danger = useThemeColor({}, "danger");
  const dangerMuted = useThemeColor({}, "dangerMuted");

  const [responding, setResponding] = useState<RespondingState>(null);
  const respondingRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = useCallback((next: NonNullable<FeedbackState>) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setFeedback(next);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback(null);
    }, 5000);
  }, []);

  const refreshRef = useRef(refreshApartmentData);
  useEffect(() => {
    refreshRef.current = refreshApartmentData;
  }, [refreshApartmentData]);
  const userId = currentUser?.id ?? null;
  const apartmentId = apartment?.id ?? null;

  // Silently check for new join requests / roommates whenever this tab gains focus
  // so owners see new requests without push notifications.
  useFocusEffect(
    useCallback(() => {
      if (!userId || !apartmentId || respondingRef.current) return;
      void refreshRef.current().catch(() => {
        // Keep silent on background focus refresh; manual refresh surfaces errors explicitly.
      });
    }, [apartmentId, userId])
  );

  if (!apartment || !currentUser) return null;

  const isOwner = apartment.ownerId === currentUser.id;
  const pendingCount = incomingJoinRequests.length;

  async function handleRefresh() {
    if (refreshing || respondingRef.current) return;
    setRefreshing(true);
    setRequestError(null);
    try {
      await refreshApartmentData();
    } catch (err) {
      setRequestError(
        toAppError(err, "Couldn't refresh apartment requests. Please try again.").message
      );
    } finally {
      setRefreshing(false);
    }
  }

  async function handleShareInvite() {
    if (!apartment) return;
    const message = `Join "${apartment.name}" on Roomly! Use invite code: ${apartment.inviteCode}`;
    try {
      await Share.share({ message });
      return;
    } catch {
      // react-native-web's Share isn't backed by a real browser API — fall
      // through to a clipboard copy below.
    }

    try {
      const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
      if (!clipboard) throw new Error("Clipboard unavailable");
      await clipboard.writeText(message);
      Alert.alert("Copied!", "Invite message copied to your clipboard.");
    } catch {
      // Clipboard access can also be denied (permissions, non-secure
      // context, etc.) — last resort is just showing the code to copy by hand.
      Alert.alert("Invite code", apartment.inviteCode);
    }
  }

  async function handleLogout() {
    try {
      await logout();
      router.replace("/(auth)/welcome");
    } catch (err) {
      Alert.alert("Couldn't log out", toAppError(err, "Couldn't log you out.").message);
    }
  }

  async function handleRespond(request: IncomingJoinRequest, accept: boolean) {
    if (respondingRef.current || !apartment) return;
    respondingRef.current = true;
    setResponding({ id: request.id, action: accept ? "accept" : "reject" });
    setRequestError(null);

    try {
      await respondToJoinRequest(request.id, accept);
      showFeedback(
        accept
          ? {
              type: "accepted",
              message: `${request.requesterName} joined ${apartment.name}.`,
            }
          : {
              type: "rejected",
              message: `Declined ${request.requesterName}'s join request.`,
            }
      );
    } catch (err) {
      const appErr = toAppError(err, "Couldn't update that join request.");
      setRequestError(appErr.message);
      Alert.alert("Couldn't update request", appErr.message);
    } finally {
      respondingRef.current = false;
      setResponding(null);
    }
  }

  return (
    <Screen edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={primary}
            colors={[primary]}
          />
        }>
        <ScreenHeader
          title="Apartment"
          subtitle={apartment.name}
          logo={require("@/assets/logo.jpg")}
        />

        <View style={styles.section}>
          <Card>
            <View style={styles.row}>
              <Ionicons name="location-outline" size={18} color={textMuted} />
              <Text style={{ color: textMuted, marginLeft: Spacing.sm, flex: 1 }}>
                {apartment.address}
              </Text>
              <Pressable onPress={() => Alert.alert("Edit apartment", "Not implemented yet.")}>
                <Text style={styles.editLink}>Edit</Text>
              </Pressable>
            </View>
          </Card>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Invite roommates</Text>
          <Card>
            <Text style={{ color: textMuted, fontSize: FontSize.sm }}>Invite code</Text>
            <Text style={styles.inviteCode}>{apartment.inviteCode}</Text>
            <Button label="Share invite" icon="share-outline" onPress={handleShareInvite} />
          </Card>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleInline]}>
              Roommates ({apartment.roommates.length})
            </Text>
            {!isOwner && (
              <Pressable
                onPress={handleRefresh}
                disabled={refreshing}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Refresh roommates"
                style={[styles.iconButton, refreshing && styles.disabledControl]}>
                {refreshing ? (
                  <ActivityIndicator size="small" color={primary} />
                ) : (
                  <Ionicons name="refresh-outline" size={18} color={textMuted} />
                )}
              </Pressable>
            )}
          </View>

          <Card style={styles.listCard}>
            {apartment.roommates.map((roommate, i) => (
              <View
                key={roommate.id}
                style={[styles.roommateRow, i > 0 && { borderTopWidth: 1, borderTopColor: border }]}>
                <Avatar initials={roommate.initials} color={roommate.avatarColor} size={38} />
                <Text style={styles.roommateName}>{roommate.name}</Text>
                {roommate.id === apartment.ownerId && <Chip label="Owner" color={Accent.expenses} />}
                {roommate.id === currentUser.id && <Chip label="You" color={Accent.calendar} />}
              </View>
            ))}
          </Card>

          {isOwner && (
            <Card
              style={[
                styles.pendingPanel,
                pendingCount > 0 && { borderColor: `${primary}66` },
              ]}>
              <View style={[styles.pendingHeader, { borderBottomColor: border }]}>
                <View style={styles.pendingHeaderLeft}>
                  <Ionicons
                    name="person-add-outline"
                    size={18}
                    color={pendingCount > 0 ? primary : textMuted}
                  />
                  <Text style={styles.pendingHeaderTitle}>
                    Pending Requests ({pendingCount})
                  </Text>
                  {pendingCount > 0 && (
                    <View style={[styles.countBadge, { backgroundColor: primary }]}>
                      <Text style={styles.countBadgeText}>{pendingCount}</Text>
                    </View>
                  )}
                </View>

                <Pressable
                  onPress={handleRefresh}
                  disabled={refreshing || !!responding}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Refresh pending join requests"
                  style={[
                    styles.refreshButton,
                    { backgroundColor: primaryMuted },
                    (refreshing || !!responding) && styles.disabledControl,
                  ]}>
                  {refreshing ? (
                    <ActivityIndicator size="small" color={primary} />
                  ) : (
                    <Ionicons name="refresh-outline" size={16} color={primary} />
                  )}
                </Pressable>
              </View>

              {feedback && (
                <View
                  accessibilityRole="alert"
                  style={[
                    styles.feedbackBanner,
                    {
                      backgroundColor:
                        feedback.type === "accepted" ? `${Accent.success}1F` : primaryMuted,
                      borderColor:
                        feedback.type === "accepted" ? `${Accent.success}66` : border,
                    },
                  ]}>
                  <Ionicons
                    name={
                      feedback.type === "accepted"
                        ? "checkmark-circle-outline"
                        : "information-circle-outline"
                    }
                    size={18}
                    color={feedback.type === "accepted" ? Accent.success : primary}
                  />
                  <Text
                    style={[
                      styles.feedbackText,
                      { color: feedback.type === "accepted" ? Accent.success : textMuted },
                    ]}>
                    {feedback.message}
                  </Text>
                  <Pressable
                    onPress={() => setFeedback(null)}
                    hitSlop={8}
                    accessibilityLabel="Dismiss notification">
                    <Ionicons name="close" size={16} color={textMuted} />
                  </Pressable>
                </View>
              )}

              {requestError && (
                <View style={styles.panelBannerWrap}>
                  <ErrorBanner
                    message={requestError}
                    onRetry={handleRefresh}
                    onDismiss={() => setRequestError(null)}
                    style={{ marginBottom: 0 }}
                  />
                </View>
              )}

              {pendingCount === 0 ? (
                <View style={styles.emptyRequests}>
                  <Ionicons name="mail-open-outline" size={20} color={textMuted} />
                  <View style={styles.emptyRequestsText}>
                    <Text style={styles.emptyRequestsTitle}>No pending join requests</Text>
                    <Text style={[styles.emptyRequestsHint, { color: textMuted }]}>
                      Pull down or tap refresh to check for new requests.
                    </Text>
                  </View>
                </View>
              ) : (
                incomingJoinRequests.map((request, i) => {
                  const isRowBusy = responding?.id === request.id;
                  const isAnyBusy = !!responding;
                  const isAccepting = isRowBusy && responding?.action === "accept";
                  const isRejecting = isRowBusy && responding?.action === "reject";
                  const initials = getRequesterInitials(
                    request.requesterName,
                    request.requesterInitials
                  );
                  const avatarColor = getRequesterAvatarColor(
                    request.requesterId,
                    request.requesterAvatarColor
                  );

                  return (
                    <View
                      key={request.id}
                      style={[
                        styles.requestItem,
                        i > 0 && { borderTopWidth: 1, borderTopColor: border },
                      ]}>
                      <View style={styles.requestInfoRow}>
                        <Avatar initials={initials} color={avatarColor} size={40} />
                        <View style={styles.requestMeta}>
                          <Text style={styles.resultName} numberOfLines={1}>
                            {request.requesterName}
                          </Text>
                          <Text
                            style={[styles.requestUsername, { color: textMuted }]}
                            numberOfLines={1}>
                            @{request.requesterUsername}
                          </Text>
                          <View style={styles.requestTimeRow}>
                            <Ionicons name="time-outline" size={12} color={textMuted} />
                            <Text style={[styles.requestTime, { color: textMuted }]}>
                              Requested {formatRequestTimestamp(request.createdAt)}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View style={styles.requestActions}>
                        <Pressable
                          onPress={() => handleRespond(request, false)}
                          disabled={isAnyBusy}
                          accessibilityRole="button"
                          accessibilityLabel={`Reject ${request.requesterName}`}
                          style={[
                            styles.rejectButton,
                            { backgroundColor: dangerMuted, borderColor: `${danger}55` },
                            isAnyBusy && styles.disabledControl,
                          ]}>
                          {isRejecting ? (
                            <ActivityIndicator size="small" color={danger} />
                          ) : (
                            <>
                              <Ionicons name="close-outline" size={16} color={danger} />
                              <Text style={[styles.rejectButtonLabel, { color: danger }]}>
                                Reject
                              </Text>
                            </>
                          )}
                        </Pressable>

                        <Pressable
                          onPress={() => handleRespond(request, true)}
                          disabled={isAnyBusy}
                          accessibilityRole="button"
                          accessibilityLabel={`Accept ${request.requesterName}`}
                          style={[
                            styles.acceptButton,
                            isAnyBusy && styles.disabledControl,
                          ]}>
                          {isAccepting ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <>
                              <Ionicons name="checkmark-outline" size={16} color="#FFFFFF" />
                              <Text style={styles.acceptButtonLabel}>Accept</Text>
                            </>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </Card>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Appearance & Wallpaper</Text>
          <Card style={styles.appearanceCard}>
            <View style={styles.appearanceHeader}>
              <View style={styles.appearanceTitleRow}>
                <Ionicons name="color-palette-outline" size={20} color={primary} />
                <Text style={styles.appearanceTitle}>Tab Wallpaper</Text>
              </View>
              {wallpaper.type !== "default" && (
                <Pressable onPress={resetToDefault} style={styles.resetButton}>
                  <Text style={[styles.resetText, { color: primary }]}>Reset to default</Text>
                </Pressable>
              )}
            </View>

            <Text style={[styles.appearanceDesc, { color: textMuted }]}>
              Customize the background across your apartment tabs with built-in dark gradients or a photo from your gallery.
            </Text>

            <Text style={[styles.subLabel, { color: textMuted }]}>VIBRANT & BRIGHT</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetsRow}>
              {VIBRANT_PRESETS.map((p) => {
                const isActive = wallpaper.type === "preset" && wallpaper.presetId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setPreset(p.id)}
                    style={[
                      styles.presetItem,
                      isActive && { borderColor: primary },
                    ]}>
                    <LinearGradient colors={p.colors} style={styles.swatchWrap}>
                      {isActive && (
                        <Ionicons name="checkmark-circle" size={22} color="#FFFFFF" />
                      )}
                    </LinearGradient>
                    <Text style={[styles.swatchName, { color: textMuted }]}>{p.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={[styles.subLabel, { color: textMuted, marginTop: Spacing.xs }]}>
              DARK & NEUTRAL
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetsRow}>
              {/* Default Theme swatch */}
              <Pressable
                onPress={resetToDefault}
                style={[
                  styles.presetItem,
                  wallpaper.type === "default" && { borderColor: primary },
                ]}>
                <View style={[styles.swatchWrap, { backgroundColor: cardBg }]}>
                  {wallpaper.type === "default" && (
                    <Ionicons name="checkmark-circle" size={22} color={primary} />
                  )}
                </View>
                <Text style={[styles.swatchName, { color: textMuted }]}>Default</Text>
              </Pressable>

              {/* Dark Presets */}
              {DARK_PRESETS.map((p) => {
                const isActive = wallpaper.type === "preset" && wallpaper.presetId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setPreset(p.id)}
                    style={[
                      styles.presetItem,
                      isActive && { borderColor: primary },
                    ]}>
                    <LinearGradient colors={p.colors} style={styles.swatchWrap}>
                      {isActive && (
                        <Ionicons name="checkmark-circle" size={22} color="#FFFFFF" />
                      )}
                    </LinearGradient>
                    <Text style={[styles.swatchName, { color: textMuted }]}>{p.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Custom Gallery Image Option */}
            <View style={[styles.customSection, { borderTopColor: border }]}>
              <View style={styles.customLeft}>
                <Text style={styles.customTitle}>Custom Photo</Text>
                <Text style={{ color: textMuted, fontSize: FontSize.xs }}>
                  {wallpaper.type === "custom"
                    ? "Custom gallery image active"
                    : "Pick any photo from your device"}
                </Text>
              </View>

              <View style={styles.customRight}>
                {wallpaper.type === "custom" && wallpaper.customUri && (
                  <Image source={{ uri: wallpaper.customUri }} style={styles.customThumbnail} />
                )}
                <View style={{ width: 120 }}>
                  <Button
                    label={wallpaper.type === "custom" ? "Change" : "Choose"}
                    variant={wallpaper.type === "custom" ? "ghost" : "primary"}
                    icon="image-outline"
                    onPress={pickImageFromGallery}
                  />
                </View>
              </View>
            </View>
          </Card>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Settings</Text>
          <Card style={styles.listCard}>
            <SettingsRow
              icon="notifications-outline"
              label="Notifications"
              onPress={() =>
                Alert.alert(
                  "Notifications Unavailable",
                  "Push notifications are currently unavailable since Roomly hasn't officially launched yet. This feature will be enabled in the production release."
                )
              }
            />
          </Card>
        </View>

        <View style={styles.section}>
          <Button label="Log out" variant="ghost" icon="log-out-outline" onPress={handleLogout} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function SettingsRow({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const textMuted = useThemeColor({}, "textMuted");

  return (
    <Pressable onPress={onPress} style={styles.settingsRow}>
      <Ionicons name={icon} size={18} color={textMuted} />
      <Text style={styles.settingsLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: Spacing.xxl,
  },
  section: {
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold as any,
    marginBottom: Spacing.sm,
    textShadowColor: "rgba(0, 0, 0, 0.3)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  sectionTitleInline: {
    marginBottom: 0,
  },
  iconButton: {
    padding: Spacing.xs,
    borderRadius: Radius.pill,
  },
  disabledControl: {
    opacity: 0.55,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  editLink: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold as any,
  },
  inviteCode: {
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.bold as any,
    letterSpacing: 2,
    marginVertical: Spacing.sm,
  },
  listCard: {
    padding: 0,
    overflow: "hidden",
  },
  pendingPanel: {
    padding: 0,
    overflow: "hidden",
    marginTop: Spacing.md,
  },
  pendingHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  pendingHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    flex: 1,
  },
  pendingHeaderTitle: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold as any,
  },
  countBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: Radius.pill,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  countBadgeText: {
    color: "#FFFFFF",
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold as any,
  },
  refreshButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  feedbackBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  feedbackText: {
    flex: 1,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.medium as any,
  },
  panelBannerWrap: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  emptyRequests: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md + 2,
  },
  emptyRequestsText: {
    flex: 1,
  },
  emptyRequestsTitle: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.medium as any,
  },
  emptyRequestsHint: {
    fontSize: FontSize.xs,
    marginTop: 2,
  },
  requestItem: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  requestInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  requestMeta: {
    flex: 1,
  },
  resultName: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold as any,
  },
  requestUsername: {
    fontSize: FontSize.xs,
    marginTop: 1,
  },
  requestTimeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  requestTime: {
    fontSize: FontSize.xs,
  },
  requestActions: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  rejectButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radius.md,
    borderWidth: 1,
    minHeight: 40,
  },
  rejectButtonLabel: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold as any,
  },
  acceptButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radius.md,
    backgroundColor: Accent.success,
    minHeight: 40,
  },
  acceptButtonLabel: {
    color: "#FFFFFF",
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold as any,
  },
  roommateRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  roommateName: {
    flex: 1,
    fontSize: FontSize.md,
    fontWeight: FontWeight.medium as any,
  },
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  settingsLabel: {
    flex: 1,
    fontSize: FontSize.sm,
  },
  divider: {
    borderTopWidth: 1,
  },
  appearanceCard: {
    padding: Spacing.lg,
  },
  appearanceHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  appearanceTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  appearanceTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold as any,
  },
  appearanceDesc: {
    fontSize: FontSize.sm,
    marginTop: Spacing.xs,
    marginBottom: Spacing.md,
    lineHeight: 18,
  },
  resetButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  resetText: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold as any,
  },
  subLabel: {
    fontSize: 11,
    fontWeight: FontWeight.bold as any,
    letterSpacing: 0.8,
    marginBottom: Spacing.sm,
  },
  presetsRow: {
    gap: Spacing.md,
    paddingBottom: Spacing.md,
  },
  presetItem: {
    alignItems: "center",
    borderWidth: 2,
    borderColor: "transparent",
    borderRadius: Radius.md + 2,
    padding: 2,
  },
  swatchWrap: {
    width: 60,
    height: 60,
    borderRadius: Radius.md,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  swatchName: {
    fontSize: FontSize.xs,
    marginTop: 4,
    fontWeight: FontWeight.medium as any,
  },
  customSection: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: Spacing.md,
    marginTop: Spacing.xs,
  },
  customLeft: {
    flex: 1,
    marginRight: Spacing.md,
  },
  customTitle: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold as any,
    marginBottom: 2,
  },
  customRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  customThumbnail: {
    width: 40,
    height: 40,
    borderRadius: Radius.sm,
  },
});
