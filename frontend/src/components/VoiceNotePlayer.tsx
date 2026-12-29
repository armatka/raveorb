import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from "expo-audio";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { resolveNightVoiceNoteUri } from "../lib/nightMediaStorage";
import { registerNightPlayer } from "../lib/nightAudioSession";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import type { NightVoiceNote } from "../types/Night";
import { showAlert } from "../lib/showAlert";

type VoiceNotePlayerProps = {
  note: NightVoiceNote;
  editable?: boolean;
  onRename?: (title: string | undefined) => void;
  onDuration?: (durationMs: number) => void;
  onRemove?: () => void;
};

function formatDuration(durationMs: number): string {
  const seconds = Math.floor(Math.max(0, durationMs) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function VoiceNotePlayer({
  note,
  editable = false,
  onRename,
  onDuration,
  onRemove,
}: VoiceNotePlayerProps) {
  const player = useAudioPlayer(resolveNightVoiceNoteUri(note.fileName), { updateInterval: 350 });
  const status = useAudioPlayerStatus(player);

  useEffect(() => registerNightPlayer(player), [player]);

  useEffect(() => {
    if (status.isLoaded && status.duration > 0) onDuration?.(Math.round(status.duration * 1000));
  }, [note.durationMs, onDuration, status.duration, status.isLoaded]);

  const togglePlayback = async () => {
    if (status.playing) {
      player.pause();
      return;
    }
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        interruptionMode: "mixWithOthers",
      });
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    } catch (error) {
      console.error("Could not start Night voice-note playback", error);
      showAlert("Could not play voice note", "Try playing this recording again.");
    }
  };

  return (
    <View style={styles.card}>
      <Pressable
        onPress={togglePlayback}
        style={styles.playButton}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? "Pause voice note" : "Play voice note"}
      >
        <Ionicons name={status.playing ? "pause" : "play"} size={18} color={colors.background} />
      </Pressable>
      <View style={styles.details}>
        {editable ? (
          <TextInput
            value={note.title ?? ""}
            onChangeText={(title) => onRename?.(title.trim() ? title : undefined)}
            placeholder="Voice note title (optional)"
            placeholderTextColor={colors.muted}
            style={styles.titleInput}
            accessibilityLabel="Voice note title"
          />
        ) : (
          <Text style={styles.title}>{note.title?.trim() || new Date(note.createdAt).toLocaleString()}</Text>
        )}
        <Text style={styles.meta}>{formatDuration(status.duration > 0 ? status.duration * 1000 : note.durationMs)}</Text>
      </View>
      {editable && onRemove ? (
        <Pressable onPress={onRemove} style={styles.removeButton} accessibilityRole="button" accessibilityLabel="Remove voice note">
          <Ionicons name="close" size={17} color={colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  playButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  details: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 14, fontWeight: "600" },
  titleInput: {
    minHeight: 38,
    color: colors.text,
    fontSize: 14,
    paddingVertical: spacing.xs,
  },
  meta: { color: colors.muted, fontSize: 12 },
  removeButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
