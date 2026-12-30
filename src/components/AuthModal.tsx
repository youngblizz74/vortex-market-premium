import { useRef, useState } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
} from 'firebase/auth';
import {
  X,
  Mail,
  Lock,
  User,
  Phone,
  Loader2,
  ShieldCheck,
  Eye,
  EyeOff,
  KeyRound,
  MailCheck,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import {
  auth,
  beginAuthFlowGate,
  signInWithGoogleSmart,
} from '../lib/firebase';
import {
  AUTHORIZED_ADMIN_OTP_EMAIL,
  formatFriendlyAuthError,
  isAuthorizedAdminOtpEmail,
} from '../lib/adminOtpService';
import {
  checkExistingUserDocument,
  ensureUserDocuments,
  isInitialAdminEmail,
} from '../lib/marketplaceService';
import {
  checkGoogleAccountEligibility,
  checkServerEmailVerifiedStatus,
  resendServerVerificationEmail,
  sendServerVerificationEmail,
  syncRegisteredProfileOnServer,
} from '../lib/api';
import { fetchPlatformSettings } from '../lib/platformSettings';
import { usePreferences } from '../contexts/PreferencesContext';
import type { UserPrivate } from '../types/marketplace';
import type { User as FirebaseUser } from 'firebase/auth';
import { AdminOtpRecoveryPanel } from './AdminOtpRecoveryPanel';

interface AuthModalProps {
  initialMode?: 'signin' | 'signup' | 'reset';
  initialError?: string;
  initialEmail?: string;
  onClose: () => void;
  onSuccess: (user?: FirebaseUser, profile?: UserPrivate) => void;
}

type ModalMode =
  | 'signin'
  | 'signup'
  | 'reset'
  | 'admin-otp'
  | 'verify-sent'
  | 'complete-phone';

function normalizeAndValidatePhone(raw: string): { valid: boolean; clean: string; error?: string } {
  const trimmed = raw.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length < 9 || digitsOnly.length > 15) {
    return {
      valid: false,
      clean: trimmed,
      error: 'Tafadhali weka namba sahihi ya simu (angalau tarakimu 9, mfano +255 7XX XXX XXX).',
    };
  }
  return { valid: true, clean: trimmed.slice(0, 40) };
}

export function AuthModal({
  initialMode = 'signin',
  initialError = '',
  initialEmail = '',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const { platformSettings } = usePreferences();
  const [mode, setMode] = useState<ModalMode>(initialMode);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState('');
  const [googleNotFound, setGoogleNotFound] = useState(Boolean(initialError && initialEmail));

  // Email verification pending state
  const [verifyTargetEmail, setVerifyTargetEmail] = useState('');
  const [resendToken, setResendToken] = useState('');
  const [resendNotice, setResendNotice] = useState('');
  const [resending, setResending] = useState(false);

  // Pending user waiting for phone completion
  const pendingAuthUserRef = useRef<FirebaseUser | null>(null);
  const pendingProfileRef = useRef<UserPrivate | null>(null);

  const validatePassword = (pwd: string): string | null => {
    if (pwd.length < 6) return 'Nenosiri (password) lazima liwe na angalau herufi au namba 6.';
    return null;
  };

  const finalizeAuthenticatedUser = async (
    fbUser: FirebaseUser,
    profile: UserPrivate
  ) => {
    const hasPhone = Boolean((profile.phone || profile.phoneNumber || '').trim().length >= 6);
    if (!hasPhone && !isInitialAdminEmail(fbUser.email, fbUser.emailVerified)) {
      pendingAuthUserRef.current = fbUser;
      pendingProfileRef.current = profile;
      setError('');
      setNotice('Weka namba yako ya simu kukamilisha taarifa za akaunti yako.');
      setMode('complete-phone');
      return;
    }
    onSuccess(fbUser, profile);
    onClose();
  };

  const dispatchVerificationEmail = async (
    fbUser: FirebaseUser,
    displayName?: string
  ): Promise<{ resendToken: string; usedFirebaseFallback: boolean; providerError?: string }> => {
    const idToken = await fbUser.getIdToken();
    try {
      const resp = await sendServerVerificationEmail(idToken, displayName);
      if (resp.sent) {
        return { resendToken: resp.resendToken, usedFirebaseFallback: false };
      }
      // Fallback to Firebase Auth verification email if Resend/SendGrid is not configured on server
      await sendEmailVerification(fbUser, {
        url: `${window.location.origin}/verify-email`,
      }).catch(() => {});
      return {
        resendToken: resp.resendToken,
        usedFirebaseFallback: true,
        providerError: resp.detail,
      };
    } catch {
      await sendEmailVerification(fbUser, {
        url: `${window.location.origin}/verify-email`,
      }).catch(() => {});
      return { resendToken: '', usedFirebaseFallback: true };
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    setGoogleNotFound(false);

    const releaseGate = beginAuthFlowGate();
    try {
      const { credential, redirected } = await signInWithGoogleSmart(auth);
      const targetUser = credential?.user || auth.currentUser;
      if (!redirected && targetUser) {
        const isAdminUser = isInitialAdminEmail(targetUser.email, targetUser.emailVerified);
        if (!isAdminUser) {
          const idToken = await targetUser.getIdToken();
          const [existingDoc, eligibility] = await Promise.all([
            checkExistingUserDocument(targetUser.uid),
            checkGoogleAccountEligibility(idToken).catch(() => ({
              exists: false,
              isAdmin: false,
              hasPhone: false,
              phone: '',
              displayName: '',
              emailVerified: false,
              message: '',
            })),
          ]);

          if (!existingDoc && !eligibility.exists) {
            const missingEmail = targetUser.email || '';
            const missingName = targetUser.displayName || '';
            // Delete the newly created Auth record so user can register cleanly with phone number
            await targetUser.delete().catch(() => signOut(auth));
            if (missingEmail) setEmail(missingEmail);
            if (missingName) setName(missingName);
            setGoogleNotFound(true);
            setError(
              "Your email doesn't exist in our database. Please create a new account first."
            );
            return;
          }

          const profile = await ensureUserDocuments(targetUser, {
            phone: eligibility.phone || undefined,
            displayName: eligibility.displayName || undefined,
            emailVerified: true,
          });
          await finalizeAuthenticatedUser(targetUser, profile);
          return;
        }

        const adminProfile = await ensureUserDocuments(targetUser, { emailVerified: true });
        onSuccess(targetUser, adminProfile);
        onClose();
      }
    } catch (err) {
      setError(formatFriendlyAuthError(err, 'market'));
    } finally {
      releaseGate();
      setBusy(false);
    }
  };

  const handleCompletePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const phoneCheck = normalizeAndValidatePhone(phone);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error || 'Weka namba sahihi ya simu.');
      return;
    }

    const fbUser = pendingAuthUserRef.current || auth.currentUser;
    const baseProfile = pendingProfileRef.current;
    if (!fbUser || !baseProfile) {
      setMode('signin');
      setError('Session imeisha. Tafadhali ingia tena.');
      return;
    }

    setBusy(true);
    try {
      const updated = await ensureUserDocuments(fbUser, { phone: phoneCheck.clean });
      const idToken = await fbUser.getIdToken();
      await syncRegisteredProfileOnServer(idToken, phoneCheck.clean, updated.displayName);
      onSuccess(fbUser, updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindwa kuhifadhi namba ya simu.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!resendToken) {
      setResendNotice('Tafadhali rudi kwenye Login kisha ujaribu kuingia tena kutuma email mpya.');
      return;
    }
    setResending(true);
    setResendNotice('');
    try {
      const res = await resendServerVerificationEmail(resendToken);
      if (res.resendToken) setResendToken(res.resendToken);
      if (res.sent) {
        setResendNotice(`Email mpya ya uthibitisho imetumwa kwenda ${verifyTargetEmail}.`);
      } else {
        setResendNotice(
          res.detail ||
            'Angalia inbox au spam folder yako. Kama bado hujaipata, hakikisha email provider (Resend/SendGrid) imewekwa kwenye Secrets.'
        );
      }
    } catch (err) {
      setResendNotice(err instanceof Error ? err.message : 'Imeshindwa kutuma email tena.');
    } finally {
      setResending(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setGoogleNotFound(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Tafadhali weka barua pepe (email) iliyo sahihi.');
      return;
    }

    if (mode === 'reset' && isAuthorizedAdminOtpEmail(trimmedEmail)) {
      setMode('admin-otp');
      return;
    }

    let cleanPhone = '';
    if (mode === 'signup') {
      if (!name.trim()) {
        setError('Tafadhali andika jina lako kamili.');
        return;
      }
      const phoneCheck = normalizeAndValidatePhone(phone);
      if (!phoneCheck.valid) {
        setError(phoneCheck.error || 'Tafadhali weka namba sahihi ya simu.');
        return;
      }
      cleanPhone = phoneCheck.clean;

      const pwdErr = validatePassword(password);
      if (pwdErr) {
        setError(pwdErr);
        return;
      }
    }

    setBusy(true);
    const releaseGate = mode === 'signup' || mode === 'signin' ? beginAuthFlowGate() : () => {};

    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setNotice(
          `Link ya kuweka neno jipya la siri imetumwa kwenye barua pepe yako (${trimmedEmail}). Tafadhali angalia inbox au spam folder yako ili uweke password mpya.`
        );
      } else if (mode === 'signup') {
        const liveSettings = await fetchPlatformSettings().catch(() => platformSettings);
        if (liveSettings.allowNewRegistrations === false) {
          setError('Usajili wa akaunti mpya umesitishwa kwa muda na msimamizi.');
          return;
        }

        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        const cleanName = name.trim().slice(0, 80);
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
        }

        const requireVerification = Boolean(
          liveSettings.requireEmailVerification &&
            !isInitialAdminEmail(trimmedEmail, cred.user.emailVerified)
        );

        const profile = await ensureUserDocuments(cred.user, {
          phone: cleanPhone,
          displayName: cleanName,
          emailVerified: !requireVerification ? true : cred.user.emailVerified,
        });

        const idToken = await cred.user.getIdToken();
        await syncRegisteredProfileOnServer(idToken, cleanPhone, cleanName);

        if (requireVerification) {
          const sentInfo = await dispatchVerificationEmail(cred.user, cleanName);
          setResendToken(sentInfo.resendToken);
          setVerifyTargetEmail(trimmedEmail);
          setResendNotice('');
          await signOut(auth).catch(() => {});
          setMode('verify-sent');
          return;
        }

        setNotice('Akaunti imetengenezwa kikamilifu! Unaingizwa sasa hivi…');
        onSuccess(cred.user, profile);
        window.setTimeout(() => {
          onClose();
        }, 500);
      } else if (mode === 'signin') {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        let profile = await ensureUserDocuments(cred.user);

        const liveSettings = await fetchPlatformSettings().catch(() => platformSettings);
        const needsVerificationCheck = Boolean(
          liveSettings.requireEmailVerification &&
            !isInitialAdminEmail(cred.user.email, cred.user.emailVerified)
        );

        if (needsVerificationCheck) {
          const idToken = await cred.user.getIdToken();
          let isVerified = Boolean(cred.user.emailVerified || profile.emailVerified);
          if (!isVerified) {
            const serverStatus = await checkServerEmailVerifiedStatus(idToken).catch(() => ({
              verified: false,
            }));
            if (serverStatus.verified) {
              isVerified = true;
              profile = await ensureUserDocuments(cred.user, { emailVerified: true });
            }
          }

          if (!isVerified) {
            const sentInfo = await dispatchVerificationEmail(cred.user, profile.displayName);
            setResendToken(sentInfo.resendToken);
            setVerifyTargetEmail(trimmedEmail);
            setResendNotice('');
            await signOut(auth).catch(() => {});
            setMode('verify-sent');
            return;
          }
        }

        await finalizeAuthenticatedUser(cred.user, profile);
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
      releaseGate();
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
      <div className="modal-enter w-full max-w-md bg-[#171A22] border border-white/10 rounded-2xl p-6 sm:p-7 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F3F4F6] tracking-tight">
              {mode === 'signin'
                ? 'Ingia (Sign In)'
                : mode === 'signup'
                ? 'Jisajili (Create Account)'
                : mode === 'admin-otp'
                ? 'Admin OTP'
                : mode === 'verify-sent'
                ? 'Verify Your Email'
                : mode === 'complete-phone'
                ? 'Kamilisha Namba ya Simu'
                : 'Rudisha Nenosiri'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-1">
              {mode === 'admin-otp'
                ? `Verification strictly for ${AUTHORIZED_ADMIN_OTP_EMAIL}.`
                : mode === 'verify-sent'
                ? 'Uthibitisho wa barua pepe unahitajika kabla ya kuingia.'
                : mode === 'complete-phone'
                ? 'Data za watumiaji wote lazima ziwe na namba ya simu.'
                : mode === 'signup'
                ? 'Jaza jina, namba ya simu, barua pepe na nenosiri kutengeneza akaunti.'
                : 'Ingia na Google (kwa akaunti zilizosajiliwa) au barua pepe na nenosiri.'}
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

        {mode !== 'admin-otp' &&
          mode !== 'reset' &&
          mode !== 'verify-sent' &&
          mode !== 'complete-phone' && (
            <div className="grid grid-cols-2 gap-1.5 mt-5 p-1 bg-[#101319] border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError('');
                  setNotice('');
                  setGoogleNotFound(false);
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
                  setGoogleNotFound(false);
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
        ) : mode === 'verify-sent' ? (
          <div className="mt-6 space-y-4">
            <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
                <MailCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-white">
                  Email Sent! Open It to Verify
                </h3>
                <p className="text-xs text-[#D1D5DB] leading-relaxed">
                  Tumetuma barua pepe ya uthibitisho kwenda{' '}
                  <span className="font-semibold text-emerald-300">{verifyTargetEmail}</span>.
                  Fungua email yako (inbox au spam), kisha ubonyeze kitufe cha{' '}
                  <strong className="text-white">Confirm Email</strong> ili kuthibitisha akaunti yako.
                </p>
              </div>
            </div>

            {resendNotice && (
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-emerald-300 leading-relaxed">
                {resendNotice}
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={resending || !resendToken}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors disabled:opacity-50"
              >
                {resending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                Resend Verification Email
              </button>

              <button
                type="button"
                onClick={() => {
                  setError('');
                  setNotice('');
                  setResendNotice('');
                  setMode('signin');
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-sm font-bold transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Login
              </button>
            </div>
          </div>
        ) : mode === 'complete-phone' ? (
          <form onSubmit={handleCompletePhoneSubmit} className="mt-5 space-y-4">
            {notice && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                {notice}
              </div>
            )}
            <label className="block">
              <span className="text-xs text-[#9CA3AF]">Namba ya Simu (Phone Number)</span>
              <div className="relative mt-1">
                <Phone className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+255 7XX XXX XXX"
                  className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                />
              </div>
            </label>
            {error && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold text-[#0D0F13] bg-emerald-500 hover:bg-emerald-400 rounded-xl transition-colors disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Hifadhi na Endelea
            </button>
          </form>
        ) : (
          <>
            {mode === 'signin' && (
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
              </>
            )}

            <form
              onSubmit={handleEmailSubmit}
              className={`space-y-3.5 ${mode !== 'signin' ? 'mt-5' : ''}`}
            >
              {mode === 'signup' && (
                <>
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

                  <label className="block">
                    <span className="text-xs text-[#9CA3AF]">Namba ya Simu (Phone Number)</span>
                    <div className="relative mt-1">
                      <Phone className="w-4 h-4 text-[#6B6B66] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+255 7XX XXX XXX"
                        className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B6B66] outline-none"
                      />
                    </div>
                  </label>
                </>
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
                          setGoogleNotFound(false);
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
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed space-y-2">
                  <p>{error}</p>
                  {googleNotFound && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signup');
                        setError('');
                        setGoogleNotFound(false);
                      }}
                      className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] font-bold text-xs transition-colors"
                    >
                      Create New Account →
                    </button>
                  )}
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
                      setGoogleNotFound(false);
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
                      setGoogleNotFound(false);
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
