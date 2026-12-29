import type { AudioPlayer, AudioRecorder } from "expo-audio";

let activeRecorder: AudioRecorder | null = null;
const players = new Set<AudioPlayer>();

export function acquireNightRecorder(recorder: AudioRecorder): boolean {
  if (activeRecorder) return false;
  activeRecorder = recorder;
  return true;
}

export function releaseNightRecorder(recorder: AudioRecorder): void {
  if (activeRecorder === recorder) activeRecorder = null;
}

export function registerNightPlayer(player: AudioPlayer): () => void {
  players.add(player);
  return () => players.delete(player);
}

export function stopNightPlayback(): void {
  for (const player of players) {
    if (player.playing) player.pause();
  }
}
