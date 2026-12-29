import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider } from "../lib/auth";
import { cleanupOrphanedNightMedia } from "../lib/nightMediaStorage";
import { nightsStorage } from "../lib/nightsStorage";

export default function RootLayout() {
  useEffect(() => {
    let active = true;
    nightsStorage.list()
      .then((nights) => cleanupOrphanedNightMedia(nights))
      .catch((error: unknown) => {
        if (active) console.error("Could not validate Nights before media cleanup", error);
      });
    return () => { active = false; };
  }, []);

  return (
    <AuthProvider>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false }} />
      </SafeAreaProvider>
    </AuthProvider>
  );
}
