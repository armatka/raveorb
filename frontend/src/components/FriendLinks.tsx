import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { friendDisplayName, friendMatchKey } from "../lib/nightPeople";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import type { NightFriend } from "../types/Night";

export function openFriend(nameOrKey: string) {
  const key = nameOrKey.trim().replace(/^@/, "").toLocaleLowerCase();
  if (key) router.push({ pathname: "/friend/[name]", params: { name: key } });
}

export function FriendLinks({ friends, compact = false }: { friends: NightFriend[]; compact?: boolean }) {
  const seen = new Set<string>();
  const unique = friends.filter((friend) => {
    const key = friendMatchKey(friend);
    if (!key || !friendDisplayName(friend) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return (
    <View style={styles.row}>
      {unique.map((friend) => (
        <Pressable key={friend.id} onPress={() => openFriend(friendMatchKey(friend))} style={[styles.link, compact && styles.compact]} accessibilityRole="link" accessibilityLabel={`View shared history with ${friendDisplayName(friend)}`}>
          <Text style={styles.text}>{friendDisplayName(friend)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  link: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.sm, backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderWidth: 1, borderRadius: 8, maxWidth: "100%" },
  compact: { backgroundColor: "transparent" },
  text: { color: colors.secondary, fontSize: 12, fontWeight: "600" },
});