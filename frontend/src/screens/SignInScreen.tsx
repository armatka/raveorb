import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Screen } from "../components/Screen";
import { ScreenHeader } from "../components/ScreenHeader";
import {
  EMAIL_OTP_LENGTH,
  emailOtpErrorMessage,
  isValidEmail,
  isValidOtp,
  normalizeEmail,
  normalizeOtp,
  resendSecondsRemaining,
  sendEmailOtp,
  verifyEmailOtp,
} from "../lib/emailOtp";
import { goBackOrReplace } from "../lib/navigation";
import { lastEmailStorage } from "../lib/lastEmailStorage";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";

export default function SignInScreen() {
  if (!isSupabaseConfigured || !supabase) {
    return (
      <Screen edges={["left", "right", "bottom"]} contentContainerStyle={styles.content}>
        <ScreenHeader title="Sign in" onBack={() => goBackOrReplace("/my-raveorb")} />
        <Text style={styles.title}>Sign-in is unavailable.</Text>
        <Text style={styles.intro}>
          This app build is missing its Supabase configuration. You can continue using RaveOrb without an account.
        </Text>
      </Screen>
    );
  }

  return <SignInForm client={supabase} />;
}

function SignInForm({ client }: { client: NonNullable<typeof supabase> }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const emailEditedRef = useRef(false);

  useEffect(() => {
    let active = true;
    void lastEmailStorage.get().then((lastEmail) => {
      if (active && lastEmail && !emailEditedRef.current) setEmail(lastEmail);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (sentAt === null) return;
    const tick = () => setCooldown(resendSecondsRemaining(sentAt));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sentAt]);

  const sendCode = async () => {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy("send");
    setError("");
    try {
      await sendEmailOtp(client.auth, normalized);
      setEmail(normalized);
      setCode("");
      setStep("code");
      setSentAt(Date.now());
    } catch (cause) {
      setError(emailOtpErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const verifyCode = async () => {
    if (!isValidOtp(code)) {
      setError(`Enter the ${EMAIL_OTP_LENGTH}-digit code from your email.`);
      return;
    }
    setBusy("verify");
    setError("");
    try {
      await verifyEmailOtp(client.auth, email, code);
      await lastEmailStorage.save(email);
      router.replace("/my-raveorb");
    } catch (cause) {
      setError(emailOtpErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen edges={["left", "right", "bottom"]} scrollable contentContainerStyle={styles.content}>
      <ScreenHeader title="Sign in" onBack={() => goBackOrReplace("/my-raveorb")} />
      <Text style={styles.eyebrow}>OPTIONAL ACCOUNT</Text>
      <Text style={styles.title}>Keep signing in simple.</Text>
      <Text style={styles.intro}>
        Sign in with a six-digit email code. Everything you already use remains available without an account.
      </Text>

      {step === "email" ? (
        <>
          <Text style={styles.label}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={(value) => {
              emailEditedRef.current = true;
              setEmail(value);
              setError("");
            }}
            placeholder="you@example.com"
            placeholderTextColor={colors.muted}
            keyboardType="email-address"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            editable={busy === null}
            style={styles.input}
            accessibilityLabel="Email address"
          />
          <Text style={styles.helper}>We’ll email a code that expires shortly. No password required.</Text>
          <Pressable
            onPress={() => { void sendCode(); }}
            disabled={busy !== null}
            style={[styles.primaryButton, busy !== null && styles.disabled]}
            accessibilityRole="button"
            accessibilityLabel="Send sign-in code"
          >
            {busy === "send"
              ? <ActivityIndicator color={colors.background} />
              : <Text style={styles.primaryButtonText}>Send sign-in code</Text>}
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.codeSent}>
            Enter the six-digit code sent to <Text style={styles.email}>{email}</Text>.
          </Text>
          <Text style={styles.label}>Six-digit code</Text>
          <TextInput
            value={code}
            onChangeText={(value) => {
              setCode(normalizeOtp(value));
              setError("");
            }}
            placeholder="000000"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            inputMode="numeric"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={EMAIL_OTP_LENGTH}
            editable={busy === null}
            style={[styles.input, styles.codeInput]}
            accessibilityLabel="Six-digit sign-in code"
          />
          <Pressable
            onPress={() => { void verifyCode(); }}
            disabled={busy !== null}
            style={[styles.primaryButton, busy !== null && styles.disabled]}
            accessibilityRole="button"
            accessibilityLabel="Verify sign-in code"
          >
            {busy === "verify"
              ? <ActivityIndicator color={colors.background} />
              : <Text style={styles.primaryButtonText}>Verify code</Text>}
          </Pressable>
          <View style={styles.secondaryActions}>
            <Pressable
              onPress={() => { void sendCode(); }}
              disabled={busy !== null || cooldown > 0}
              accessibilityRole="button"
              accessibilityLabel="Resend sign-in code"
              style={styles.textButton}
            >
              <Text style={[styles.linkText, (busy !== null || cooldown > 0) && styles.disabledText]}>
                {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setStep("email");
                setCode("");
                setError("");
              }}
              disabled={busy !== null}
              accessibilityRole="button"
              accessibilityLabel="Change email address"
              style={styles.textButton}
            >
              <Text style={styles.linkText}>Change email</Text>
            </Pressable>
          </View>
        </>
      )}

      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.error} />
          <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 560, alignSelf: "center", paddingBottom: spacing.xxl * 2 },
  eyebrow: { color: colors.secondary, fontSize: 11, fontWeight: "700", marginHorizontal: spacing.lg, marginTop: spacing.md },
  title: { color: colors.text, fontSize: 28, fontWeight: "700", marginHorizontal: spacing.lg, marginTop: spacing.xs },
  intro: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginHorizontal: spacing.lg, marginTop: spacing.md, marginBottom: spacing.xl },
  codeSent: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  email: { color: colors.text, fontWeight: "700" },
  label: { color: colors.textSecondary, fontSize: 12, fontWeight: "700", marginHorizontal: spacing.lg, marginBottom: spacing.xs },
  input: { minHeight: 52, color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 8, marginHorizontal: spacing.lg, paddingHorizontal: spacing.md, fontSize: 15 },
  codeInput: { fontSize: 28, fontWeight: "700", letterSpacing: 10, textAlign: "center" },
  helper: { color: colors.muted, fontSize: 12, lineHeight: 18, marginHorizontal: spacing.lg, marginTop: spacing.sm },
  primaryButton: { minHeight: 50, alignItems: "center", justifyContent: "center", marginHorizontal: spacing.lg, marginTop: spacing.lg, borderRadius: 8, backgroundColor: colors.primary },
  primaryButtonText: { color: colors.background, fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.6 },
  secondaryActions: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.sm },
  textButton: { minHeight: 44, justifyContent: "center" },
  linkText: { color: colors.secondary, fontSize: 13, fontWeight: "700" },
  disabledText: { color: colors.muted },
  errorBox: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.lg, padding: spacing.md, borderRadius: 8, backgroundColor: "rgba(232, 120, 120, 0.10)" },
  errorText: { flex: 1, color: colors.error, fontSize: 13, lineHeight: 19 },
});
