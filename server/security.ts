import crypto from 'crypto';
import {
  ADMIN_OTP_SECRET,
  DOWNLOAD_SECRET,
  VIP_RECEIPT_SECRET,
  isAuthorizedAdminEmail,
} from './config.ts';

export interface VerifiedAuthUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

export function isVerifiedAdminUser(user?: VerifiedAuthUser | null): boolean {
  if (!user || !user.emailVerified || typeof user.email !== 'string') {
    return false;
  }
  return isAuthorizedAdminEmail(user.email);
}

export function signVipPayload(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', VIP_RECEIPT_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyVipPayload<T extends Record<string, unknown>>(token: string): T | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expectedSig = crypto
    .createHmac('sha256', VIP_RECEIPT_SECRET)
    .update(parts[0])
    .digest('base64url');
  const actualBuf = Buffer.from(parts[1], 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as T & {
      exp?: number;
    };
    if (typeof data.exp === 'number' && Date.now() > data.exp) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function signDownloadToken(payload: {
  storageId: string;
  fileName: string;
  sha256: string;
  exp: number;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', DOWNLOAD_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyDownloadToken(token: string): {
  storageId: string;
  fileName: string;
  sha256: string;
  exp: number;
} | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expectedSig = crypto
    .createHmac('sha256', DOWNLOAD_SECRET)
    .update(parts[0])
    .digest('base64url');
  const actualBuf = Buffer.from(parts[1], 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
      storageId?: string;
      fileName?: string;
      sha256?: string;
      exp?: number;
    };
    if (
      !data.storageId ||
      !data.fileName ||
      typeof data.sha256 !== 'string' ||
      typeof data.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > data.exp) return null;
    return {
      storageId: data.storageId,
      fileName: data.fileName,
      sha256: data.sha256,
      exp: data.exp,
    };
  } catch {
    return null;
  }
}

export function hashOtpCode(email: string, code: string): string {
  return crypto
    .createHmac('sha256', ADMIN_OTP_SECRET)
    .update(`admin_otp:${email.trim().toLowerCase()}:${code}`)
    .digest('hex');
}

export function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailVerifyTokenPayload {
  uid: string;
  email: string;
  displayName?: string;
  purpose: 'verify' | 'resend';
  exp: number;
}

export function signEmailVerifyToken(payload: EmailVerifyTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_OTP_SECRET)
    .update(`email_verify:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyEmailVerifyToken(
  token: string,
  expectedPurpose: 'verify' | 'resend'
): EmailVerifyTokenPayload | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_OTP_SECRET)
    .update(`email_verify:${parts[0]}`)
    .digest('base64url');
  const actualBuf = Buffer.from(parts[1], 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const data = JSON.parse(
      Buffer.from(parts[0], 'base64url').toString('utf-8')
    ) as Partial<EmailVerifyTokenPayload>;
    if (
      !data.uid ||
      !data.email ||
      data.purpose !== expectedPurpose ||
      typeof data.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > data.exp) return null;
    return {
      uid: String(data.uid),
      email: String(data.email).trim().toLowerCase(),
      displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
      purpose: expectedPurpose,
      exp: data.exp,
    };
  } catch {
    return null;
  }
}

