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
import { ensureUserDocuments } from '../lib/marketplaceService';
import type { UserPrivate } from '../types/marketplace';
import type { User as FirebaseUser } from 'firebase/auth';
import { AdminOtpRecoveryPanel } from './AdminOtpRecoveryPanel';

interface AuthModalProps {
  initialMode?: 'signin' | 'signup' | 'reset';
  onClose: () => void;
  onSuccess: (user?: FirebaseUser, profile?: UserPrivate) => void;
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

  // Password validation helper: at least 6 characters
  const validatePassword = (pwd: string): string | null => {
    if (pwd.length < 6) return 'Nenosiri (password) lazima liwe na angalau herufi au namba 6.';
    return null;
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { credential, redirected } = await signInWithGoogleSmart(auth);
      const targetUser = credential?.user || auth.currentUser;
      if (!redirected && targetUser) {
        let profile: UserPrivate | undefined;
        try {
          profile = await ensureUserDocuments(targetUser);
        } catch (docErr) {
          console.warn('ensureUserDocuments warning:', docErr);
        }
        onSuccess(targetUser, profile);
        onClose();
      }
    } catch (err) {
      setError(formatFriendlyAuthError(err, 'market'));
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
      setError('Tafadhali weka barua pepe (email) iliyo sahihi.');
      return;
    }

    if (mode === 'reset' && isAuthorizedAdminOtpEmail(trimmedEmail)) {
      setMode('admin-otp');
      return;
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        setError('Tafadhali andika jina lako kamili.');
        return;
      }
      const pwdErr = validatePassword(password);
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
          `Link ya kuweka neno jipya la siri imetumwa kwenye barua pepe yako (${trimmedEmail}). Tafadhali angalia inbox au spam folder yako ili uweke password mpya.`
        );
      } else if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) }).catch(() => {});
        }
        await sendEmailVerification(cred.user).catch(() => {});
        let profile: UserPrivate | undefined;
        try {
          profile = await ensureUserDocuments(cred.user);
        } catch (docErr) {
          console.warn('ensureUserDocuments warning:', docErr);
        }
        setNotice('Akaunti imetengenezwa kikamilifu! Unaingizwa sasa hivi…');
        onSuccess(cred.user, profile);
        window.setTimeout(() => {
          onClose();
        }, 600);
      } else if (mode === 'signin') {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        let profile: UserPrivate | undefined;
        try {
          profile = await ensureUserDocuments(cred.user);
        } catch (docErr) {
          console.warn('ensureUserDocuments warning:', docErr);
        }
        onSuccess(cred.user, profile);
        onClose();
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (
        mode === 'signin' &&
        (raw.includes('user-not-found') ||
          raw.includes('invalid-credential') ||
          raw.includes('wrong-password'))
      ) {
        setError(
          'Barua pepe au nenosiri si sahihi. Kama bado huna akaunti kwenye Vortex, bonyeza tab ya "Jisajili" hapo juu kutengeneza akaunti.'
        );
      } else {
        setError(formatFriendlyAuthError(err, 'market'));
      }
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
                ? 'Ingia (Sign In)'
                : mode === 'signup'
                ? 'Jisajili (Create Account)'
                : mode === 'admin-otp'
                ? 'Admin OTP'
                : 'Rudisha Nenosiri'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-1">
              {mode === 'admin-otp'
                ? `Verification strictly for ${AUTHORIZED_ADMIN_OTP_EMAIL}.`
                : 'Ingia haraka na Google au tumia barua pepe na nenosiri lako.'}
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

        {mode !== 'admin-otp' && mode !== 'reset' && (
          <div className="grid grid-cols-2 gap-1.5 mt-5 p-1 bg-[#101319] border border-white/10 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError('');
                setNotice('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === 'signin'
                  ? 'bg-emerald-500 text-[#0D0F13] shadow-md font-bold'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Ingia (Sign In)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
                setNotice('');
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === 'signup'
                  ? 'bg-emerald-500 text-[#0D0F13] shadow-md font-bold'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Jisajili (Create Account)
            </button>
          </div>
        )}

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
              className="mt-5 w-full flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-all active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Continue with Google (Ingia na Google)
            </button>

            <div className="my-4 flex items-center gap-3 text-[11px] text-[#9CA3AF]">
              <span className="h-px flex-1 bg-white/[0.08]" />
              <span>au tumia barua pepe na nenosiri</span>
              <span className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <label className="block">
                  <span className="text-xs text-[#9CA3AF]">Jina Kamili (Full Name)</span>
                  <div className="relative mt-1">
                    <User className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Salim Rashid"
                      className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                    />
                  </div>
                </label>
              )}

              <label className="block">
                <span className="text-xs text-[#9CA3AF]">Barua pepe (Email address)</span>
                <div className="relative mt-1">
                  <Mail className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                  />
                </div>
              </label>

              {mode !== 'reset' && (
                <label className="block">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#9CA3AF]">
                      {mode === 'signup' ? 'Nenosiri (Angalau herufi au namba 6)' : 'Nenosiri (Password)'}
                    </span>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setNotice('');
                          setMode('reset');
                        }}
                        className="text-[11px] text-[#10B981] hover:underline"
                      >
                        Umesahau nenosiri?
                      </button>
                    )}
                  </div>
                  <div className="relative mt-1">
                    <Lock className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'signup' ? 6 : 1}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'Weka angalau herufi 6' : 'Weka nenosiri lako'}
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
                  ? 'Ingia (Sign In)'
                  : mode === 'signup'
                  ? 'Tengeneza Akaunti (Create Account)'
                  : 'Tuma Kiungo cha Kurudisha Nenosiri'}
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

            <div className="mt-4 flex items-center justify-center text-xs text-[#9CA3AF]">
              {mode === 'reset' ? (
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('signin');
                  }}
                  className="hover:text-[#10B981] transition-colors"
                >
                  ← Rudi kwenye Ingia (Back to sign in)
                </button>
              ) : mode === 'signin' ? (
                <p className="text-center text-[#9CA3AF]">
                  Huna akaunti bado?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setMode('signup');
                    }}
                    className="text-[#10B981] font-semibold hover:underline"
                  >
                    Jisajili Hapa
                  </button>
                </p>
              ) : (
                <p className="text-center text-[#9CA3AF]">
                  Tayari una akaunti?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setMode('signin');
                    }}
                    className="text-[#10B981] font-semibold hover:underline"
                  >
                    Ingia Hapa
                  </button>
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
