export const EMAIL_OTP_LENGTH = 6;
export const EMAIL_OTP_RESEND_SECONDS = 60;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
}

export function normalizeOtp(value: string): string {
  return value.replace(/\D/g, "").slice(0, EMAIL_OTP_LENGTH);
}

export function isValidOtp(value: string): boolean {
  return /^\d{6}$/.test(value);
}

export function resendSecondsRemaining(sentAt: number, now = Date.now()): number {
  if (!Number.isFinite(sentAt)) return 0;
  return Math.max(
    0,
    Math.ceil((sentAt + EMAIL_OTP_RESEND_SECONDS * 1000 - now) / 1000),
  );
}

type OtpAuth = {
  signInWithOtp(input: {
    email: string;
    options: { shouldCreateUser: true };
  }): Promise<{ error: unknown }>;
  verifyOtp(input: {
    email: string;
    token: string;
    type: "email";
  }): Promise<{ error: unknown }>;
};

export async function sendEmailOtp(auth: OtpAuth, email: string): Promise<void> {
  const { error } = await auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });
  if (error) throw error;
}

export async function verifyEmailOtp(
  auth: OtpAuth,
  email: string,
  token: string,
): Promise<void> {
  const { error } = await auth.verifyOtp({ email, token, type: "email" });
  if (error) throw error;
}

type AuthErrorLike = {
  message?: unknown;
  status?: unknown;
  code?: unknown;
};

export function emailOtpErrorMessage(error: unknown): string {
  const value = typeof error === "object" && error !== null
    ? error as AuthErrorLike
    : {};
  const message = typeof value.message === "string" ? value.message.toLowerCase() : "";
  const status = typeof value.status === "number" ? value.status : undefined;

  if (status === 429 || message.includes("rate limit") || message.includes("too many")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (
    message.includes("expired")
    || message.includes("invalid")
    || message.includes("otp")
    || message.includes("token")
  ) {
    return "That code is invalid or expired. Check the latest email and try again.";
  }
  if (message.includes("network") || message.includes("fetch")) {
    return "The network is unavailable. Please try again.";
  }
  return "Email sign-in is temporarily unavailable. Please try again.";
}
