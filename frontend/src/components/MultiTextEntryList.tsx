import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { createNightEntryId } from "../lib/nightEntries";
import type { NightTextEntry } from "../types/Night";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { theme } from "../theme/theme";

type MultiTextEntryListProps = {
  label: string;
  placeholder: string;
  entries: NightTextEntry[];
  onChange: (entries: NightTextEntry[]) => void;
};

export function MultiTextEntryList({ label, placeholder, entries, onChange }: MultiTextEntryListProps) {
  const addEntry = () => onChange([...entries, { id: createNightEntryId("entry"), text: "" }]);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.label}>{label}</Text>
        <Pressable onPress={addEntry} style={styles.addButton} accessibilityRole="button" accessibilityLabel={`Add ${label.toLowerCase()}`}>
          <Ionicons name="add" size={18} color={colors.secondary} />
          <Text style={styles.addText}>Add</Text>
        </Pressable>
      </View>
      {entries.map((entry, index) => (
        <View key={entry.id} style={styles.entry}>
          <TextInput
            value={entry.text}
            onChangeText={(text) => onChange(entries.map((item) => item.id === entry.id ? { ...item, text } : item))}
            placeholder={placeholder}
            placeholderTextColor={theme.controls.input.placeholderColor}
            multiline
            accessibilityLabel={`${label} ${index + 1}`}
            style={styles.input}
          />
          <Pressable
            onPress={() => onChange(entries.filter((item) => item.id !== entry.id))}
            style={styles.removeButton}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${label.toLowerCase()} ${index + 1}`}
          >
            <Ionicons name="close" size={17} color={colors.muted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing.md },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.xs },
  label: { color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  addButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.sm },
  addText: { color: colors.secondary, fontSize: 13, fontWeight: "600" },
  entry: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: theme.controls.input.borderColor,
    borderRadius: theme.controls.input.borderRadius,
    backgroundColor: theme.controls.input.backgroundColor,
  },
  input: { flex: 1, minHeight: 76, padding: spacing.md, color: theme.controls.input.textColor, fontSize: 14, textAlignVertical: "top" },
  removeButton: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
