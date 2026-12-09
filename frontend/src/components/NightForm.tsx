import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { RatingSelector } from "./RatingSelector";
import { DateInput } from "./DateInput";
import { Screen } from "./Screen";
import { ScreenHeader } from "./ScreenHeader";
import type { CurrencyCode, Night, NightFriend, NightInput } from "../types/Night";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { theme } from "../theme/theme";
import { nightsStorage, persistNightPhotos } from "../lib/nightsStorage";
import { getCurrencySymbol } from "../lib/formatCurrency";
import { goBackOrReplace } from "../lib/navigation";
import { showAlert } from "../lib/showAlert";
import { formatCalendarDate, parseCalendarDate } from "../lib/calendarDate";
import {
  addArtist,
  createNightFriendId,
  distinctFriends,
  friendFormName,
  friendHasIdentity,
  friendMatchKey,
  friendMatchesQuery,
  isEmptyFriend,
  isValidEmail,
  normalizeInstagram,
  normalizeNightFriend,
} from "../lib/nightPeople";

type NightFormProps = {
  heading: string;
  submitLabel: string;
  initialNight?: Night;
  initialValues?: Partial<NightInput>;
  onSave: (input: NightInput) => Promise<void>;
};

type FormValues = {
  sourceEventId?: string;
  date: string;
  eventName: string;
  venueName: string;
  city: string;
  artistsSeen: string[];
  artistDraft: string;
  friends: NightFriend[];
  rating: number;
  cost: string;
  currency: CurrencyCode;
  notes: string;
  favoriteMoment: string;
  photos: string[];
};

function getInitialValues(
  night?: Night,
  initialValues?: Partial<NightInput>,
): FormValues {
  return {
    sourceEventId: night?.sourceEventId ?? initialValues?.sourceEventId,
    date: night?.date ?? initialValues?.date ?? formatCalendarDate(new Date()),
    eventName: night?.eventName ?? initialValues?.eventName ?? "",
    venueName: night?.venueName ?? initialValues?.venueName ?? "",
    city: night?.city ?? initialValues?.city ?? "",
    artistsSeen: night?.artistsSeen ?? initialValues?.artistsSeen ?? [],
    artistDraft: "",
    friends: night?.friends ?? initialValues?.friends ?? [],
    rating: night?.rating ?? initialValues?.rating ?? 0,
    cost: night
      ? String(night.cost)
      : initialValues?.cost !== undefined
        ? String(initialValues.cost)
        : "",
    currency: night?.currency ?? initialValues?.currency ?? "CAD",
    notes: night?.notes ?? initialValues?.notes ?? "",
    favoriteMoment:
      night?.favoriteMoment
      ?? initialValues?.favoriteMoment
      ?? "",
    photos: night?.photos ?? initialValues?.photos ?? [],
  };
}

export function NightForm({
  heading,
  submitLabel,
  initialNight,
  initialValues,
  onSave,
}: NightFormProps) {
  const [values, setValues] = useState<FormValues>(
    () => getInitialValues(initialNight, initialValues),
  );
  const [saving, setSaving] = useState(false);
  const [previousFriends, setPreviousFriends] = useState<NightFriend[]>([]);
  const [suggestionsError, setSuggestionsError] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState<{ id: string; query: string } | null>(null);
  const [collapsedFriends, setCollapsedFriends] = useState<Set<string>>(
    () => new Set((initialNight?.friends ?? initialValues?.friends ?? []).filter(friendHasIdentity).map((friend) => friend.id)),
  );
  const [friendErrors, setFriendErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    nightsStorage.list()
      .then((nights) => {
        if (!active) return;
        const friends = nights
          .filter((night) => night.id !== initialNight?.id)
          .flatMap((night) => night.friends);
        setPreviousFriends(distinctFriends(friends));
        setSuggestionsError(false);
      })
      .catch(() => {
        if (active) setSuggestionsError(true);
      });
    return () => { active = false; };
  }, [initialNight?.id]);

  const suggestions = useMemo(() => {
    if (!activeSuggestion) return [];
    return previousFriends.filter((friend) =>
      friendMatchesQuery(friend, activeSuggestion.query)
      && !values.friends.some((current) => current.id !== activeSuggestion.id && friendMatchKey(current) === friendMatchKey(friend)),
    ).slice(0, 5);
  }, [activeSuggestion, previousFriends, values.friends]);

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const pickPhotos = async () => {
    try {
      const remaining = 12 - values.photos.length;
      if (remaining <= 0) {
        showAlert("Photo limit reached", "A night can include up to 12 photos.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.9,
      });
      if (!result.canceled) {
        const selected = result.assets.map((asset) => asset.uri);
        update("photos", [...new Set([...values.photos, ...selected])].slice(0, 12));
      }
    } catch {
      showAlert("Could not open photos", "Please try selecting your photos again.");
    }
  };

  const commitArtist = () => {
    const result = addArtist(values.artistsSeen, values.artistDraft);
    setValues((current) => ({ ...current, artistsSeen: result.artists, artistDraft: "" }));
  };

  const addFriendCard = () => {
    const friend: NightFriend = {
      id: createNightFriendId(),
      firstName: "",
      lastName: "",
      phone: "",
      instagram: "",
      email: "",
    };
    update("friends", [...values.friends, friend]);
  };

  const updateFriend = (id: string, field: keyof Omit<NightFriend, "id">, value: string) => {
    update("friends", values.friends.map((friend) => friend.id === id ? { ...friend, [field]: value } : friend));
    if (friendErrors[id]) setFriendErrors((current) => ({ ...current, [id]: "" }));
  };

  const removeFriend = (id: string) => {
    update("friends", values.friends.filter((friend) => friend.id !== id));
    setFriendErrors((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    if (activeSuggestion?.id === id) setActiveSuggestion(null);
  };

  const toggleFriend = (id: string) => {
    setCollapsedFriends((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyFriendSuggestion = (id: string, suggestion: NightFriend) => {
    update("friends", values.friends.map((friend) => friend.id === id ? { ...suggestion, id } : friend));
    setActiveSuggestion(null);
    setFriendErrors((current) => ({ ...current, [id]: "" }));
  };

  const handleSave = async () => {
    const eventName = values.eventName.trim();
    const venueName = values.venueName.trim();
    const city = values.city.trim();
    const cost = values.cost.trim() ? Number(values.cost) : 0;

    if (!eventName || !venueName || !city || !parseCalendarDate(values.date)) {
      showAlert("Complete the required fields", "Add an event, venue, city, and a valid date.");
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      showAlert("Check the cost", "Cost must be a positive number or zero.");
      return;
    }

    const artistsSeen = addArtist(values.artistsSeen, values.artistDraft).artists;
    const friends = values.friends
      .map(normalizeNightFriend)
      .filter((friend) => !isEmptyFriend(friend));
    const errors: Record<string, string> = {};
    for (const friend of friends) {
      if (!friendHasIdentity(friend)) errors[friend.id] = "Add a first name or Instagram handle.";
      else if (!isValidEmail(friend.email)) errors[friend.id] = "Enter a valid email address.";
    }
    setFriendErrors(errors);
    if (Object.keys(errors).length) {
      showAlert("Check friend details", "Fix the highlighted friend cards before saving.");
      setCollapsedFriends((current) => {
        const next = new Set(current);
        Object.keys(errors).forEach((id) => next.delete(id));
        return next;
      });
      return;
    }

    const input: NightInput = {
      sourceEventId: values.sourceEventId,
      date: values.date,
      eventName,
      venueName,
      city,
      artistsSeen,
      friends,
      rating: values.rating,
      cost,
      currency: values.currency,
      notes: values.notes.trim(),
      favoriteMoment: values.favoriteMoment.trim(),
      photos: values.photos,
    };

    setSaving(true);
    try {
      input.photos = await persistNightPhotos(input.photos);
      await onSave(input);
    } catch {
      showAlert("Could not save night", "Your changes were not saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={["left", "right", "bottom"]} scrollable contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ScreenHeader title={heading} onBack={() => goBackOrReplace("/(tabs)/nights")} />

      <Text style={styles.sectionLabel}>THE NIGHT</Text>
      <Field label="Event name *" value={values.eventName} onChangeText={(text) => update("eventName", text)} placeholder="e.g. Afterglow" />
      <DateInput label="Date *" value={values.date} onChange={(date) => update("date", date)} />
      <Field label="Venue *" value={values.venueName} onChangeText={(text) => update("venueName", text)} placeholder="Venue name" />
      <Field label="City *" value={values.city} onChangeText={(text) => update("city", text)} placeholder="City" />

      <View style={styles.sectionDivider} />
      <Text style={styles.sectionLabel}>THE PEOPLE</Text>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Artists</Text>
        <View style={styles.appendRow}>
          <TextInput
            value={values.artistDraft}
            onChangeText={(text) => update("artistDraft", text)}
            onSubmitEditing={commitArtist}
            returnKeyType="done"
            accessibilityLabel="Artist name"
            placeholder="Artist name"
            placeholderTextColor={theme.controls.input.placeholderColor}
            style={styles.appendInput}
            autoCapitalize="words"
          />
          <Pressable onPress={commitArtist} style={styles.addControl} accessibilityRole="button" accessibilityLabel="Add artist">
            <Ionicons name="add" size={22} color={colors.secondary} />
          </Pressable>
        </View>
        {values.artistsSeen.length ? (
          <View style={styles.chipRow}>
            {values.artistsSeen.map((artist, index) => (
              <View key={`${artist}-${index}`} style={styles.chip}>
                <Text style={styles.chipText}>{artist}</Text>
                <Pressable
                  onPress={() => update("artistsSeen", values.artistsSeen.filter((_, itemIndex) => itemIndex !== index))}
                  style={styles.chipRemove}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove artist ${artist}`}
                >
                  <Ionicons name="close" size={14} color={colors.secondary} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.friendSectionHeader}>
        <View>
          <Text style={styles.fieldLabel}>Friends</Text>
          <Text style={styles.helperText}>{values.friends.length} added</Text>
        </View>
        <Pressable onPress={addFriendCard} style={styles.addControl} accessibilityRole="button" accessibilityLabel="Add friend">
          <Ionicons name="add" size={22} color={colors.secondary} />
        </Pressable>
      </View>
      {suggestionsError ? <Text style={styles.errorText}>Friend suggestions are unavailable.</Text> : null}
      {values.friends.map((friend, index) => {
        const collapsed = collapsedFriends.has(friend.id);
        const active = activeSuggestion?.id === friend.id;
        return (
          <View key={friend.id} style={[styles.friendCard, friendErrors[friend.id] && styles.friendCardError]}>
            <View style={styles.friendCardHeader}>
              <Pressable onPress={() => toggleFriend(friend.id)} style={styles.friendSummaryButton} accessibilityRole="button" accessibilityState={{ expanded: !collapsed }} accessibilityLabel={`${collapsed ? "Expand" : "Collapse"} friend ${friendFormName(friend) || index + 1}`}>
                <Text style={styles.friendSummary} numberOfLines={1}>{collapsed ? friendFormName(friend) || `Friend ${index + 1}` : `Friend ${index + 1}`}</Text>
                <Ionicons name={collapsed ? "chevron-down" : "chevron-up"} size={18} color={colors.secondary} />
              </Pressable>
              <Pressable onPress={() => removeFriend(friend.id)} style={styles.friendRemove} accessibilityRole="button" accessibilityLabel={`Remove friend ${friendFormName(friend) || index + 1}`}>
                <Ionicons name="trash-outline" size={18} color={colors.error} />
              </Pressable>
            </View>
            {!collapsed ? (
              <View style={styles.friendFields}>
                <Field
                  label="First name"
                  value={friend.firstName}
                  onChangeText={(text) => {
                    updateFriend(friend.id, "firstName", text);
                    setActiveSuggestion({ id: friend.id, query: text });
                  }}
                  onFocus={() => setActiveSuggestion({ id: friend.id, query: friend.firstName })}
                  placeholder="First name or suggested friend"
                  autoCapitalize="words"
                  autoComplete="given-name"
                />
                <Field label="Last name" value={friend.lastName} onChangeText={(text) => updateFriend(friend.id, "lastName", text)} placeholder="Last name" autoCapitalize="words" autoComplete="family-name" />
                <Field label="Phone" value={friend.phone} onChangeText={(text) => updateFriend(friend.id, "phone", text)} placeholder="Phone number" keyboardType="phone-pad" autoCapitalize="none" autoComplete="tel" />
                <Field
                  label="Instagram"
                  value={normalizeInstagram(friend.instagram)}
                  onChangeText={(text) => {
                    updateFriend(friend.id, "instagram", text);
                    setActiveSuggestion({ id: friend.id, query: text });
                  }}
                  onFocus={() => setActiveSuggestion({ id: friend.id, query: friend.instagram })}
                  placeholder="username"
                  prefix="@"
                  autoCapitalize="none"
                  autoComplete="username"
                />
                <Field label="Email" value={friend.email} onChangeText={(text) => updateFriend(friend.id, "email", text)} placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
                {active && suggestions.length ? (
                  <View style={styles.suggestionList} accessibilityLabel="Friend suggestions">
                    {suggestions.map((suggestion) => (
                      <Pressable key={friendMatchKey(suggestion)} onPress={() => applyFriendSuggestion(friend.id, suggestion)} style={styles.suggestion} accessibilityRole="button" accessibilityLabel={`Use ${friendFormName(suggestion)} details`}>
                        <Text style={styles.suggestionText}>{friendFormName(suggestion)}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {friendErrors[friend.id] ? <Text style={styles.errorText}>{friendErrors[friend.id]}</Text> : null}
              </View>
            ) : null}
          </View>
        );
      })}

      <View style={styles.sectionDivider} />
      <Text style={styles.sectionLabel}>THE DETAILS</Text>
      <RatingSelector value={values.rating} onChange={(rating) => update("rating", rating)} />
      <View style={styles.currencyField}>
        <Text style={styles.fieldLabel}>Currency</Text>
        <View style={styles.currencyOptions}>
          {currencyOptions.map((option) => {
            const selected = values.currency === option.code;
            return (
              <Pressable
                key={option.code}
                onPress={() => update("currency", option.code)}
                style={[styles.currencyOption, selected && styles.currencyOptionSelected]}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                accessibilityLabel={`${option.code}, ${option.name}`}
              >
                <Text style={[styles.currencyCode, selected && styles.currencyCodeSelected]}>{option.code}</Text>
                <Text style={[styles.currencyName, selected && styles.currencyNameSelected]}>{option.name}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Field label="Total cost" value={values.cost} onChangeText={(text) => update("cost", text)} placeholder="0.00" keyboardType="decimal-pad" prefix={getCurrencySymbol(values.currency)} />
      <Field label="Favorite moment" value={values.favoriteMoment} onChangeText={(text) => update("favoriteMoment", text)} placeholder="The moment you want to remember" multiline />
      <Field label="Notes" value={values.notes} onChangeText={(text) => update("notes", text)} placeholder="Set, atmosphere, anything worth remembering" multiline />
      <View style={styles.photoSection}>
        <View style={styles.photoHeader}>
          <View>
            <Text style={styles.fieldLabel}>Photos</Text>
            <Text style={styles.photoCount}>{values.photos.length} of 12 added</Text>
          </View>
          <Pressable onPress={pickPhotos} style={styles.photoButton} accessibilityRole="button" accessibilityLabel="Choose photos">
            <Ionicons name="image-outline" size={17} color={colors.secondary} />
            <Text style={styles.photoButtonText}>Choose</Text>
          </Pressable>
        </View>
        {values.photos.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoList}>
            {values.photos.map((uri, index) => (
              <View key={`${uri}-${index}`} style={styles.photoWrap}>
                <Image source={{ uri }} contentFit="cover" style={styles.photoPreview} accessibilityLabel={`Selected photo ${index + 1}`} />
                <Pressable
                  onPress={() => update("photos", values.photos.filter((_, photoIndex) => photoIndex !== index))}
                  style={styles.removePhoto}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove photo ${index + 1}`}
                >
                  <Ionicons name="close" size={14} color={colors.text} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>

      <Pressable onPress={handleSave} disabled={saving} style={[styles.submitButton, saving && styles.disabled]} accessibilityRole="button">
        <Text style={styles.submitText}>{saving ? "Saving..." : submitLabel}</Text>
        {!saving ? <Ionicons name="arrow-forward" size={18} color={colors.background} /> : null}
      </Pressable>
    </Screen>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: "default" | "decimal-pad" | "numbers-and-punctuation" | "email-address" | "phone-pad";
  multiline?: boolean;
  prefix?: string;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  autoComplete?: "given-name" | "family-name" | "tel" | "username" | "email";
  onFocus?: () => void;
};

const currencyOptions: { code: CurrencyCode; name: string }[] = [
  { code: "CAD", name: "Canadian dollar" },
  { code: "USD", name: "US dollar" },
  { code: "EUR", name: "Euro" },
];

function Field({ label, value, onChangeText, placeholder, keyboardType = "default", multiline, prefix, autoCapitalize, autoComplete, onFocus }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputWrap, multiline && styles.multilineWrap]}>
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          accessibilityLabel={label.replace(" *", " (required)")}
          placeholder={placeholder}
          placeholderTextColor={theme.controls.input.placeholderColor}
          keyboardType={keyboardType}
          multiline={multiline}
          style={[styles.input, multiline && styles.multilineInput, prefix ? styles.prefixedInput : null]}
          autoCapitalize={autoCapitalize ?? (keyboardType === "decimal-pad" || keyboardType === "numbers-and-punctuation" || keyboardType === "email-address" || keyboardType === "phone-pad" ? "none" : "sentences")}
          autoComplete={autoComplete}
          onFocus={onFocus}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl * 2,
  },
  sectionLabel: {
    color: colors.secondary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: spacing.md,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.lg,
  },
  field: {
    marginBottom: spacing.md,
  },
  appendRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    backgroundColor: theme.controls.input.backgroundColor,
    borderWidth: 1,
    borderColor: theme.controls.input.borderColor,
    borderRadius: theme.controls.input.borderRadius,
  },
  appendInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: spacing.md,
    color: theme.controls.input.textColor,
    fontSize: 14,
  },
  addControl: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  chip: {
    minHeight: 44,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: spacing.md,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipText: {
    flexShrink: 1,
    color: colors.textSecondary,
    fontSize: 12,
  },
  chipRemove: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  friendSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  helperText: {
    color: colors.muted,
    fontSize: 11,
  },
  friendCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  friendCardError: {
    borderColor: colors.error,
  },
  friendCardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  friendSummaryButton: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  friendSummary: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  friendRemove: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  friendFields: {
    marginTop: spacing.sm,
  },
  suggestionList: {
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.backgroundElevated,
    overflow: "hidden",
  },
  suggestion: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  suggestionText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  errorText: {
    color: colors.error,
    fontSize: 12,
    marginBottom: spacing.sm,
  },
  currencyField: {
    marginBottom: spacing.md,
  },
  currencyOptions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  currencyOption: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.xs,
  },
  currencyOptionSelected: {
    borderColor: colors.primary,
    backgroundColor: "rgba(212, 175, 55, 0.1)",
  },
  currencyCode: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  currencyCodeSelected: {
    color: colors.accent,
  },
  currencyName: {
    color: colors.muted,
    fontSize: 9,
    marginTop: 2,
  },
  currencyNameSelected: {
    color: colors.textSecondary,
  },
  fieldLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: spacing.xs,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    backgroundColor: theme.controls.input.backgroundColor,
    borderWidth: 1,
    borderColor: theme.controls.input.borderColor,
    borderRadius: theme.controls.input.borderRadius,
  },
  multilineWrap: {
    alignItems: "flex-start",
  },
  prefix: {
    color: colors.secondary,
    fontSize: 15,
    paddingLeft: spacing.md,
  },
  input: {
    flex: 1,
    minHeight: 46,
    color: theme.controls.input.textColor,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
  },
  prefixedInput: {
    paddingLeft: spacing.xs,
  },
  multilineInput: {
    minHeight: 96,
    textAlignVertical: "top",
  },
  photoSection: {
    marginBottom: spacing.md,
  },
  photoHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  photoCount: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  photoButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  photoButtonText: {
    color: colors.secondary,
    fontSize: 12,
    fontWeight: "700",
  },
  photoList: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  photoWrap: {
    width: 92,
    height: 92,
    position: "relative",
  },
  photoPreview: {
    width: "100%",
    height: "100%",
    backgroundColor: colors.surface,
    borderRadius: 8,
  },
  removePhoto: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    backgroundColor: "rgba(5, 5, 5, 0.82)",
  },
  submitButton: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: theme.controls.button.backgroundColor,
    borderRadius: theme.controls.button.borderRadius,
    marginTop: spacing.md,
  },
  disabled: {
    opacity: 0.6,
  },
  submitText: {
    color: theme.controls.button.textColor,
    fontSize: 14,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
});
