import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { openArtist } from "../components/ArtistLinks";
import { EmptyState } from "../components/EmptyState";
import { openFriend } from "../components/FriendLinks";
import { Screen } from "../components/Screen";
import { ScreenHeader } from "../components/ScreenHeader";
import { useAuth } from "../lib/auth";
import { formatEventDate } from "../lib/eventFormatting";
import { discoveryEventsQuery, loadDiscoverySettings } from "../lib/discoveryLocation";
import { formatCurrency } from "../lib/formatCurrency";
import { goBackOrReplace } from "../lib/navigation";
import { calculateNightStats, calculateProfileStats } from "../lib/nightStats";
import { nightsStorage } from "../lib/nightsStorage";
import { setBeaconDevOverride, useBeaconDevOverrides } from "../lib/beaconDevOverrides";
import { loadSampleNights, removeSampleNights } from "../lib/sampleNights";
import { loadSampleFestival, removeSampleFestival } from "../lib/sampleFestival";
import { festivalPlannerStorage } from "../lib/festivalPlannerStorage";
import type { FestivalPlan } from "../lib/festivalPlanner";
import { showAlert } from "../lib/showAlert";
import { eventsRepository } from "../services/eventsRepository";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import type { Night } from "../types/Night";
import type { EventEntry } from "../types/event";

export default function MyRaveOrbScreen() {
  const { configured, user, loading: authLoading, signOut, deleteAccount } = useAuth();
  const [nights, setNights] = useState<Night[]>([]);
  const [events, setEvents] = useState<EventEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [journalError, setJournalError] = useState(false);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const sampleBusyRef = useRef(false);
  const beaconOverrides = useBeaconDevOverrides();
  const [festivalPlans, setFestivalPlans] = useState<FestivalPlan[]>([]);
  const [festivalPlansError, setFestivalPlansError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [eraseDeviceData, setEraseDeviceData] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState("");

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setJournalError(false);
    setEvents([]);
    setEventsError(false);
    setEventsLoading(false);
    festivalPlannerStorage.list().then((items) => {
      if (active) { setFestivalPlans(items); setFestivalPlansError(false); }
    }).catch(() => { if (active) setFestivalPlansError(true); });
    nightsStorage.list().then((items) => {
      if (!active) return;
      setNights(items);
      setSelectedYear((current) => current && items.some((night) => night.date.startsWith(`${current}-`)) ? current : null);
      setLoading(false);
      if (!items.some((night) => night.sourceEventId)) return;
      setEventsLoading(true);
      loadDiscoverySettings()
        .then((preferences) => eventsRepository.listEvents(discoveryEventsQuery(preferences.location, preferences.radiusKm)))
        .then((result) => { if (active) setEvents(result); })
        .catch(() => { if (active) setEventsError(true); })
        .finally(() => { if (active) setEventsLoading(false); });
    }).catch(() => { if (active) { setJournalError(true); setLoading(false); } });
    return () => { active = false; };
  }, [retryToken]));

  const profile = useMemo(() => calculateProfileStats(nights, events), [nights, events]);
  const recapYear = selectedYear ?? profile.years[0] ?? null;
  const recap = useMemo(() => calculateNightStats(nights, recapYear), [nights, recapYear]);
  const retry = () => setRetryToken((token) => token + 1);
  const stats = profile.stats;
  const runSampleAction = async (action: "load" | "remove") => {
    if (sampleBusyRef.current) return;
    sampleBusyRef.current = true;
    setSampleBusy(true);
    try {
      if (action === "load") await loadSampleNights();
      else await removeSampleNights();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Please try again.";
      showAlert("Sample Nights could not be updated", `${message} Some sample Nights may have been ${action === "load" ? "added" : "removed"}.`);
    } finally {
      retry();
      sampleBusyRef.current = false;
      setSampleBusy(false);
    }
  };
  const runFestivalAction = async (action: "load" | "remove") => {
    if (sampleBusyRef.current) return;
    sampleBusyRef.current = true;
    setSampleBusy(true);
    try {
      if (action === "load") {
        const event = await loadSampleFestival();
        router.push({ pathname: "/event/[id]", params: { id: event.id } });
      } else {
        await removeSampleFestival();
      }
    } catch {
      showAlert("Sample festival could not be updated", "Please try again.");
    } finally {
      retry();
      sampleBusyRef.current = false;
      setSampleBusy(false);
    }
  };
  const signOutLocally = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOut();
    } catch {
      setSignOutError("Sign out failed. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };
  const openDeleteDialog = () => {
    setEraseDeviceData(false);
    setDeleteConfirmation("");
    setDeleteAccountError("");
    setDeleteDialogOpen(true);
  };
  const closeDeleteDialog = () => {
    if (deletingAccount) return;
    setDeleteDialogOpen(false);
    setEraseDeviceData(false);
    setDeleteConfirmation("");
    setDeleteAccountError("");
  };
  const deletePermanently = async () => {
    if (deletingAccount || deleteConfirmation.trim() !== "DELETE") return;
    setDeletingAccount(true);
    setDeleteAccountError("");
    try {
      await deleteAccount(eraseDeviceData);
      setDeleteDialogOpen(false);
    } catch (error) {
      setDeleteAccountError(error instanceof Error
        ? error.message
        : "Account deletion failed. Please try again.");
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <Screen edges={["left", "right", "bottom"]} scrollable contentContainerStyle={styles.content}>
      <ScreenHeader onBack={() => goBackOrReplace("/(tabs)")} />
      <Text style={styles.eyebrow}>MY RAVEORB</Text>
      <Text style={styles.title}>Your scene. Your history.</Text>
      <Section title="ACCOUNT" />
      {!configured ? <InfoRow label="Sign in" value="Unavailable" /> : authLoading ? <ActivityIndicator color={colors.primary} accessibilityLabel="Loading account" /> : user ? (
        <>
          <InfoRow label="Account" value={user.email ?? "Signed in"} accessibilityLabel={`Signed in as ${user.email ?? "your account"}`} />
          <Action label={signingOut ? "Signing out…" : "Sign out"} icon="log-out-outline" onPress={() => { void signOutLocally(); }} disabled={signingOut || deletingAccount} />
          <Action label="Delete account" icon="trash-outline" destructive onPress={openDeleteDialog} disabled={signingOut || deletingAccount} />
          {signOutError ? <Text style={styles.accountError} accessibilityLiveRegion="polite">{signOutError}</Text> : null}
        </>
      ) : (
        <InfoRow label="Sign in" value="Optional" onPress={() => router.push("/sign-in")} accessibilityLabel="Sign in" />
      )}
      <Modal
        visible={deleteDialogOpen && configured && Boolean(user)}
        transparent
        animationType="slide"
        onRequestClose={closeDeleteDialog}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.deleteDialog} accessibilityViewIsModal>
            <Text style={styles.deleteTitle}>Delete your account?</Text>
            <Text style={styles.modalBody}>
              This permanently deletes your RaveOrb account and sign-in, plus any future cloud backup.
            </Text>
            <Text style={styles.modalBody}>
              Everything on this device stays unless you tick the box below.
            </Text>
            <Pressable
              onPress={() => setEraseDeviceData((value) => !value)}
              disabled={deletingAccount}
              style={styles.eraseOption}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: eraseDeviceData, disabled: deletingAccount }}
              accessibilityLabel="Also erase RaveOrb data on this device"
            >
              <Ionicons
                name={eraseDeviceData ? "checkbox-outline" : "square-outline"}
                size={22}
                color={eraseDeviceData ? colors.error : colors.textSecondary}
              />
              <Text style={styles.eraseOptionText}>Also erase RaveOrb data on this device</Text>
            </Pressable>
            <Text style={styles.modalBody}>Type DELETE to confirm. This cannot be undone.</Text>
            <TextInput
              value={deleteConfirmation}
              onChangeText={setDeleteConfirmation}
              editable={!deletingAccount}
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.confirmationInput}
              accessibilityLabel="Type DELETE to confirm account deletion"
            />
            {deleteAccountError
              ? <Text style={styles.accountError} accessibilityLiveRegion="polite">{deleteAccountError}</Text>
              : null}
            <View style={styles.deleteActions}>
              <Action label="Cancel" icon="close" onPress={closeDeleteDialog} disabled={deletingAccount} />
              <Action
                label={deletingAccount ? "Deleting account…" : "Permanently delete account"}
                icon="trash-outline"
                destructive
                onPress={() => { void deletePermanently(); }}
                disabled={deletingAccount || deleteConfirmation.trim() !== "DELETE"}
              />
            </View>
          </View>
        </View>
      </Modal>
      <InfoRow label="Preferences" value="Manage saved settings" onPress={() => router.push("/preferences")} accessibilityLabel="Open Preferences" />
      <InfoRow label="Following" value="Artists you follow" onPress={() => router.push("/following")} accessibilityLabel="Open Following" />
      <InfoRow label="Orbit" value="Your year in Nights" onPress={() => router.push("/orbit")} accessibilityLabel="Open Orbit" />
      {festivalPlansError ? <InfoRow label="Festival plans unavailable" value="Retry" onPress={retry} accessibilityLabel="Retry loading festival plans" /> : festivalPlans.length ? (
        <>
          <Section title="FESTIVAL PLANS" />
          {festivalPlans.map((plan) => <InfoRow key={plan.eventId} label={plan.event.title} value="Open plan" onPress={() => router.push({ pathname: "/planner/[id]", params: { id: plan.eventId } })} accessibilityLabel={`Open festival plan for ${plan.event.title}`} />)}
        </>
      ) : null}
      {loading ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : journalError ? (
        <EmptyState title="Profile unavailable" message="Your journal could not be loaded." icon="alert-circle-outline" action={<Action label="Retry" icon="refresh" onPress={retry} />} />
      ) : nights.length === 0 ? (
        <EmptyState title="Your RaveOrb" message="Your RaveOrb comes to life as you capture your nights." icon="sparkles-outline" action={<View style={styles.emptyActions}><Action label="Discover events" icon="compass-outline" onPress={() => router.push("/(tabs)/events")} /><Action label="Add your first Night" icon="add" onPress={() => router.push("/night/new")} /></View>} />
      ) : (
        <>
          <View style={styles.heroSummary}>
            <Text style={styles.heroCount}>{stats.totalNights}</Text>
            <Text style={styles.heroCaption}>{stats.totalNights === 1 ? "NIGHT" : "NIGHTS"}</Text>
            <Text style={styles.heroDates}>{profile.firstNightDate ? formatEventDate(profile.firstNightDate) : "—"}  ·  {profile.mostRecentNightDate ? formatEventDate(profile.mostRecentNightDate) : "—"}</Text>
            <Text style={styles.muted}>First Night  ·  Most recent Night</Text>
          </View>
          <View style={styles.metrics}>
            <Metric label="CITIES" value={String(stats.uniqueCities)} />
            <Metric label="VENUES" value={String(stats.uniqueVenues)} />
            <Metric label="ARTISTS" value={String(stats.uniqueArtists)} />
          </View>

          <Section title="MUSIC IDENTITY" />
          <InfoRow label="Most-seen artist" value={stats.mostSeenArtist?.label ?? "Not yet"} onPress={stats.mostSeenArtist ? () => openArtist(stats.mostSeenArtist!.label) : undefined} />
          <InfoRow label="Most active year" value={profile.mostActiveYear ? `${profile.mostActiveYear[0]} · ${nightCount(profile.mostActiveYear[1])}` : "Not yet"} />
          <InfoRow label="Most active month" value={profile.mostActiveMonth ? `${formatMonth(profile.mostActiveMonth[0])} · ${nightCount(profile.mostActiveMonth[1])}` : "Not yet"} />
          <Text style={styles.subheading}>TOP GENRES · LINKED EVENTS</Text>
          {eventsLoading ? <ActivityIndicator color={colors.primary} style={styles.inlineLoader} /> : eventsError ? <View style={styles.inlineError}><Text style={styles.muted}>Linked event genres unavailable.</Text><Pressable onPress={retry} style={styles.retryInline} accessibilityRole="button" accessibilityLabel="Retry loading linked event genres"><Text style={styles.linkText}>Retry</Text></Pressable></View> : profile.topGenres.length ? <Text style={styles.body}>{profile.topGenres.map((item) => `${item.label} (${item.value})`).join(" · ")}</Text> : <Text style={styles.muted}>No linked event genres available.</Text>}

          <Section title="PLACES" />
          <InfoRow label="Top venue" value={stats.mostVisitedVenue?.label ?? "Not yet"} />
          <InfoRow label="Most visited city" value={stats.mostFrequentCity?.label ?? "Not yet"} />
          <InfoRow label="Venues visited" value={String(stats.uniqueVenues)} />
          <Text style={styles.subheading}>CITIES VISITED</Text>
          <Text style={styles.body}>{stats.nightsByCity.map((item) => item.label).join(" · ") || "None yet"}</Text>

          <Section title="PEOPLE" />
          <InfoRow label="Friends in your journal" value={String(stats.uniqueFriends)} />
          {stats.friendsByFrequency.slice(0, 5).map((friend) => <InfoRow key={friend.friendKey ?? friend.label} label={friend.label} value={`${friend.value} ${friend.value === 1 ? "Night" : "Nights"}`} onPress={() => openFriend(friend.friendKey ?? friend.label)} accessibilityLabel={`View shared history with ${friend.label}`} />)}
          {!stats.friendsByFrequency.length ? <Text style={styles.muted}>No friends recorded yet.</Text> : null}

          <Section title="ARTISTS" />
          {profile.topArtists.length ? profile.topArtists.map((artist) => <InfoRow key={artist.label} label={artist.label} value={`${artist.value} ${artist.value === 1 ? "Night" : "Nights"}${artist.mostRecentDate ? ` · ${formatEventDate(artist.mostRecentDate)}` : ""}`} onPress={() => openArtist(artist.label)} accessibilityLabel={`View artist ${artist.label}`} />) : <Text style={styles.muted}>No artists recorded yet.</Text>}

          <Section title="YOUR NUMBERS" />
          <View style={styles.metrics}>
            <Metric label="NIGHTS" value={String(stats.totalNights)} />
            <Metric label="AVG RATING" value={stats.ratedNightCount ? stats.averageRating.toFixed(1) : "—"} />
            <Metric label="PHOTOS" value={String(stats.totalPhotos)} />
            <Metric label="ARTISTS" value={String(stats.uniqueArtists)} />
            <Metric label="VENUES" value={String(stats.uniqueVenues)} />
            <Metric label="CITIES" value={String(stats.uniqueCities)} />
            <Metric label="FRIENDS" value={String(stats.uniqueFriends)} />
          </View>

          <Section title="SPEND" />
          {stats.spending.length ? stats.spending.map((item) => <InfoRow key={item.currency} label={item.currency} value={formatCurrency(item.total, item.currency)} />) : <Text style={styles.muted}>No spending recorded.</Text>}

          <Section title="MILESTONES" />
          {profile.milestones.map((milestone) => (
            <View key={milestone.category} style={styles.milestone}>
              <View style={styles.milestoneHeader}><Text style={styles.body}>{milestone.category}</Text><Text style={styles.muted}>{milestone.next ? `${milestone.current} / ${milestone.next}` : `${milestone.current} · Complete`}</Text></View>
              <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${milestone.next ? Math.min(100, milestone.current / milestone.next * 100) : 100}%` }]} /></View>
              <Text style={styles.muted}>{milestone.achieved.length ? `Achieved: ${milestone.achieved.join(", ")} ${milestone.category}` : "No milestones yet"}</Text>
            </View>
          ))}

          <Section title="YEAR RECAP" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.yearRail}>
            {profile.years.map((year) => <Pressable key={year} onPress={() => setSelectedYear(year)} style={[styles.yearButton, recapYear === year && styles.yearSelected]} accessibilityRole="radio" accessibilityState={{ checked: recapYear === year }} aria-checked={recapYear === year} accessibilityLabel={`Show ${year} recap`}><Text style={[styles.yearText, recapYear === year && styles.yearTextSelected]}>{year}</Text></Pressable>)}
          </ScrollView>
          {recapYear ? <>
            <Text style={styles.recapTitle}>{recapYear} RECAP</Text>
            <View style={styles.metrics}><Metric label="NIGHTS" value={String(recap.totalNights)} /><Metric label="ARTISTS" value={String(recap.uniqueArtists)} /><Metric label="CITIES" value={String(recap.uniqueCities)} /><Metric label="PHOTOS" value={String(recap.totalPhotos)} /></View>
            <InfoRow label="Top venue" value={recap.mostVisitedVenue?.label ?? "Not yet"} />
            <InfoRow label="Top artist" value={recap.mostSeenArtist?.label ?? "Not yet"} onPress={recap.mostSeenArtist ? () => openArtist(recap.mostSeenArtist!.label) : undefined} />
          </> : <Text style={styles.muted}>No dated Nights to recap.</Text>}
        </>
      )}
      {__DEV__ ? (
        <View style={styles.sampleActions}>
          <Section title="DEVELOPER TOOLS" />
          <Text style={styles.muted}>Loading samples also adds a fictional Going event starting in about two hours.</Text>
          <Action label="Load sample Nights" icon="add" onPress={() => runSampleAction("load")} disabled={sampleBusy || loading} />
          <Action label="Remove sample Nights" icon="trash-outline" onPress={() => runSampleAction("remove")} disabled={sampleBusy || loading} />
          <Action label="Load sample festival" icon="add" onPress={() => runFestivalAction("load")} disabled={sampleBusy || loading} />
          <Action label="Remove sample festival" icon="trash-outline" onPress={() => runFestivalAction("remove")} disabled={sampleBusy || loading} />
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Force Beacon window</Text>
            <Switch accessibilityLabel="Force Beacon window" value={beaconOverrides.forceWindow} onValueChange={(value) => setBeaconDevOverride("forceWindow", value)} />
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Force after event</Text>
            <Switch accessibilityLabel="Force after event" value={beaconOverrides.forceAfterEvent} onValueChange={(value) => setBeaconDevOverride("forceAfterEvent", value)} />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

function formatMonth(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, value - 1, 1)));
}

function nightCount(count: number) { return `${count} ${count === 1 ? "Night" : "Nights"}`; }

function Section({ title }: { title: string }) { return <Text style={styles.section}>{title}</Text>; }
function Metric({ label, value }: { label: string; value: string }) { return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>; }
function InfoRow({ label, value, onPress, accessibilityLabel }: { label: string; value: string; onPress?: () => void; accessibilityLabel?: string }) {
  return <Pressable style={styles.infoRow} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "link" : undefined} accessibilityLabel={onPress ? accessibilityLabel ?? `View artist ${value}` : undefined}><Text style={styles.infoLabel}>{label}</Text><Text style={[styles.infoValue, onPress && styles.linkText]}>{value}</Text>{onPress ? <Ionicons name="chevron-forward" size={16} color={colors.secondary} /> : null}</Pressable>;
}
function Action({ label, icon, onPress, disabled, destructive = false }: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; disabled?: boolean; destructive?: boolean }) { return <Pressable onPress={onPress} disabled={disabled} style={[styles.action, destructive && styles.destructiveAction, disabled && styles.actionDisabled]} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}><Ionicons name={icon} size={18} color={destructive ? colors.error : colors.background} /><Text style={[styles.actionText, destructive && styles.destructiveActionText]}>{label}</Text></Pressable>; }

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 800, alignSelf: "center", paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2 },
  loader: { marginTop: spacing.xxl },
  eyebrow: { color: colors.secondary, fontSize: 11, fontWeight: "700" },
  title: { color: colors.text, fontSize: 26, fontWeight: "700", marginTop: spacing.xs, marginBottom: spacing.lg },
  heroSummary: { paddingVertical: spacing.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, marginBottom: spacing.md },
  heroCount: { color: colors.text, fontSize: 38, fontWeight: "700" },
  heroCaption: { color: colors.secondary, fontSize: 10, fontWeight: "700" },
  heroDates: { color: colors.textSecondary, fontSize: 13, marginTop: spacing.sm },
  muted: { color: colors.textSecondary, fontSize: 12, lineHeight: 19 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  metric: { width: "31%", flexGrow: 1, minHeight: 72, justifyContent: "center", paddingHorizontal: spacing.md, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 8 },
  metricValue: { color: colors.text, fontSize: 20, fontWeight: "700" },
  metricLabel: { color: colors.muted, fontSize: 10, fontWeight: "700", marginTop: spacing.xs },
  section: { color: colors.secondary, fontSize: 11, fontWeight: "700", marginTop: spacing.xl, marginBottom: spacing.sm },
  infoRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  infoLabel: { color: colors.textSecondary, fontSize: 13, flex: 1, minWidth: 0 },
  infoValue: { color: colors.text, fontSize: 13, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  linkText: { color: colors.secondary },
  subheading: { color: colors.muted, fontSize: 10, fontWeight: "700", marginTop: spacing.md, marginBottom: spacing.xs },
  body: { color: colors.text, fontSize: 13, lineHeight: 20 },
  inlineLoader: { alignSelf: "flex-start", marginVertical: spacing.sm },
  inlineError: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  retryInline: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.sm },
  milestone: { paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  milestoneHeader: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  progressTrack: { height: 5, backgroundColor: colors.surfaceAlt, borderRadius: 3, marginVertical: spacing.sm, overflow: "hidden" },
  progressFill: { height: 5, backgroundColor: colors.primary },
  yearRail: { gap: spacing.sm, paddingVertical: spacing.sm },
  yearButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  yearSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  yearText: { color: colors.textSecondary, fontWeight: "700", fontSize: 12 },
  yearTextSelected: { color: colors.background },
  recapTitle: { color: colors.text, fontSize: 17, fontWeight: "700", marginVertical: spacing.md },
  emptyActions: { gap: spacing.sm },
  accountError: { color: colors.error, fontSize: 12, lineHeight: 18, marginTop: spacing.sm },
  action: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, backgroundColor: colors.primary, borderRadius: 8 },
  destructiveAction: { backgroundColor: colors.surfaceAlt, borderColor: colors.error, borderWidth: 1 },
  destructiveActionText: { color: colors.error },
  actionDisabled: { opacity: 0.4 },
  actionText: { color: colors.background, fontWeight: "700", fontSize: 12 },
  modalOverlay: { flex: 1, justifyContent: "center", padding: spacing.lg, backgroundColor: "rgba(0, 0, 0, 0.75)" },
  deleteDialog: { width: "100%", maxWidth: 520, alignSelf: "center", padding: spacing.lg, gap: spacing.md, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.backgroundElevated },
  deleteTitle: { color: colors.text, fontSize: 22, fontWeight: "700" },
  modalBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  eraseOption: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm },
  eraseOptionText: { color: colors.text, flex: 1, fontSize: 13, fontWeight: "600" },
  confirmationInput: { minHeight: 48, paddingHorizontal: spacing.md, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, fontSize: 15, fontWeight: "700" },
  deleteActions: { gap: spacing.sm },
  sampleActions: { gap: spacing.sm },
});