export const AUTHORIZED_ADMIN_OTP_EMAIL = 'youngblizz74@gmail.com';

export interface AdminOtpStatusResponse {
  restrictedEmail: string;
  maskedEmail: string;
  emailProviderConfigured: boolean;
  provider: 'resend' | 'sendgrid' | 'unconfigured';
}

export interface AdminOtpRequestResponse {
  sent: boolean;
  provider?: 'resend' | 'sendgrid' | 'unconfigured';
  maskedEmail?: string;
  expiresInSec?: number;
  cooldownSec?: number;
  message?: string;
  error?: string;
}

export interface AdminOtpVerifyResponse {
  verified: boolean;
  email?: string;
  resetTicket?: string;
  message?: string;
  error?: string;
  attemptsLeft?: number;
}

export function isAuthorizedAdminOtpEmail(email: string): boolean {
  return email.trim().toLowerCase() === AUTHORIZED_ADMIN_OTP_EMAIL;
}

export async function fetchAdminOtpStatus(): Promise<AdminOtpStatusResponse> {
  const resp = await fetch('/api/auth/admin-otp/status');
  if (!resp.ok) {
    throw new Error('Unable to check OTP delivery status.');
  }
  return (await resp.json()) as AdminOtpStatusResponse;
}

export async function requestAdminOtpCode(email: string): Promise<AdminOtpRequestResponse> {
  const resp = await fetch('/api/auth/admin-otp/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
  const data = (await resp.json()) as AdminOtpRequestResponse;
  if (!resp.ok) {
    return {
      sent: false,
      provider: data.provider,
      maskedEmail: data.maskedEmail,
      cooldownSec: data.cooldownSec,
      error: data.error || 'Could not send OTP code.',
    };
  }
  return data;
}

export async function verifyAdminOtpCode(
  email: string,
  code: string
): Promise<AdminOtpVerifyResponse> {
  const resp = await fetch('/api/auth/admin-otp/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
  });
  const data = (await resp.json()) as AdminOtpVerifyResponse;
  if (!resp.ok) {
    return {
      verified: false,
      attemptsLeft: data.attemptsLeft,
      error: data.error || 'OTP verification failed.',
    };
  }
  return data;
}

export function formatFriendlyAuthError(
  err: unknown,
  context: 'market' | 'admin' = 'market'
): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const raw = err instanceof Error ? err.message : 'Authentication failed.';
  const combined = `${code} ${raw}`;

  if (combined.includes('operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → enable Email/Password), or use Continue with Google.';
  }
  if (combined.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not yet authorized in Firebase Console (Authentication → Settings → Authorized domains). Add "${host}" there to enable Sign-In.`;
  }
  if (combined.includes('popup-blocked')) {
    return 'Google sign-in popup was blocked by your browser. Allow popups for this site or open the page in a normal browser tab and try again.';
  }
  if (combined.includes('cancelled-popup-request')) {
    return 'Sign-in popup request was superseded. Click Continue with Google once and wait for the Google window.';
  }
  if (combined.includes('popup-closed-by-user')) {
    return 'Google sign-in window was closed before completing.';
  }
  if (combined.includes('account-exists-with-different-credential')) {
    return 'An account with this email already exists using another sign-in method (such as Google). Please use Continue with Google.';
  }
  if (combined.includes('email-already-in-use')) {
    return 'An account with this email already exists. Sign in or click "Forgot password?" below to reset it.';
  }
  if (combined.includes('weak-password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (combined.includes('invalid-credential') || combined.includes('wrong-password') || combined.includes('user-not-found')) {
    if (context === 'admin') {
      return 'Invalid email/password, or this account uses Google Sign-In (no password set yet). Use Continue with Google or click "Forgot password?" below.';
    }
    return 'Invalid email/password, or this email was registered via Google Sign-In. Try Continue with Google or click "Forgot password?" below.';
  }
  if (combined.includes('too-many-requests')) {
    return 'Too many failed attempts. Please wait a few minutes and try again.';
  }
  if (combined.includes('invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (combined.includes('network-request-failed')) {
    return 'Network error while reaching Firebase Auth. Check your internet connection and try again.';
  }
  if (combined.includes('user-disabled')) {
    return 'This account has been disabled by an administrator.';
  }
  return raw.replace(/^Firebase:\s*/i, '');
}
