import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, Paths } from "expo-file-system";
import { Platform } from "react-native";

export const RAVEORB_STORAGE_KEYS = [
  "raveorb.nights.v1",
  "raveorb.nights.v1.backup-pre-migration",
  "raveorb.nights.v1.backup-pre-friends",
  "raveorb.preferences.v2",
  "raveorb.preferences.v1",
  "raveorb.followed-artists.v1",
  "raveorb.event-statuses.v1",
  "raveorb.calendar-links.v1",
  "raveorb.not-interested.v1",
  "raveorb.orbit.dismissed-year.v1",
  "raveorb.wrapped.dismissed-year.v1",
  "raveorb.sample-event.v1",
  "raveorb.sample-festival.v1",
] as const;

export const RAVEORB_STORAGE_PREFIXES = [
  "raveorb.festival-plan.v1.",
  "raveorb.night-of.v1.",
] as const;

export async function eraseLocalRaveOrbData(): Promise<void> {
  const allKeys = await AsyncStorage.getAllKeys();
  const keys = [
    ...new Set([
      ...allKeys.filter((key) =>
        RAVEORB_STORAGE_KEYS.includes(key as typeof RAVEORB_STORAGE_KEYS[number])
      ),
      ...allKeys.filter((key) =>
        RAVEORB_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
      ),
    ]),
  ];
  if (keys.length) await AsyncStorage.multiRemove(keys);

  if (Platform.OS !== "web") {
    for (const directoryName of ["night-photos", "night-audio"]) {
      const directory = new Directory(Paths.document, directoryName);
      if (directory.exists) directory.delete();
    }
  }
}
