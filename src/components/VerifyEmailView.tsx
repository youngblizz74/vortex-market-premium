import { useEffect, useMemo, useState } from 'react';
import { applyActionCode, checkActionCode } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MailCheck,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { confirmServerVerificationToken } from '../lib/api';
import { ensureUserDocuments } from '../lib/marketplaceService';

interface VerifyEmailViewProps {
  onBackToLogin: (prefillEmail?: string) => void;
  onGoHome: () => void;
}

function decodeEmailFromVerifyToken(token: string): string {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return '';
    const b64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const binary = atob(b64 + pad);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as { email?: unknown };
    return typeof parsed.email === 'string' ? parsed.email : '';
  } catch {
    return '';
  }
}

export function VerifyEmailView({ onBackToLogin, onGoHome }: VerifyEmailViewProps) {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const serverToken = (params.get('token') || '').trim();
  const oobCode = (params.get('oobCode') || '').trim();
  const mode = (params.get('mode') || '').trim();
  const alreadyVerifiedParam = params.get('verified') === '1';

  const [displayEmail, setDisplayEmail] = useState<string>(() =>
    serverToken ? decodeEmailFromVerifyToken(serverToken) : ''
  );
  const [confirming, setConfirming] = useState(false);
  const [checkingCode, setCheckingCode] = useState(Boolean(!serverToken && oobCode && mode === 'verifyEmail'));
  const [verified, setVerified] = useState(alreadyVerifiedParam);
  const [error, setError] = useState('');

  useEffect(() => {
    if (serverToken || !oobCode || mode !== 'verifyEmail') {
      setCheckingCode(false);
      return;
    }
    let mounted = true;
    checkActionCode(auth, oobCode)
      .then((info) => {
        if (mounted && info.data?.email) {
          setDisplayEmail(info.data.email);
        }
      })
      .catch(() => {
        if (mounted) {
          setError('Link hii ya uthibitisho imeisha muda au imeshatumika.');
        }
      })
      .finally(() => {
        if (mounted) setCheckingCode(false);
      });
    return () => {
      mounted = false;
    };
  }, [mode, oobCode, serverToken]);

  const hasValidAction = Boolean(serverToken || (oobCode && mode === 'verifyEmail'));

  const handleConfirmEmail = async () => {
    if (!hasValidAction || confirming) return;
    setConfirming(true);
    setError('');
    try {
      if (serverToken) {
        const res = await confirmServerVerificationToken(serverToken);
        if (res.email) {
          setDisplayEmail(res.email);
        }
        const currentUser = auth.currentUser;
        if (currentUser && res.uid && currentUser.uid === res.uid) {
          await ensureUserDocuments(currentUser, { emailVerified: true }).catch(() => {});
        }
      } else if (oobCode && mode === 'verifyEmail') {
        await applyActionCode(auth, oobCode);
        if (auth.currentUser) {
          await auth.currentUser.reload().catch(() => {});
          await ensureUserDocuments(auth.currentUser, { emailVerified: true }).catch(() => {});
        }
      }
      setVerified(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuthibitisha barua pepe. Tafadhali omba link mpya.'
      );
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0F13] text-[#F3F4F6] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-[#141720] border border-white/10 shadow-2xl overflow-hidden">
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#10B981]">
              <ShieldCheck className="w-4 h-4" />
              Email Verification
            </div>
            <button
              type="button"
              onClick={onGoHome}
              className="text-xs text-[#9CA3AF] hover:text-white transition-colors"
            >
              Marketplace
            </button>
          </div>

          {checkingCode ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#10B981] animate-spin mx-auto" />
              <p className="text-sm text-[#9CA3AF]">Checking verification link...</p>
            </div>
          ) : verified ? (
            <div className="space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7 text-[#10B981]" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-[#F3F4F6]">
                  Email Verified!
                </h1>
                <p className="text-sm text-[#9CA3AF] leading-relaxed">
                  Your email{displayEmail ? ` (${displayEmail})` : ''} has been verified successfully.
                  Your account is now active — click below to sign in.
                </p>
                <p className="text-xs text-[#6B7280] leading-relaxed">
                  Barua pepe yako imethibitishwa kikamilifu. Sasa unaweza kurudi kuingia kwenye akaunti yako.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onBackToLogin(displayEmail)}
                className="w-full py-3.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-sm font-bold transition-colors flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Login
              </button>
            </div>
          ) : hasValidAction ? (
            <div className="space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center">
                <MailCheck className="w-7 h-7 text-[#10B981]" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-[#F3F4F6]">
                  Confirm Your Email Address
                </h1>
                <p className="text-sm text-[#9CA3AF] leading-relaxed">
                  {displayEmail ? (
                    <>
                      Please confirm that <strong className="text-[#F3F4F6]">{displayEmail}</strong>{' '}
                      belongs to you in order to activate your account and continue to login.
                    </>
                  ) : (
                    'Click the Confirm Email button below to verify your email address and activate your account.'
                  )}
                </p>
                <p className="text-xs text-[#6B7280] leading-relaxed">
                  Bonyeza kitufe cha &ldquo;Confirm Email&rdquo; hapa chini ili kukamilisha uthibitisho wa akaunti yako.
                </p>
              </div>

              {error && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300 leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={confirming}
                onClick={handleConfirmEmail}
                className="w-full py-3.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] disabled:opacity-60 text-[#0D0F13] text-sm font-bold transition-colors flex items-center justify-center gap-2"
              >
                {confirming ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <MailCheck className="w-4 h-4" />
                    Confirm Email
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onBackToLogin(displayEmail)}
                className="w-full py-2.5 rounded-xl bg-[#1C202B] hover:bg-[#252A38] border border-white/10 text-xs font-semibold text-[#D1D5DB] transition-colors flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Login
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                <AlertTriangle className="w-7 h-7 text-amber-400" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-[#F3F4F6]">
                  Verification Link Required
                </h1>
                <p className="text-sm text-[#9CA3AF] leading-relaxed">
                  Open the confirmation email in your inbox and click the Confirm Email button inside that message to verify your account.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onBackToLogin('')}
                className="w-full py-3.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-sm font-bold transition-colors flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Login
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
