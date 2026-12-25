export const AUTHORIZED_ADMIN_OTP_EMAIL =
  ((import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_ADMIN_EMAIL ||
    (typeof process !== 'undefined' ? process.env?.VITE_ADMIN_EMAIL || process.env?.ADMIN_EMAIL : undefined) ||
    'youngblizz74@gmail.com').trim().toLowerCase();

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
    return 'Kuingia kwa barua pepe na nenosiri bado hakujawashwa kwenye Firebase Console (Authentication → Sign-in method → Email/Password). Tafadhali tumia "Continue with Google".';
  }
  if (combined.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" haijaidhinishwa kwenye Firebase Console (Authentication → Settings → Authorized domains). Tafadhali ongeza "${host}" ili kuwezesha sign-in.`;
  }
  if (combined.includes('popup-blocked')) {
    return 'Dirisha la Google Sign-In limezuiwa na browser (popup blocked). Tafadhali ruhusu popups kwenye browser yako au fungua link kwenye browser ya kawaida.';
  }
  if (combined.includes('cancelled-popup-request')) {
    return 'Ombi la sign-in limekatishwa. Tafadhali bonyeza Continue with Google mara moja na usubiri dirisha lifunguke.';
  }
  if (combined.includes('popup-closed-by-user')) {
    return 'Dirisha la Google Sign-In lilifungwa kabla ya kukamilisha kuingia.';
  }
  if (combined.includes('account-exists-with-different-credential')) {
    return 'Akaunti yenye barua pepe hii tayari ipo kwa njia nyingine (kama Google). Tafadhali bonyeza Continue with Google.';
  }
  if (combined.includes('email-already-in-use')) {
    return 'Barua pepe (email) hii tayari ina akaunti. Tafadhali bonyeza "Ingia" au bonyeza "Umesahau nenosiri?" ili kuweka nenosiri jipya.';
  }
  if (combined.includes('weak-password')) {
    return 'Nenosiri (password) lazima liwe na angalau herufi au namba 6.';
  }
  if (
    combined.includes('invalid-credential') ||
    combined.includes('wrong-password') ||
    combined.includes('user-not-found')
  ) {
    if (context === 'admin') {
      return 'Barua pepe au nenosiri si sahihi, au akaunti hii hutumia Google Sign-In. Tumia Continue with Google au bonyeza "Forgot password?".';
    }
    return 'Barua pepe au nenosiri si sahihi. Kama bado huna akaunti kwenye Vortex, bonyeza tab ya "Jisajili" hapo juu. Au tumia "Continue with Google".';
  }
  if (combined.includes('too-many-requests')) {
    return 'Majaribio yamekuwa mengi mno kwa muda mfupi. Tafadhali subiri dakika chache kisha ujaribu tena.';
  }
  if (combined.includes('invalid-email')) {
    return 'Tafadhali weka barua pepe (email) iliyo sahihi.';
  }
  if (combined.includes('network-request-failed')) {
    return 'Hitilafu ya mtandao kufikia seva za Firebase. Tafadhali kagua internet yako na ujaribu tena.';
  }
  if (combined.includes('user-disabled')) {
    return 'Akaunti hii imesitishwa na msimamizi wa mfumo.';
  }
  return raw.replace(/^Firebase:\s*/i, '');
}
