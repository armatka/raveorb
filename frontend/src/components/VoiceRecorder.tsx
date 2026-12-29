import { Ionicons } from "@expo/vector-icons";
import { AudioModule, AudioQuality, IOSOutputFormat, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { createNightEntryId } from "../lib/nightEntries";
import { acquireNightRecorder, releaseNightRecorder, stopNightPlayback } from "../lib/nightAudioSession";
import { discardStagedNightMedia, removeTemporaryNightMediaFile, stageNightVoiceNote } from "../lib/nightMediaStorage";
import { showAlert } from "../lib/showAlert";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import type { NightVoiceNote } from "../types/Night";

const MAX_RECORDING_MS = 10 * 60 * 1000;
const RECORDING_WARNING_MS = 9.5 * 60 * 1000;
const MAX_IMPORTED_AUDIO_BYTES = 50 * 1024 * 1024;
const VOICE_RECORDING_OPTIONS = {
  directory: "cache" as const,
  extension: ".m4a",
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 96000,
  android: {
    extension: ".m4a",
    outputFormat: "mpeg4" as const,
    audioEncoder: "aac" as const,
  },
  ios: {
    extension: ".m4a",
    sampleRate: 44100,
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
  },
  web: {
    mimeType: "audio/mp4",
    bitsPerSecond: 96000,
  },
};

type VoiceRecorderProps = {
  onComplete: (note: NightVoiceNote) => void;
  onRecordingChange: (recording: boolean) => void;
};

function formatDuration(durationMs: number): string {
  const seconds = Math.floor(Math.max(0, durationMs) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function showSettingsPrompt(title: string, message: string): void {
  if (Platform.OS === "web") {
    showAlert(title, message);
    return;
  }
  Alert.alert(title, message, [
    { text: "Not now", style: "cancel" },
    {
      text: "Open Settings",
      onPress: () => {
        Linking.openSettings().catch((error: unknown) => {
          console.error("Could not open app settings", error);
          showAlert("Settings unavailable", "Open your device settings to allow microphone access.");
        });
      },
    },
  ]);
}

export function VoiceRecorder({ onComplete, onRecordingChange }: VoiceRecorderProps) {
  const recorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [finishing, setFinishing] = useState(false);
  const [recordingActive, setRecordingActive] = useState(false);
  const [importing, setImporting] = useState(false);
  const recordingRef = useRef(false);
  const finalizingRef = useRef(false);
  const warningShownRef = useRef(false);
  const mountedRef = useRef(true);

  const finishRecording = useCallback(async () => {
    if (!recordingRef.current || finalizingRef.current) return;
    finalizingRef.current = true;
    recordingRef.current = false;
    setRecordingActive(false);
    setFinishing(true);
    const beforeStop = recorder.getStatus();

    try {
      if (beforeStop.isRecording) await recorder.stop();
      const afterStop = recorder.getStatus();
      const uri = afterStop.url ?? beforeStop.url;
      const durationMs = Math.max(beforeStop.durationMillis, afterStop.durationMillis);
      if (!uri || durationMs <= 0) throw new Error("The recording did not produce a playable audio file.");
      const fileName = await stageNightVoiceNote(uri);
      removeTemporaryNightMediaFile(uri);
      if (mountedRef.current) {
        onComplete({
          id: createNightEntryId("voice"),
          fileName,
          source: "recorded",
          durationMs: Math.min(durationMs, MAX_RECORDING_MS),
          createdAt: new Date().toISOString(),
        });
      } else {
        discardStagedNightMedia(fileName, "voice");
      }
    } catch (error) {
      console.error("Could not finalize Night voice recording", error);
      showAlert("Could not save recording", "The recording could not be finalized. Please try again.");
    } finally {
      releaseNightRecorder(recorder);
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: "mixWithOthers",
        });
      } catch (error) {
        console.error("Could not restore the playback audio session", error);
        showAlert("Audio session unavailable", "Restart audio playback to restore the normal audio session.");
      }
      finalizingRef.current = false;
      onRecordingChange(false);
      setFinishing(false);
    }
  }, [onComplete, onRecordingChange, recorder]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" && recordingRef.current) void finishRecording();
    });
    return () => subscription.remove();
  }, [finishRecording]);

  useEffect(() => {
    if (recordingRef.current && !recorderState.isRecording) void finishRecording();
  }, [finishRecording, recorderState.isRecording]);

  useEffect(() => {
    if (!recordingRef.current) return;
    if (recorderState.durationMillis >= RECORDING_WARNING_MS && !warningShownRef.current) {
      warningShownRef.current = true;
      showAlert("Recording nearly complete", "The voice memo will stop automatically at 10 minutes.");
    }
    if (recorderState.durationMillis >= MAX_RECORDING_MS) void finishRecording();
  }, [finishRecording, recorderState.durationMillis]);

  const startRecording = async () => {
    if (importing || finishing || recordingRef.current) return;
    if (Platform.OS === "web") {
      showAlert("Use the mobile app", "Voice recording is available in the RaveOrb iOS and Android apps.");
      return;
    }
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        showSettingsPrompt("Microphone permission needed", "Allow microphone access in Settings to record a private voice note.");
        return;
      }
      if (!acquireNightRecorder(recorder)) {
        showAlert("Recording already in progress", "Stop the other voice memo before starting a new one.");
        return;
      }
      stopNightPlayback();
      warningShownRef.current = false;
      await setAudioModeAsync({
        allowsRecording: true,
        allowsBackgroundRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        interruptionMode: "doNotMix",
      });
      await recorder.prepareToRecordAsync();
      recorder.record({ forDuration: MAX_RECORDING_MS / 1000 });
      recordingRef.current = true;
      setRecordingActive(true);
      onRecordingChange(true);
    } catch (error) {
      recordingRef.current = false;
      setRecordingActive(false);
      onRecordingChange(false);
      releaseNightRecorder(recorder);
      console.error("Could not start Night voice recording", error);
      showAlert("Could not start recording", "Check microphone access and try again.");
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: "mixWithOthers",
        });
      } catch (restoreError) {
        console.error("Could not restore the playback audio session", restoreError);
      }
    }
  };

  const attachAudioFile = async () => {
    if (recordingRef.current || finishing || importing) return;
    setImporting(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const fileSize = asset.size ?? new File(asset.uri).size;
      if (fileSize === null || fileSize === undefined) {
        showAlert("Could not check audio file", "Choose an audio file stored on this device so its size can be verified.");
        return;
      }
      if (fileSize > MAX_IMPORTED_AUDIO_BYTES) {
        showAlert("Audio file is too large", "Choose an audio file that is 50 MB or smaller.");
        return;
      }
      if (asset.mimeType && !asset.mimeType.startsWith("audio/")) {
        showAlert("Unsupported file", "Choose an audio recording file.");
        return;
      }

      const fileName = await stageNightVoiceNote(asset.uri);
      removeTemporaryNightMediaFile(asset.uri);
      if (!mountedRef.current) {
        discardStagedNightMedia(fileName, "voice");
        return;
      }
      onComplete({
        id: createNightEntryId("voice"),
        fileName,
        source: "imported",
        durationMs: 0,
        createdAt: new Date().toISOString(),
        title: asset.name.replace(/\.[^.]+$/, "").trim() || undefined,
      });
    } catch (error) {
      console.error("Could not attach Night audio file", error);
      showAlert("Could not attach audio", "Choose another audio file and try again.");
    } finally {
      setImporting(false);
    }
  };

  const recording = recordingActive || recorderState.isRecording;

  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        <Pressable
          onPress={recording ? finishRecording : startRecording}
          disabled={finishing || importing}
          style={[styles.actionButton, recording && styles.stopButton, (finishing || importing) && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel={recording ? "Stop voice memo recording" : "Record voice memo"}
        >
          <Ionicons name={recording ? "stop" : "mic-outline"} size={17} color={recording ? colors.text : colors.secondary} />
          <Text style={styles.actionText}>{recording ? "Stop" : "Record voice memo"}</Text>
        </Pressable>
        <Pressable
          onPress={attachAudioFile}
          disabled={recording || finishing || importing}
          style={[styles.actionButton, (recording || finishing || importing) && styles.disabled]}
          accessibilityRole="button"
          accessibilityLabel="Attach audio file"
        >
          <Ionicons name="document-attach-outline" size={17} color={colors.secondary} />
          <Text style={styles.actionText}>{importing ? "Attaching…" : "Attach audio file"}</Text>
        </Pressable>
      </View>
      {recording || finishing ? (
        <Text style={styles.status}>
          {finishing ? "Saving recording…" : `Recording ${formatDuration(recorderState.durationMillis)} · stops at 10:00`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: spacing.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  actionButton: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    backgroundColor: colors.surface,
  },
  stopButton: { backgroundColor: colors.error, borderColor: colors.error },
  disabled: { opacity: 0.6 },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  status: { color: colors.secondary, fontSize: 12, marginTop: spacing.sm },
});
