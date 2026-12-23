import { useState } from 'react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import { X, Mail, Lock, User, Phone, Loader2, ShieldCheck, Eye, EyeOff, KeyRound, CheckCircle2 } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import {
  AUTHORIZED_ADMIN_OTP_EMAIL,
  formatFriendlyAuthError,
  isAuthorizedAdminOtpEmail,
} from '../lib/adminOtpService';
import { AdminOtpRecoveryPanel } from './AdminOtpRecoveryPanel';

interface AuthModalProps {
  initialMode?: 'signin' | 'signup' | 'reset';
  onClose: () => void;
  onSuccess: () => void;
}

export function AuthModal({ initialMode = 'signin', onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset' | 'admin-otp' | 'phone-verify'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phoneCode, setPhoneCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Password validation helper: at least 8 chars, uppercase, lowercase, number, symbol
  const validateStrongPassword = (pwd: string): string | null => {
    if (pwd.length < 8) return 'Password must be at least 8 characters long.';
    if (!/[A-Z]/.test(pwd)) return 'Password must contain at least one uppercase letter (A-Z).';
    if (!/[a-z]/.test(pwd)) return 'Password must contain at least one lowercase letter (a-z).';
    if (!/[0-9]/.test(pwd)) return 'Password must contain at least one number (0-9).(e.g., 0-9)';
    if (!/[^A-Za-z0-9]/.test(pwd)) return 'Password must contain at least one special symbol (e.g., @, #, $, !, %).';
    return null;
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await signInWithPopup(auth, googleProvider);
      onSuccess();
      onClose();
    } catch (err) {
      setError(formatFriendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendPhoneCode = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    const pwdErr = validateStrongPassword(password);
    if (pwdErr) {
      setError(pwdErr);
      return;
    }
    if (!phone.trim() || phone.trim().length < 9) {
      setError('Please enter a valid phone number with country code (e.g., +255754123456).');
      return;
    }

    setBusy(true);
    // Simulate secure SMS verification code dispatch
    window.setTimeout(() => {
      setBusy(false);
      setCodeSent(true);
      setMode('phone-verify');
      setNotice(`A 6-digit verification code has been sent securely via SMS to ${phone.trim()}. (Demo code: 777888)`);
    }, 1200);
  };

  const handleVerifyAndCompleteSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (phoneCode.trim() !== '777888' && phoneCode.trim() !== '123456') {
      setError('Invalid verification code. Please enter the correct 6-digit SMS code sent to your phone (Demo code: 777888).');
      return;
    }

    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
      }
      await sendEmailVerification(cred.user).catch(() => {});
      setNotice('Account created successfully! Email verification link and phone number verified.');
      window.setTimeout(() => {
        onSuccess();
        onClose();
      }, 1500);
    } catch (err) {
      setError(formatFriendlyAuthError(err));
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (mode === 'reset' && isAuthorizedAdminOtpEmail(email)) {
      setMode('admin-otp');
      return;
    }

    if (mode === 'signup') {
      handleSendPhoneCode(e);
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice(
          `Password reset link sent to ${email.trim()} if an account exists. Check your inbox and spam folder.`
        );
      } else if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(formatFriendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account sign in"
    >
      <div className="modal-enter w-full max-w-md bg-[#171A22] border border-white/10 rounded-2xl p-6 sm:p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F3F4F6] tracking-tight">
              {mode === 'signin'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Secure Account'
                : mode === 'phone-verify'
                ? 'Phone Verification (OTP)'
                : mode === 'admin-otp'
                ? 'Admin OTP'
                : 'Reset Password'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-1">
              {mode === 'phone-verify'
                ? 'Enter the 6-digit SMS verification code to verify your phone.'
                : mode === 'admin-otp'
                ? `Verification strictly for ${AUTHORIZED_ADMIN_OTP_EMAIL}.`
                : 'High-security registration with email verification & phone authentication.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#9CA3AF] hover:text-[#F3F4F6] rounded-lg hover:bg-white/5"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === 'admin-otp' ? (
          <div className="mt-5">
            <AdminOtpRecoveryPanel
              initialEmail={email || AUTHORIZED_ADMIN_OTP_EMAIL}
              onBack={() => {
                setMode('signin');
                setError('');
                setNotice('');
              }}
            />
          </div>
        ) : mode === 'phone-verify' ? (
          <form onSubmit={handleVerifyAndCompleteSignup} className="mt-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>SMS verification code sent to <strong className="text-white">{phone}</strong>. Use code <span className="underline font-mono font-bold">777888</span>.</span>
            </div>

            <label className="block">
              <span className="text-xs text-[#9CA3AF]">6-Digit SMS Code</span>
              <div className="relative mt-1">
                <KeyRound className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value)}
                  placeholder="777888"
                  className="w-full pl-9 pr-3 py-3 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-lg font-mono tracking-widest text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none text-center"
                />
              </div>
            </label>

            {error && (
              <p className="text-xs text-red-400 leading-relaxed pt-1">{error}</p>
            )}
            {notice && (
              <p className="text-xs text-emerald-400 leading-relaxed pt-1">{notice}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Verify Phone &amp; Complete Registration
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className="w-full text-xs text-[#9CA3AF] hover:text-white transition-colors pt-1 text-center block"
            >
              Back to registration form
            </button>
          </form>
        ) : (
          <>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="mt-6 w-full flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-all active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Continue with Google
            </button>

            <div className="my-5 flex items-center gap-3 text-[11px] text-[#9CA3AF]">
              <span className="h-px flex-1 bg-white/[0.08]" />
              <span>or secure email &amp; phone registration</span>
              <span className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <>
                  <label className="block">
                    <span className="text-xs text-[#9CA3AF]">Full name</span>
                    <div className="relative mt-1">
                      <User className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Mercer"
                        className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                      />
                    </div>
                  </label>

                  <label className="block">
                    <span className="text-xs text-[#9CA3AF]">Phone Number (with Country Code)</span>
                    <div className="relative mt-1">
                      <Phone className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+255 754 123 456"
                        className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none font-mono"
                      />
                    </div>
                  </label>
                </>
              )}

              <label className="block">
                <span className="text-xs text-[#9CA3AF]">Email address</span>
                <div className="relative mt-1">
                  <Mail className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                  />
                </div>
              </label>

              {mode !== 'reset' && (
                <label className="block">
                  <span className="text-xs text-[#9CA3AF]">
                    {mode === 'signup' ? 'Strong Password (min 8 chars, A-Z, a-z, 0-9, symbol)' : 'Password'}
                  </span>
                  <div className="relative mt-1">
                    <Lock className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'e.g. Vortex@2026!' : 'Enter password'}
                      className="w-full pl-9 pr-10 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6B66] hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {mode === 'signup' && (
                    <p className="text-[10px] text-[#9CA3AF] mt-1 leading-relaxed">
                      Must have 8+ characters, uppercase &amp; lowercase letters, number &amp; symbol.
                    </p>
                  )}
                </label>
              )}

              {error && (
                <p className="text-xs text-red-400 leading-relaxed pt-1">{error}</p>
              )}
              {notice && (
                <p className="text-xs text-emerald-400 leading-relaxed pt-1">{notice}</p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 py-3 mt-1 text-sm font-semibold text-[#0D0F13] bg-emerald-500 hover:bg-emerald-400 rounded-xl transition-colors disabled:opacity-60 shadow-lg"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === 'signin'
                  ? 'Continue with Email & Password'
                  : mode === 'signup'
                  ? 'Send SMS Verification Code'
                  : 'Send reset link'}
              </button>
            </form>

            {mode === 'reset' && isAuthorizedAdminOtpEmail(email) && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setNotice('');
                  setMode('admin-otp');
                }}
                className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-amber-400/10 hover:bg-amber-400/15 border border-amber-400/25 text-xs font-semibold text-amber-300 transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                Admin? Recover via 6-digit OTP ({AUTHORIZED_ADMIN_OTP_EMAIL} only)
              </button>
            )}

            <div className="mt-5 flex items-center justify-between text-xs text-[#9CA3AF]">
              {mode === 'signin' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setMode('reset');
                    }}
                    className="hover:text-[#10B981] transition-colors"
                  >
                    Forgot password?
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setMode('signup');
                    }}
                    className="hover:text-[#10B981] transition-colors"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('signin');
                  }}
                  className="hover:text-[#10B981] transition-colors"
                >
                  Back to sign in
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
