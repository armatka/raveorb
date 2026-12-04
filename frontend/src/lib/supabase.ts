import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

type AuthStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const inertStorage: AuthStorage = {
  getItem: () => Promise.resolve(null),
  setItem: () => Promise.resolve(),
  removeItem: () => Promise.resolve(),
};

export function getAuthStorage(
  platform = Platform.OS,
  hasWindow = typeof window !== "undefined",
): AuthStorage {
  return platform === "web" && !hasWindow ? inertStorage : AsyncStorage;
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (
  !isSupabaseConfigured
  && typeof __DEV__ !== "undefined"
  && __DEV__
) {
  const missing = [
    !supabaseUrl ? "EXPO_PUBLIC_SUPABASE_URL" : null,
    !supabaseAnonKey ? "EXPO_PUBLIC_SUPABASE_ANON_KEY" : null,
  ].filter(Boolean).join(", ");
  console.warn(`Supabase is not configured. Missing: ${missing}. Sign-in is unavailable.`);
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        storage: getAuthStorage(),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

type RefreshClient = Pick<SupabaseClient, "auth">;

export function configureNativeAuthRefresh(
  client: RefreshClient,
  platform = Platform.OS,
  currentState = AppState.currentState,
) {
  if (platform === "web") return () => {};

  const applyState = (state: string) => {
    if (state === "active") client.auth.startAutoRefresh();
    else client.auth.stopAutoRefresh();
  };
  applyState(currentState ?? "inactive");
  const subscription = AppState.addEventListener("change", applyState);
  return () => subscription.remove();
}

export const stopNativeAuthRefresh = supabase
  ? configureNativeAuthRefresh(supabase)
  : () => {};
