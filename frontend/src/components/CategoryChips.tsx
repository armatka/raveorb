import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ConsumableCategory } from "../types/Night";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";

const categories: { value: ConsumableCategory; label: string }[] = [
  { value: "food", label: "Food" },
  { value: "alcohol", label: "Alcohol" },
  { value: "cigarettes", label: "Cigarettes" },
  { value: "drugs", label: "Drugs" },
  { value: "other", label: "Other" },
];

type CategoryChipsProps = {
  selected: ConsumableCategory | "";
  onSelect: (category: ConsumableCategory) => void;
};

export function CategoryChips({ selected, onSelect }: CategoryChipsProps) {
  return (
    <View style={styles.row}>
      {categories.map(({ value, label }) => {
        const checked = selected === value;
        return (
          <Pressable
            key={value}
            onPress={() => onSelect(value)}
            style={[styles.chip, checked && styles.selected]}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            accessibilityLabel={label}
          >
            <Text style={[styles.text, checked && styles.selectedText]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  chip: { minHeight: 40, justifyContent: "center", paddingHorizontal: spacing.md, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  selected: { borderColor: colors.primary, backgroundColor: "rgba(212, 175, 55, 0.12)" },
  text: { color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  selectedText: { color: colors.accent },
});
