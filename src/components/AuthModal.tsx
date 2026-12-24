import { useState } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import { X, Mail, Lock, User, Loader2, ShieldCheck, Eye, EyeOff, KeyRound } from 'lucide-react';
import { auth, signInWithGoogleSmart } from '../lib/firebase';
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
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset' | 'admin-otp'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Password validation helper: at least 8 chars, uppercase, lowercase, number, symbol
  const validateStrongPassword = (pwd: string): string | null => {
    if (pwd.length < 8) return 'Password must be at least 8 characters long.';
    if (!/[A-Z]/.test(pwd)) return 'Password must contain at least one uppercase letter (A-Z).';
    if (!/[a-z]/.test(pwd)) return 'Password must contain at least one lowercase letter (a-z).';
    if (!/[0-9]/.test(pwd)) return 'Password must contain at least one number (0-9).';
    if (!/[^A-Za-z0-9]/.test(pwd)) return 'Password must contain at least one special symbol (e.g., @, #, $, !, %).';
    return null;
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { redirected } = await signInWithGoogleSmart();
      if (!redirected) {
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(formatFriendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset' && isAuthorizedAdminOtpEmail(trimmedEmail)) {
      setMode('admin-otp');
      return;
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      const pwdErr = validateStrongPassword(password);
      if (pwdErr) {
        setError(pwdErr);
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setNotice(
          `If an Email/Password account exists for ${trimmedEmail}, a reset link has been sent (check inbox & spam). Note: accounts created with "Continue with Google" don't use a password — sign in with Google instead.`
        );
      } else if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) }).catch(() => {});
        }
        await sendEmailVerification(cred.user).catch(() => {});
        setNotice('Account created! Verification email sent. Signing you in…');
        onSuccess();
        window.setTimeout(() => {
          onClose();
        }, 900);
      } else if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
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
                ? 'Create Account'
                : mode === 'admin-otp'
                ? 'Admin OTP'
                : 'Reset Password'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-1">
              {mode === 'admin-otp'
                ? `Verification strictly for ${AUTHORIZED_ADMIN_OTP_EMAIL}.`
                : 'Sign in quickly with Google or use your email & password.'}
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
              <span>or continue with email &amp; password</span>
              <span className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <label className="block">
                  <span className="text-xs text-[#9CA3AF]">Full name</span>
                  <div className="relative mt-1">
                    <User className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                    />
                  </div>
                </label>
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
                      minLength={mode === 'signup' ? 8 : 1}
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
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed">
                  {error}
                </div>
              )}
              {notice && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 leading-relaxed">
                  {notice}
                </div>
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
                  ? 'Create Account'
                  : 'Send Reset Link'}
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
