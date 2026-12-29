import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type { ConsumableDraft } from "../lib/nightEntries";
import { CategoryChips } from "./CategoryChips";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { theme } from "../theme/theme";

type ConsumableCardProps = {
  entry: ConsumableDraft;
  index: number;
  onChange: (entry: ConsumableDraft) => void;
  onRemove: () => void;
};

export function ConsumableCard({ entry, index, onChange, onRemove }: ConsumableCardProps) {
  const update = (field: keyof Omit<ConsumableDraft, "id">, value: string) => onChange({ ...entry, [field]: value });

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Consumable {index + 1}</Text>
        <Pressable onPress={onRemove} style={styles.remove} accessibilityRole="button" accessibilityLabel={`Remove consumable ${index + 1}`}>
          <Ionicons name="trash-outline" size={17} color={colors.muted} />
        </Pressable>
      </View>
      <CategoryChips selected={entry.category} onSelect={(category) => update("category", category)} />
      <TextInput value={entry.item} onChangeText={(value) => update("item", value)} placeholder="Item" placeholderTextColor={theme.controls.input.placeholderColor} accessibilityLabel={`Consumable ${index + 1} item`} style={styles.input} />
      <View style={styles.splitRow}>
        <TextInput value={entry.amount} onChangeText={(value) => update("amount", value)} placeholder="Amount" placeholderTextColor={theme.controls.input.placeholderColor} accessibilityLabel={`Consumable ${index + 1} amount`} style={[styles.input, styles.splitInput]} />
        <TextInput value={entry.time} onChangeText={(value) => update("time", value)} placeholder="Time (free text)" placeholderTextColor={theme.controls.input.placeholderColor} accessibilityLabel={`Consumable ${index + 1} time`} style={[styles.input, styles.splitInput]} />
      </View>
      <TextInput value={entry.notes} onChangeText={(value) => update("notes", value)} placeholder="Notes (optional)" placeholderTextColor={theme.controls.input.placeholderColor} accessibilityLabel={`Consumable ${index + 1} notes`} multiline style={[styles.input, styles.multiline]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md, padding: spacing.md, gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 14, fontWeight: "700" },
  remove: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  splitRow: { flexDirection: "row", gap: spacing.sm },
  input: { minHeight: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: theme.controls.input.borderColor, borderRadius: theme.controls.input.borderRadius, backgroundColor: theme.controls.input.backgroundColor, color: theme.controls.input.textColor, fontSize: 14 },
  splitInput: { flex: 1, minWidth: 0 },
  multiline: { minHeight: 72, paddingVertical: spacing.sm, textAlignVertical: "top" },
});
