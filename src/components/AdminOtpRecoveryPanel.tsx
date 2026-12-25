import { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { adminAuth as auth } from '../lib/firebase';
import {
  AUTHORIZED_ADMIN_OTP_EMAIL,
  formatFriendlyAuthError,
  isAuthorizedAdminOtpEmail,
  requestAdminOtpCode,
  verifyAdminOtpCode,
} from '../lib/adminOtpService';
import { OtpCodeInput } from './OtpCodeInput';

interface AdminOtpRecoveryPanelProps {
  initialEmail?: string;
  onBack: () => void;
}

export function AdminOtpRecoveryPanel({
  initialEmail = '',
  onBack,
}: AdminOtpRecoveryPanelProps) {
  const [step, setStep] = useState<'request' | 'verify' | 'done'>('request');
  const [email, setEmail] = useState(initialEmail || AUTHORIZED_ADMIN_OTP_EMAIL);
  const [otpCode, setOtpCode] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('y*******4@gmail.com');
  const [busy, setBusy] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [providerMissing, setProviderMissing] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [otpError, setOtpError] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setNotice('');
    setOtpError(false);

    const trimmed = email.trim().toLowerCase();
    if (!isAuthorizedAdminOtpEmail(trimmed)) {
      setError(
        `OTP recovery is restricted strictly to ${AUTHORIZED_ADMIN_OTP_EMAIL} only.`
      );
      return;
    }

    setBusy(true);
    try {
      const res = await requestAdminOtpCode(trimmed);
      if (!res.sent) {
        if (res.provider === 'unconfigured' || res.provider === 'resend' || res.provider === 'sendgrid') {
          setProviderMissing(true);
        }
        if (res.cooldownSec && res.cooldownSec > 0) {
          setCooldownSec(res.cooldownSec);
        }
        setError(res.error || 'Could not send OTP code.');
        return;
      }

      if (res.maskedEmail) setMaskedEmail(res.maskedEmail);
      setCooldownSec(res.cooldownSec || 60);
      setOtpCode('');
      setStep('verify');
      setNotice(
        res.message ||
          `A 6-digit OTP code has been sent to ${res.maskedEmail || maskedEmail}.`
      );
    } catch {
      setError('Network error while requesting OTP code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendDirectResetLink = async () => {
    setError('');
    setNotice('');
    const trimmed = email.trim().toLowerCase();
    if (!isAuthorizedAdminOtpEmail(trimmed)) {
      setError(
        `Admin password reset is restricted strictly to ${AUTHORIZED_ADMIN_OTP_EMAIL} only.`
      );
      return;
    }

    setSendingLink(true);
    try {
      await sendPasswordResetEmail(auth, AUTHORIZED_ADMIN_OTP_EMAIL);
      setNotice(
        `A secure password reset link has been sent to ${AUTHORIZED_ADMIN_OTP_EMAIL}. Check your inbox and spam folder.`
      );
      setStep('done');
    } catch (err) {
      setError(formatFriendlyAuthError(err, 'admin'));
    } finally {
      setSendingLink(false);
    }
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    const codeToCheck = (codeOverride ?? otpCode).replace(/\D/g, '');
    if (codeToCheck.length !== 6) {
      setOtpError(true);
      setError('Please enter all 6 digits of your OTP code.');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    setOtpError(false);

    try {
      const res = await verifyAdminOtpCode(AUTHORIZED_ADMIN_OTP_EMAIL, codeToCheck);
      if (!res.verified) {
        setOtpError(true);
        setError(res.error || 'Invalid OTP code.');
        return;
      }

      // OTP verified — trigger real Firebase password reset link so admin sets a new password securely
      try {
        await sendPasswordResetEmail(auth, AUTHORIZED_ADMIN_OTP_EMAIL);
        setNotice(
          `OTP verified. A password reset link has been sent to ${AUTHORIZED_ADMIN_OTP_EMAIL} so you can set a new password right away.`
        );
      } catch (err) {
        setNotice(
          `OTP verified for ${AUTHORIZED_ADMIN_OTP_EMAIL}. Note: ${formatFriendlyAuthError(err, 'admin')}`
        );
      }
      setStep('done');
    } catch {
      setOtpError(true);
      setError('Network error while verifying OTP code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 text-left">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </button>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/10 border border-amber-400/30 text-[10px] font-semibold text-amber-300">
          <Lock className="w-3 h-3" />
          Admin Only
        </span>
      </div>

      {step === 'request' && (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-white">Admin OTP Recovery</h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Enter the authorized administrator email to receive a 6-digit OTP verification notification. Strictly restricted to{' '}
              <span className="text-emerald-400 font-medium">{AUTHORIZED_ADMIN_OTP_EMAIL}</span> only.
            </p>
          </div>

          <label className="block">
            <span className="text-xs text-[#9CA3AF]">Administrator Email</span>
            <div className="relative mt-1.5">
              <Mail className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                placeholder={AUTHORIZED_ADMIN_OTP_EMAIL}
                className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/15 focus:border-emerald-400 rounded-xl text-sm text-white placeholder:text-[#6B7280] outline-none"
              />
            </div>
          </label>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || sendingLink || cooldownSec > 0}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            {cooldownSec > 0 ? `Wait ${cooldownSec}s` : 'Send 6-Digit OTP Code'}
          </button>

          <button
            type="button"
            onClick={handleSendDirectResetLink}
            disabled={sendingLink || busy}
            className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-60 ${
              providerMissing
                ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/40 text-amber-200'
                : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-white'
            }`}
          >
            {sendingLink ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Mail className="w-3.5 h-3.5 text-emerald-400" />
            )}
            Send Direct Reset Link to {AUTHORIZED_ADMIN_OTP_EMAIL}
          </button>

          <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
            Note: Password sign-in &amp; reset links require <strong className="text-white">Email/Password</strong> to be enabled in Firebase Console. If you normally sign in with Google, use <strong className="text-emerald-400">Continue with Google</strong>.
          </p>
        </form>
      )}

      {step === 'verify' && (
        <div className="space-y-5">
          <div className="space-y-1 text-center">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center mx-auto text-emerald-400 mb-2">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-white">Enter 6-Digit OTP Code</h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              We sent a verification code to{' '}
              <span className="text-white font-semibold font-mono">{maskedEmail}</span>.
              Type or paste the code into the boxes below.
            </p>
          </div>

          <OtpCodeInput
            value={otpCode}
            onChange={(next) => {
              setOtpCode(next);
              if (otpError) setOtpError(false);
              if (error) setError('');
            }}
            length={6}
            disabled={busy}
            error={otpError}
            onComplete={(completed) => {
              void handleVerifyOtp(completed);
            }}
          />

          {notice && (
            <p className="text-xs text-emerald-400 text-center leading-relaxed">{notice}</p>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 text-center leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleVerifyOtp()}
            disabled={busy || otpCode.replace(/\D/g, '').length !== 6}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            Verify OTP Code
          </button>

          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <button
              type="button"
              onClick={() => {
                setStep('request');
                setOtpCode('');
                setError('');
                setNotice('');
              }}
              className="hover:text-white transition-colors"
            >
              Change step
            </button>
            <button
              type="button"
              onClick={() => void handleRequestOtp()}
              disabled={busy || cooldownSec > 0}
              className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 disabled:text-[#6B7280] transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : 'Resend OTP'}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4 text-center py-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center mx-auto text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-white">Verification Complete</h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">{notice}</p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-sm font-semibold transition-colors"
          >
            Return to Sign In
          </button>
        </div>
      )}
    </div>
  );
}
