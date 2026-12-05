import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
  type Session,
  type User,
} from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { lastEmailStorage } from "./lastEmailStorage";
import { eraseLocalRaveOrbData } from "./localDataDeletion";
import { isSupabaseConfigured, supabase } from "./supabase";

type AuthContextValue = {
  configured: boolean;
  session: Session | null;
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
  deleteAccount: (eraseLocalData: boolean) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function accountDeletionErrorMessage(error: unknown): string {
  if (error instanceof FunctionsHttpError) {
    if (error.context?.status === 401) {
      return "Your session expired. Sign in again and retry.";
    }
    if (error.context?.status === 429) {
      return "Too many attempts. Please wait and try again.";
    }
  }
  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return "Could not connect. Check your network and try again.";
  }
  return "Account deletion failed. Please try again.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let active = true;
    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) console.error("Could not restore Supabase session", error.message);
        setSession(data.session);
      })
      .catch((error: unknown) => {
        if (active) console.error("Could not restore Supabase session", error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setLoading(false);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    configured: isSupabaseConfigured,
    session,
    user: session?.user ?? null,
    loading,
    signOut: async () => {
      if (!supabase) return;
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
    },
    deleteAccount: async (eraseLocalData) => {
      if (!supabase || !session) throw new Error("Account deletion is unavailable.");
      let result: Awaited<ReturnType<typeof supabase.functions.invoke>>;
      try {
        result = await supabase.functions.invoke("delete-account", { method: "POST" });
      } catch (error) {
        throw new Error(accountDeletionErrorMessage(error));
      }
      if (result.error) throw new Error(accountDeletionErrorMessage(result.error));
      if (!result.data || typeof result.data !== "object"
        || !("deleted" in result.data) || result.data.deleted !== true) {
        throw new Error(accountDeletionErrorMessage(null));
      }

      let localErasureFailed = false;
      if (eraseLocalData) {
        try {
          await eraseLocalRaveOrbData();
        } catch (error) {
          localErasureFailed = true;
          console.error("Could not erase all local RaveOrb data", error);
        }
      }
      await lastEmailStorage.clear();
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // The remote account is already deleted; local cleanup remains authoritative.
      }
      if (localErasureFailed) {
        console.error("Account deleted, but some local RaveOrb data may remain.");
      }
    },
  }), [session, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
