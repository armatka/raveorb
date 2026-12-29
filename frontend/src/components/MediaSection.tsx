import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { VoiceNotePlayer } from "./VoiceNotePlayer";
import { VoiceRecorder } from "./VoiceRecorder";
import type { NightVoiceNote } from "../types/Night";
import { resolveNightPhotoUri } from "../lib/nightMediaStorage";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";

type MediaSectionProps = {
  photos: string[];
  voiceNotes: NightVoiceNote[];
  onChoosePhotos: () => void;
  onTakePhoto: () => void;
  onAddVoiceNote: (note: NightVoiceNote) => void;
  onRecordingChange: (recording: boolean) => void;
  onRemovePhoto: (index: number) => void;
  onRemoveVoiceNote: (id: string) => void;
  onRenameVoiceNote: (id: string, title: string | undefined) => void;
  onVoiceDuration: (id: string, durationMs: number) => void;
};

export function MediaSection({
  photos,
  voiceNotes,
  onChoosePhotos,
  onTakePhoto,
  onAddVoiceNote,
  onRecordingChange,
  onRemovePhoto,
  onRemoveVoiceNote,
  onRenameVoiceNote,
  onVoiceDuration,
}: MediaSectionProps) {
  if (Platform.OS === "web") {
    return (
      <View style={styles.section}>
        <Text style={styles.heading}>Photos &amp; Voice</Text>
        <Text style={styles.meta}>Managed media is available in the iOS and Android apps.</Text>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>Photos &amp; Voice</Text>
          <Text style={styles.meta}>{photos.length} of 12 photos · Private to this device</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable onPress={onChoosePhotos} style={styles.actionButton} accessibilityRole="button" accessibilityLabel="Choose photos">
          <Ionicons name="image-outline" size={17} color={colors.secondary} />
          <Text style={styles.actionText}>Choose photos</Text>
        </Pressable>
        <Pressable onPress={onTakePhoto} style={styles.actionButton} accessibilityRole="button" accessibilityLabel="Take photo">
          <Ionicons name="camera-outline" size={17} color={colors.secondary} />
          <Text style={styles.actionText}>Take photo</Text>
        </Pressable>
      </View>
      {photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoList}>
          {photos.map((fileName, index) => (
            <View key={`${fileName}-${index}`} style={styles.photoWrap}>
              <Image
                source={{ uri: resolveNightPhotoUri(fileName) }}
                contentFit="cover"
                style={styles.photo}
                accessibilityLabel={`Selected photo ${index + 1}`}
              />
              <Pressable
                onPress={() => onRemovePhoto(index)}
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
      <View style={styles.voiceHeader}>
        <Text style={styles.subheading}>Voice notes</Text>
        <Text style={styles.meta}>10-minute recording limit · 50 MB import limit</Text>
      </View>
      <VoiceRecorder onComplete={onAddVoiceNote} onRecordingChange={onRecordingChange} />
      {voiceNotes.map((note) => (
        <VoiceNotePlayer
          key={note.id}
          note={note}
          editable
          onRename={(title) => onRenameVoiceNote(note.id, title)}
          onDuration={(durationMs) => onVoiceDuration(note.id, durationMs)}
          onRemove={() => onRemoveVoiceNote(note.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing.md },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm },
  heading: { color: colors.text, fontSize: 15, fontWeight: "700" },
  subheading: { color: colors.text, fontSize: 14, fontWeight: "600" },
  meta: { color: colors.muted, fontSize: 11, marginTop: 3 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  actionButton: {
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
  actionText: { color: colors.secondary, fontSize: 12, fontWeight: "700" },
  photoList: { gap: spacing.sm, paddingVertical: spacing.xs },
  photoWrap: { width: 92, height: 92, position: "relative" },
  photo: { width: "100%", height: "100%", backgroundColor: colors.surface, borderRadius: 8 },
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
  voiceHeader: { marginTop: spacing.md },
});
