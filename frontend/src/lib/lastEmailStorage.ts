import AsyncStorage from "@react-native-async-storage/async-storage";

import { normalizeEmail } from "./emailOtp";

const KEY = "raveorb.auth.last-email.v1";

export const lastEmailStorage = {
  async get(): Promise<string> {
    try {
      return normalizeEmail((await AsyncStorage.getItem(KEY)) ?? "");
    } catch {
      return "";
    }
  },
  async save(email: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEY, normalizeEmail(email));
    } catch {
      // Remembering the email is optional and must not interrupt sign-in.
    }
  },
  async clear(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEY);
    } catch {
      // Account deletion remains authoritative even if local cleanup fails.
    }
  },
};
