import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  ArrowUpRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Shield,
  ShieldAlert,
  X,
  Home,
  Users,
  UploadCloud,
  Megaphone,
  Activity,
  Crown,
  Sliders,
  CheckSquare,
  RefreshCw,
  TimerOff,
  Banknote,
  DollarSign,
  CreditCard,
  Sparkles,
  Palette,
} from 'lucide-react';
import {
  adminAuth as auth,
  consumeGoogleRedirectResult,
  db,
  INITIAL_ADMIN_EMAIL,
  signInWithGoogleSmart,
  testFirestoreConnection,
} from '../lib/firebase';
import { AdminOtpRecoveryPanel } from '../components/AdminOtpRecoveryPanel';
import { formatFriendlyAuthError } from '../lib/adminOtpService';
import { runAutoEndExpiredSubscriptions } from '../lib/autoSubEnderService';
import {
  ensureCategoriesIfNeeded,
  ensureUserDocuments,
  fetchCategories,
  fetchDevelopers,
  isInitialAdminEmail,
  adminFetchUsers,
  adminWipeAllMarketplaceData,
  fetchAllAppsForAdmin,
  adminSetAppStatus,
  adminDeleteApp,
  adminToggleUserStatus,
  adminCreateUser,
  adminDeleteUser,
  adminCreateAppListing,
  adminUpdateAppListing,
  adminFetchAllNotifications,
  adminFetchReports,
  adminResolveReport,
  adminFetchRefundRequests,
  adminResolveRefundRequest,
  touchUserPresence,
} from '../lib/marketplaceService';
import {
  adminFetchAllVipOrders,
  adminFetchAllVipData,
  seedVipEcosystemIfNeeded,
} from '../lib/vipService';
import {
  markChatMessageAsRead,
  sendChatMessage,
  subscribeToUserMessages,
} from '../lib/chatService';
import {
  adminFetchAllPayouts,
  adminToggleSellerAutoPayout,
  adminUpdatePayoutStatus,
} from '../lib/payoutService';
import { INITIAL_CATEGORIES } from '../data/seedCatalog';
import type {
  DeveloperProfile,
  MarketplaceCategory,
  UserPrivate,
  AppEntry,
  HomeAd,
  NotificationItem,
  ReportItem,
  RefundRequest,
  SellerPayout,
  VipOrder,
  VipSupportTicket,
  ChatMessage,
} from '../types/marketplace';
import { ErrorBoundary } from '../components/ErrorBoundary';
import {
  CURRENCY_MAP,
  DEFAULT_ADMIN_APP_ICON,
  DEFAULT_ADMIN_APP_NAME,
  DEFAULT_ADMIN_APP_TAGLINE,
  fetchPlatformSettings,
  readCachedPlatformSettings,
  savePlatformSettings,
  subscribePlatformSettings,
  type PlatformSettings,
} from '../lib/platformSettings';
import { subscribeLiveRates } from '../lib/exchangeRates';

import { AdminHeader, type AdminTab } from '../components/admin/AdminHeader';
import { AdminHomeTab } from '../components/admin/AdminHomeTab';
import { AdminUsersTab } from '../components/admin/AdminUsersTab';
import { AdminUploadTab } from '../components/admin/AdminUploadTab';
import { AdminAdsTab } from '../components/admin/AdminAdsTab';
import { AdminModerationTab } from '../components/admin/AdminModerationTab';
import { AdminUtilityTab } from '../components/admin/AdminUtilityTab';
import { AdminPlatformSettingsPage } from '../components/admin/AdminPlatformSettingsPage';
import { AdminPayoutsPage } from '../components/admin/AdminPayoutsPage';
import { AdminVipControlCenter } from '../components/AdminVipControlCenter';
import { UserManagerModal } from '../components/admin/UserManagerModal';
import { UserInfoModal } from '../components/admin/UserInfoModal';
import { SellerManagementModal } from '../components/admin/SellerManagementModal';
import { UploadTowerModal } from '../components/admin/UploadTowerModal';
import { ApkEditorModal } from '../components/admin/ApkEditorModal';
import { ApkHealthAnalysisModal } from '../components/admin/ApkHealthAnalysisModal';
import { adminDeleteHomeAd, adminFetchAllHomeAds, adminSaveHomeAd } from '../lib/homeAdsService';
import { AdminAppManagementTab } from '../components/admin/AdminAppManagementTab';
import { AdminAchievementsTab } from '../components/admin/AdminAchievementsTab';
import { AdminDiagnosticsTab } from '../components/admin/AdminDiagnosticsTab';
import { AdminPriceCenterTab } from '../components/admin/AdminPriceCenterTab';
import { AdminPaymentMethodsTab } from '../components/admin/AdminPaymentMethodsTab';
import { AdminAiSupervisorTab } from '../components/admin/AdminAiSupervisorTab';
import { AdminNotificationsModal } from '../components/admin/AdminNotificationsModal';
import { AdminSubscriptionsPage } from '../components/admin/AdminSubscriptionsPage';
import { AdminBrandingCenterPage } from '../components/admin/AdminBrandingCenterPage';
import { VortexSplashScreen } from '../components/VortexSplashScreen';
import { GetAppButton, InstallAppBanner } from '../components/InstallAppBanner';

export default function AdminApp() {
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserPrivate | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [categories, setCategories] = useState<MarketplaceCategory[]>(INITIAL_CATEGORIES);
  const [developers, setDevelopers] = useState<DeveloperProfile[]>([]);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authView, setAuthView] = useState<'login' | 'otp-recovery'>('login');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Admin Navigation & Side Panel
  const [currentTab, setCurrentTab] = useState<AdminTab>('home');
  const [sideDrawerOpen, setSideDrawerOpen] = useState(false);

  // Platform Settings (persisted in Firestore + local cache)
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(() =>
    readCachedPlatformSettings()
  );
  const [, setFxUpdatedAt] = useState('');
  useEffect(() => {
    const unsub = subscribeLiveRates((snap) => setFxUpdatedAt(snap.updatedAt));
    return unsub;
  }, []);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const [actionStatus, setActionStatus] = useState('');
  const [processingBulk, setProcessingBulk] = useState(false);
  const [togglingAutoEnd, setTogglingAutoEnd] = useState(false);

  // Data state
  const [users, setUsers] = useState<UserPrivate[]>([]);
  const [allApps, setAllApps] = useState<AppEntry[]>([]);
  const [ads, setAds] = useState<HomeAd[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [refundRequests, setRefundRequests] = useState<RefundRequest[]>([]);
  const [payouts, setPayouts] = useState<SellerPayout[]>([]);
  const [vipOrders, setVipOrders] = useState<VipOrder[]>([]);
  const [supportTickets, setSupportTickets] = useState<VipSupportTicket[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [dataSyncError, setDataSyncError] = useState('');

  // Modals state
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserPrivate | null>(null);
  const [userInfoOpen, setUserInfoOpen] = useState(false);
  const [selectedSeller, setSelectedSeller] = useState<UserPrivate | null>(null);
  const [sellerModalOpen, setSellerModalOpen] = useState(false);
  const [uploadTowerOpen, setUploadTowerOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppEntry | null>(null);
  const [apkEditorOpen, setApkEditorOpen] = useState(false);
  const [analyzingApp, setAnalyzingApp] = useState<AppEntry | null>(null);
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [notificationModalOpen, setNotificationModalOpen] = useState(false);

  useEffect(() => {
    const unsub = subscribePlatformSettings((next) => {
      setPlatformSettings(next);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const nextTitle = `${platformSettings.adminAppName || DEFAULT_ADMIN_APP_NAME} — ${platformSettings.adminAppTagline || DEFAULT_ADMIN_APP_TAGLINE}`;
    document.title = nextTitle;
    const iconUrl = platformSettings.adminAppIconUrl || DEFAULT_ADMIN_APP_ICON;
    const links = document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]');
    links.forEach((lnk) => {
      lnk.href = iconUrl;
    });
  }, [platformSettings.adminAppIconUrl, platformSettings.adminAppName, platformSettings.adminAppTagline]);

  const openPlatformSettingsPage = () => {
    setCurrentTab('settings');
    setSideDrawerOpen(false);
  };

  const openPayoutsPage = () => {
    setCurrentTab('payouts');
    setSideDrawerOpen(false);
  };

  const openSubscriptionsPage = () => {
    setCurrentTab('subscriptions');
    setSideDrawerOpen(false);
  };

  const openBrandingCenterPage = () => {
    setCurrentTab('branding');
    setSideDrawerOpen(false);
  };

  const loadAdminData = useCallback(
    async (forceAdmin?: boolean) => {
      if (!auth.currentUser || !(forceAdmin === true || isAdmin)) return;
      try {
        const failedSections: string[] = [];
        const track = <T,>(label: string, promise: Promise<T>, fallback: T): Promise<T> =>
          promise.catch((err) => {
            console.warn(`Admin sync warning (${label}):`, err);
            failedSections.push(label);
            return fallback;
          });

        const [
          remoteCats,
          remoteDevs,
          fetchedUsers,
          fetchedApps,
          fetchedAds,
          fetchedNotifs,
          fetchedReports,
          fetchedRefunds,
          fetchedPayouts,
          fetchedOrders,
          vipOverview,
          remoteSettings,
        ] = await Promise.all([
          track('categories', fetchCategories(), INITIAL_CATEGORIES),
          track('developers', fetchDevelopers(), [] as DeveloperProfile[]),
          track('users', adminFetchUsers(), [] as UserPrivate[]),
          track('apps', fetchAllAppsForAdmin(), [] as AppEntry[]),
          track('ads', adminFetchAllHomeAds(), [] as HomeAd[]),
          track('notifications', adminFetchAllNotifications(), [] as NotificationItem[]),
          track('reports', adminFetchReports(), [] as ReportItem[]),
          track('refunds', adminFetchRefundRequests(), [] as RefundRequest[]),
          track('payouts', adminFetchAllPayouts(), [] as SellerPayout[]),
          track('vipOrders', adminFetchAllVipOrders(), [] as VipOrder[]),
          track('vipSupport', adminFetchAllVipData().then((d) => d.supportTickets), [] as VipSupportTicket[]),
          track('settings', fetchPlatformSettings(), readCachedPlatformSettings()),
        ]);
        if (remoteCats.length > 0) setCategories(remoteCats);
        setDevelopers(remoteDevs);
        setUsers(fetchedUsers);
        setAllApps(fetchedApps);
        setAds(fetchedAds);
        setNotifications(fetchedNotifs);
        setReports(fetchedReports);
        setRefundRequests(fetchedRefunds);
        setPayouts(fetchedPayouts);
        setVipOrders(fetchedOrders);
        setSupportTickets(vipOverview);
        setPlatformSettings(remoteSettings);
        setDataSyncError(
          failedSections.length > 0
            ? `Some sections failed to sync from database (${failedSections.join(', ')}). Check connection or refresh.`
            : ''
        );
      } catch (err) {
        console.error('Error loading admin data:', err);
        setDataSyncError('Failed to sync admin dashboard data. Please refresh.');
      }
    },
    [isAdmin]
  );

  useEffect(() => {
    if (!isAdmin || !userProfile?.uid) return;
    return subscribeToUserMessages(userProfile.uid, true, setChatMessages);
  }, [isAdmin, userProfile?.uid]);

  const loadAdminDataRef = useRef(loadAdminData);
  useEffect(() => {
    loadAdminDataRef.current = loadAdminData;
  }, [loadAdminData]);

  useEffect(() => {
    testFirestoreConnection();
    void consumeGoogleRedirectResult().catch(() => null);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile(null);
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }
      try {
        let profile: UserPrivate;
        try {
          profile = await ensureUserDocuments(fbUser);
        } catch (docErr) {
          console.error('Admin ensureUserDocuments fallback:', docErr);
          const fallbackEmail = fbUser.email || `${fbUser.uid}@local.user`;
          const fallbackName = fbUser.displayName || fallbackEmail.split('@')[0] || 'Admin';
          profile = {
            uid: fbUser.uid,
            email: fallbackEmail,
            username: fallbackName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'admin',
            displayName: fallbackName,
            photoURL: fbUser.photoURL || '',
            bio: '',
            role: isInitialAdminEmail(fbUser.email, fbUser.emailVerified) ? 'admin' : 'user',
            emailVerified: fbUser.emailVerified,
            notifReleases: true,
            notifUpdates: true,
            notifAnnouncements: true,
          };
        }
        setUserProfile(profile);
        let adminFlag = isInitialAdminEmail(fbUser.email, fbUser.emailVerified);
        if (!adminFlag) {
          const adminDoc = await getDoc(doc(db, 'admins', fbUser.uid)).catch(() => null);
          adminFlag = Boolean(adminDoc?.exists());
        }
        setIsAdmin(adminFlag);
        if (adminFlag) {
          await ensureCategoriesIfNeeded(fbUser);
          await seedVipEcosystemIfNeeded({ ...profile, role: 'admin' });
          await loadAdminDataRef.current(true);
        }
      } catch (err) {
        console.error('Admin auth hydration error:', err);
        setAuthError(formatFriendlyAuthError(err, 'admin'));
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithGoogleSmart(auth);
    } catch (err) {
      setAuthError(formatFriendlyAuthError(err, 'admin'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailPasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
    } catch (err) {
      setAuthError(formatFriendlyAuthError(err, 'admin'));
    } finally {
      setSigningIn(false);
    }
  };

  const updateSetting = <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) => {
    setPlatformSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleSavePlatformSettings = async () => {
    setSavingSettings(true);
    setSettingsNotice('');
    setSettingsError('');
    try {
      const saved = await savePlatformSettings(platformSettings);
      setPlatformSettings(saved);
      setSettingsNotice(
        `Settings saved — ${CURRENCY_MAP[saved.currencyCode].code}, ${saved.defaultCommissionPct}% seller cut.`
      );
      window.setTimeout(() => setSettingsNotice(''), 3500);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleSubscriptionMaster = async (
    key: 'enableSellerSubscriptions' | 'enableVipSubscriptions',
    next: boolean
  ) => {
    const nextSettings: PlatformSettings = {
      ...platformSettings,
      [key]: next,
    };
    const saved = await savePlatformSettings(nextSettings);
    setPlatformSettings(saved);
  };

  // Toggle Auto Subscription Ender ON/OFF directly from the side panel
  const handleToggleAutoEndSubscriptions = async () => {
    if (!userProfile || togglingAutoEnd) return;
    const nextEnabled = !platformSettings.autoEndExpiredSubscriptions;
    setTogglingAutoEnd(true);
    setActionStatus('');
    try {
      const nextSettings: PlatformSettings = {
        ...platformSettings,
        autoEndExpiredSubscriptions: nextEnabled,
      };
      const saved = await savePlatformSettings(nextSettings);
      setPlatformSettings(saved);

      if (nextEnabled) {
        const res = await runAutoEndExpiredSubscriptions(userProfile);
        const parts: string[] = [];
        if (res.totalEnded > 0) {
          parts.push(`ended ${res.totalEnded} expired (${res.vipEnded} VIP, ${res.sellerEnded} Seller)`);
        }
        if (res.remindersSent > 0) {
          parts.push(`sent ${res.remindersSent} notification(s)`);
        }
        setActionStatus(
          parts.length > 0
            ? `Auto-Ender ON — ${parts.join(', ')}.`
            : 'Auto-Ender ON — monitoring expired VIP & Seller plans with 3-day alerts.'
        );
      } else {
        setActionStatus('Auto-Ender turned OFF.');
      }
      window.setTimeout(() => setActionStatus(''), 5500);
    } catch (err) {
      setActionStatus(
        err instanceof Error ? err.message : 'Unable to update Auto Subscription Ender.'
      );
    } finally {
      setTogglingAutoEnd(false);
    }
  };

  // Keep admin presence fresh while Admin Console is visible
  useEffect(() => {
    if (!authReady || !isAdmin || !userProfile?.uid) return;
    const uid = userProfile.uid;
    void touchUserPresence(uid);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void touchUserPresence(uid);
      }
    }, 5 * 60_000);
    return () => window.clearInterval(interval);
  }, [authReady, isAdmin, userProfile?.uid]);

  // Automatic background sweep while Admin Console is open and Auto-Ender is ON
  useEffect(() => {
    if (!authReady || !isAdmin || !userProfile || !platformSettings.autoEndExpiredSubscriptions) {
      return;
    }
    let active = true;
    const sweep = async () => {
      try {
        const res = await runAutoEndExpiredSubscriptions(userProfile);
        if (active && (res.totalEnded > 0 || res.remindersSent > 0)) {
          setActionStatus(
            `Auto-ended ${res.totalEnded} plan(s) · sent ${res.remindersSent} alert(s).`
          );
          window.setTimeout(() => setActionStatus(''), 4500);
        }
      } catch (err) {
        console.error('Auto subscription ender sweep failed:', err);
      }
    };
    void sweep();
    const timer = window.setInterval(() => {
      void sweep();
    }, 2 * 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authReady, isAdmin, userProfile, platformSettings.autoEndExpiredSubscriptions]);

  // Bulk action: Approve all pending apps
  const handleBulkApprovePending = async () => {
    if (!userProfile) return;
    setProcessingBulk(true);
    try {
      const pending = allApps.filter((a) => a.status !== 'approved');
      let count = 0;
      for (const app of pending) {
        await adminSetAppStatus({ admin: userProfile, app, status: 'approved' });
        count++;
      }
      await loadAdminData();
      setActionStatus(`APK ${count} zimeidhinishwa na kuwekwa live.`);
      window.setTimeout(() => setActionStatus(''), 3500);
    } catch (err) {
      console.error(err);
    } finally {
      setProcessingBulk(false);
    }
  };

  // Bulk action: Grant VIP to all sellers
  const handleGrantVipToSellers = async () => {
    if (!userProfile) return;
    setProcessingBulk(true);
    try {
      const sellers = users.filter((u) => u.role === 'developer');
      let count = 0;
      const nowMs = Date.now();
      for (const s of sellers) {
        await setDoc(
          doc(db, 'vipMemberships', s.uid),
          {
            uid: s.uid,
            email: s.email,
            displayName: s.displayName || s.username || 'Seller',
            accountType: 'seller',
            planId: 'plan-platinum-annual',
            planName: 'Platinum Annual VIP',
            tier: 'platinum',
            status: 'active',
            durationMonths: 12,
            pricePaid: 0,
            currency: platformSettings.currencyCode,
            autoRenew: true,
            activatedAtMs: nowMs,
            expiresAtMs: nowMs + 365 * 86400_000,
            graceEndsAtMs: nowMs + 368 * 86400_000,
            verificationProof: 'admin_console_direct_grant',
            lastPaymentId: 'admin_grant',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await setDoc(
          doc(db, 'publicProfiles', s.uid),
          {
            vipSellerActive: true,
            vipSellerTier: 'platinum',
            vipSellerExpiresAtMs: nowMs + 365 * 86400_000,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {});
        count++;
      }
      await loadAdminData();
      setActionStatus(`Maseller ${count} wamepewa Platinum VIP ya mwaka 1.`);
      window.setTimeout(() => setActionStatus(''), 3500);
    } catch (err) {
      console.error(err);
    } finally {
      setProcessingBulk(false);
    }
  };

  const handleWipeAllData = async () => {
    if (!userProfile) return { deletedDocs: 0, deletedFiles: 0 };
    setProcessingBulk(true);
    try {
      const res = await adminWipeAllMarketplaceData(userProfile, { includeNonAdminUsers: true });
      await loadAdminData(true);
      setActionStatus(
        `Data zote zimefutwa (${res.deletedDocs} rekodi, mafaili ${res.deletedFiles}). App iko tayari kwa data halisi.`
      );
      window.setTimeout(() => setActionStatus(''), 5000);
      return res;
    } finally {
      setProcessingBulk(false);
    }
  };

  return (
    <ErrorBoundary>
      <VortexSplashScreen
        active={!authReady}
        ariaLabel={platformSettings.adminAppName || DEFAULT_ADMIN_APP_NAME}
        appName={(platformSettings.adminAppName || DEFAULT_ADMIN_APP_NAME).toUpperCase()}
        subtitle={platformSettings.adminAppTagline || DEFAULT_ADMIN_APP_TAGLINE}
        ownerName="PROTAS FELIX"
        logoSrc={platformSettings.adminAppIconUrl || DEFAULT_ADMIN_APP_ICON}
        logoAlt={platformSettings.adminAppName || DEFAULT_ADMIN_APP_NAME}
      />
      <div className="min-h-screen flex flex-col bg-[#0D0F13] text-[#F3F4F6] overflow-x-clip">
        {!authReady ? (
          <div className="min-h-screen bg-[#000000]" />
        ) : !userProfile ? (
          <div className="min-h-screen flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#13161D] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
              {authView === 'otp-recovery' ? (
                <AdminOtpRecoveryPanel
                  initialEmail={loginEmail}
                  onBack={() => {
                    setAuthView('login');
                    setAuthError('');
                  }}
                />
              ) : (
                <>
                  <div className="text-center space-y-2">
                    <img
                      src={platformSettings.adminAppIconUrl || DEFAULT_ADMIN_APP_ICON}
                      alt={platformSettings.adminAppName || DEFAULT_ADMIN_APP_NAME}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-2xl bg-transparent object-contain mx-auto"
                    />
                    <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                      Administrator Sign In
                    </h1>
                    <p className="text-xs text-[#9CA3AF] leading-relaxed">
                      This console runs separately from the public marketplace. Sign in with an authorized administrator account to continue.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={signingIn}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                    Continue with Google
                  </button>

                  {authError && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed text-left">
                      {authError}
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-[11px] text-[#9CA3AF]">
                    <span className="h-px flex-1 bg-white/[0.08]" />
                    <span>or continue with email & password</span>
                    <span className="h-px flex-1 bg-white/[0.08]" />
                  </div>

                  <form onSubmit={handleEmailPasswordSignIn} className="space-y-3.5 text-left">
                    <label className="block">
                      <span className="text-xs text-[#9CA3AF]">Email address</span>
                      <div className="relative mt-1">
                        <Mail className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder="youngblizz74@gmail.com"
                          className="w-full pl-9 pr-3 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-emerald-400 rounded-xl text-sm text-white placeholder:text-[#6B7280] outline-none"
                        />
                      </div>
                    </label>

                    <label className="block">
                      <span className="text-xs text-[#9CA3AF]">Password</span>
                      <div className="relative mt-1">
                        <Lock className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full pl-9 pr-10 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-emerald-400 rounded-xl text-sm text-white placeholder:text-[#6B7280] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-white"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </label>

                    <button
                      type="submit"
                      disabled={signingIn}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/15 text-sm font-semibold text-white transition-colors disabled:opacity-60"
                    >
                      {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4 text-emerald-400" />}
                      Continue with Email & Password
                    </button>
                  </form>

                  <div className="flex items-center justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError('');
                        setAuthView('otp-recovery');
                      }}
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
                    >
                      Forgot password? Recover with OTP
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : !isAdmin ? (
          <div className="max-w-md mx-auto py-28 text-center space-y-4 px-4">
            <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
            <h1 className="font-display text-3xl font-semibold text-white">
              {userProfile.email?.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase() && !auth.currentUser?.emailVerified
                ? 'Verify Administrator Email'
                : 'Access Denied'}
            </h1>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">
              {userProfile.email?.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase() && !auth.currentUser?.emailVerified
                ? `Signed in as ${userProfile.email}, but your email is not verified yet. Verify your email or sign out and use Continue with Google.`
                : (
                  <>
                    Signed in as <span className="text-white font-medium">{userProfile.email}</span>, which does not have administrator privileges.
                  </>
                )}
            </p>
            {authError && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
                {authError}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {userProfile.email?.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase() && !auth.currentUser?.emailVerified && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!auth.currentUser) return;
                    try {
                      await sendEmailVerification(auth.currentUser);
                      setAuthError(`Verification email sent to ${userProfile.email}. Check your inbox, then sign in again.`);
                    } catch (err) {
                      setAuthError(formatFriendlyAuthError(err, 'admin'));
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-[#0D0F13] text-xs font-semibold hover:bg-amber-400"
                >
                  Send Verification Email
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  void signOut(auth);
                }}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs text-white hover:border-white/30"
              >
                Switch Account
              </button>
              <a href="/" className="px-4 py-2 rounded-lg bg-emerald-500 text-[#0D0F13] text-xs font-semibold">
                Return to Market
              </a>
            </div>
          </div>
        ) : (
          <>
            <AdminHeader
              user={userProfile}
              currentTab={currentTab}
              onSelectTab={(tab) => setCurrentTab(tab)}
              onToggleSideDrawer={() => setSideDrawerOpen(true)}
              onOpenSettings={openPlatformSettingsPage}
              onOpenNotifications={() => setNotificationModalOpen(true)}
              onSignOut={() => signOut(auth)}
              currencyCode={platformSettings.currencyCode}
              adminAppName={platformSettings.adminAppName}
              adminAppTagline={platformSettings.adminAppTagline}
              adminAppIconUrl={platformSettings.adminAppIconUrl}
              safetyCount={
                reports.filter((r) => r.status === 'open').length +
                refundRequests.filter((r) => r.status === 'pending').length
              }
              notificationCount={
                allApps.filter((a) => a.status === 'pending').length +
                reports.filter((r) => r.status === 'open').length +
                refundRequests.filter((r) => r.status === 'pending').length +
                supportTickets.filter((t) => t.status !== 'resolved').length +
                chatMessages.filter(
                  (m) => m.senderUid !== userProfile?.uid && m.senderRole !== 'admin' && !m.read
                ).length
              }
            />


            {/* Side Drawer: Clean Navigation, Full-Page Settings Button & Bulk Actions */}
            {sideDrawerOpen && (
              <div className="fixed inset-0 z-50 flex">
                <div
                  className="fixed inset-0 bg-black/75 backdrop-blur-sm"
                  onClick={() => setSideDrawerOpen(false)}
                />
                <aside className="relative z-10 w-full max-w-[320px] h-full bg-[#11141C] border-r border-white/10 p-5 space-y-6 shadow-2xl flex flex-col justify-between overflow-y-auto">
                  <div className="space-y-6">
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={platformSettings.adminAppIconUrl || DEFAULT_ADMIN_APP_ICON}
                          alt={platformSettings.adminAppName || DEFAULT_ADMIN_APP_NAME}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-lg bg-transparent object-contain shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-white text-sm truncate">
                            {platformSettings.adminAppName || DEFAULT_ADMIN_APP_NAME}
                          </p>
                          <p className="text-[10px] text-emerald-400 font-mono truncate">
                            {platformSettings.adminAppTagline || DEFAULT_ADMIN_APP_TAGLINE}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSideDrawerOpen(false)}
                        className="p-1.5 text-[#9CA3AF] hover:text-white rounded-lg hover:bg-white/5 transition-colors shrink-0"
                        aria-label="Close side panel"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {/* Navigation Menu */}
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider px-2">
                        Platform Navigation
                      </p>
                      {[
                        { id: 'home', label: 'Home Dashboard', Icon: Home },
                        { id: 'ai-supervisor', label: 'AI Supervisor (Sentinel)', Icon: Sparkles },
                        { id: 'users', label: 'Users & Sellers', Icon: Users },
                        { id: 'upload', label: 'Products & APKs', Icon: UploadCloud },
                        { id: 'ads', label: 'Ads & Notifications', Icon: Megaphone },
                        { id: 'vip', label: 'VIP Control Center', Icon: Crown },
                        { id: 'pricing', label: 'Price Center', Icon: DollarSign },
                        { id: 'safety', label: 'Safety & Refunds', Icon: ShieldAlert },
                        { id: 'utility', label: 'System Overview', Icon: Activity },
                      ].map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setCurrentTab(id as AdminTab);
                            setSideDrawerOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors text-left ${
                            currentTab === id
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm'
                              : 'text-[#D1D5DB] border border-transparent hover:text-white hover:bg-white/5'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{label}</span>
                        </button>
                      ))}
                    </div>

                    {/* Dedicated Seller Payouts & Platform Settings Buttons (open full pages) */}
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <p className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider px-2">
                        Finance &amp; Configuration
                      </p>

                      <button
                        type="button"
                        onClick={openPayoutsPage}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-xs font-bold transition-colors ${
                          currentTab === 'payouts'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/45'
                            : 'bg-[#181C26] text-white border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Banknote className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="truncate">Seller Payouts</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/40 text-[10px] font-mono text-emerald-300 shrink-0">
                          {payouts.filter((p) => p.status === 'pending').length > 0
                            ? `${payouts.filter((p) => p.status === 'pending').length} pending`
                            : `${payouts.length} total`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCurrentTab('payment-methods');
                          setSideDrawerOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-xs font-bold transition-colors ${
                          currentTab === 'payment-methods'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/45'
                            : 'bg-[#181C26] text-white border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="truncate">Payment Method Manager</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/40 text-[10px] font-mono text-emerald-300 shrink-0">
                          Gateways
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={openSubscriptionsPage}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-xs font-bold transition-colors ${
                          currentTab === 'subscriptions'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/45'
                            : 'bg-[#181C26] text-white border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="truncate">Subscriptions</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/40 text-[10px] font-mono text-emerald-300 shrink-0">
                          {platformSettings.enableSellerSubscriptions !== false &&
                          platformSettings.enableVipSubscriptions !== false
                            ? 'Active'
                            : 'Paused'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={openBrandingCenterPage}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-xs font-bold transition-colors ${
                          currentTab === 'branding'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/45'
                            : 'bg-[#181C26] text-white border border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/10'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Palette className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="truncate">Branding Center</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/40 text-[10px] font-mono text-emerald-300 shrink-0">
                          User &amp; Admin
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={openPlatformSettingsPage}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-xs font-bold transition-colors ${
                          currentTab === 'settings'
                            ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                            : 'bg-[#181C26] text-white border border-white/10 hover:border-amber-400/40 hover:bg-amber-400/10'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Sliders className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="truncate">Platform Settings</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/40 text-[10px] font-mono text-amber-300 shrink-0">
                          {platformSettings.currencyCode}
                        </span>
                      </button>

                      <GetAppButton
                        appMode="admin"
                        variant="drawer"
                        brandName={platformSettings.adminAppName}
                      />

                      {/* Auto Subscription Ender ON/OFF Toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(platformSettings.autoEndExpiredSubscriptions)}
                        disabled={togglingAutoEnd}
                        onClick={handleToggleAutoEndSubscriptions}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-left border transition-all disabled:opacity-60 ${
                          platformSettings.autoEndExpiredSubscriptions
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
                            : 'bg-[#181C26] border-white/10 text-[#D1D5DB] hover:border-white/25'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {togglingAutoEnd ? (
                            <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
                          ) : (
                            <TimerOff
                              className={`w-4 h-4 shrink-0 ${
                                platformSettings.autoEndExpiredSubscriptions
                                  ? 'text-emerald-400'
                                  : 'text-[#9CA3AF]'
                              }`}
                            />
                          )}
                          <span className="min-w-0">
                            <span className="block text-xs font-bold truncate">
                              Auto Subscription Ender
                            </span>
                            <span className="block text-[10px] text-[#9CA3AF] truncate">
                              Ends expired VIP & Seller plans
                            </span>
                          </span>
                        </span>
                        <span
                          className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors ${
                            platformSettings.autoEndExpiredSubscriptions
                              ? 'bg-emerald-500 border-emerald-400'
                              : 'bg-white/10 border-white/15'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow transform transition-transform mt-[2px] ${
                              platformSettings.autoEndExpiredSubscriptions
                                ? 'translate-x-[17px]'
                                : 'translate-x-[2px]'
                            }`}
                          />
                        </span>
                      </button>
                    </div>

                    {/* Quick Actions */}
                    <div className="p-4 rounded-2xl bg-[#181C26] border border-white/10 space-y-2.5">
                      <p className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                        Quick Actions
                      </p>

                      {actionStatus && (
                        <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300 font-medium">
                          {actionStatus}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={processingBulk}
                        onClick={handleBulkApprovePending}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-400 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                      >
                        {processingBulk ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>Approve Pending APKs</span>
                      </button>
                      <button
                        type="button"
                        disabled={processingBulk}
                        onClick={handleGrantVipToSellers}
                        className="w-full py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <Crown className="w-3.5 h-3.5 shrink-0" />
                        <span>Grant 1yr VIP to Sellers</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => loadAdminData()}
                        className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[#D1D5DB] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>Refresh All Data</span>
                      </button>
                    </div>
                  </div>

                  {/* Drawer Footer */}
                  <div className="pt-4 border-t border-white/10 space-y-2">
                    <a
                      href="/"
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white transition-colors"
                    >
                      <span>Open Public Marketplace</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                </aside>
              </div>
            )}

            {/* Main Admin Content Canvas */}
            <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 min-w-0">
              {dataSyncError && (
                <div className="mb-4 p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-200 flex items-center justify-between gap-3">
                  <span>{dataSyncError}</span>
                  <button
                    type="button"
                    onClick={() => void loadAdminData()}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-semibold shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}
              {currentTab === 'home' && (
                <AdminHomeTab
                  allApps={allApps}
                  users={users}
                  currencyCode={platformSettings.currencyCode}
                  defaultCommissionPct={platformSettings.defaultCommissionPct}
                  onNavigateTab={(tab) => setCurrentTab(tab)}
                />
              )}
              {currentTab === 'ai-supervisor' && (
                <AdminAiSupervisorTab
                  allApps={allApps}
                  users={users}
                  totalRevenueUsd={payouts.reduce((sum, p) => sum + (p.amountUsd || 0), 0) + (vipOrders.length * 9.99)}
                  currencyCode={platformSettings.currencyCode}
                  onOpenAppHealthModal={(app) => {
                    setAnalyzingApp(app);
                    setHealthModalOpen(true);
                  }}
                  onApproveApp={async (appId) => {
                    const targetApp = allApps.find((a) => a.id === appId);
                    if (targetApp && userProfile) {
                      await adminSetAppStatus({ admin: userProfile, app: targetApp, status: 'approved' });
                      await loadAdminData();
                    }
                  }}
                  onRefreshData={() => loadAdminData()}
                />
              )}
              {currentTab === 'users' && (
                <AdminUsersTab
                  users={users}
                  allApps={allApps}
                  onOpenAddUser={() => setAddUserOpen(true)}
                  onOpenUserInfo={(u) => {
                    setSelectedUser(u);
                    setUserInfoOpen(true);
                  }}
                  onOpenSellerManagement={(seller) => {
                    setSelectedSeller(seller);
                    setSellerModalOpen(true);
                  }}
                  onToggleSuspendUser={async (uid, status) => {
                    await adminToggleUserStatus(uid, status as 'active' | 'suspended');
                    await loadAdminData();
                  }}
                  onToggleAutoPayout={async (seller, nextEnabled) => {
                    if (!userProfile) return;
                    await adminToggleSellerAutoPayout(userProfile, seller, nextEnabled);
                    setUsers((prev) =>
                      prev.map((u) =>
                        u.uid === seller.uid ? { ...u, autoPayoutEnabled: nextEnabled } : u
                      )
                    );
                  }}
                  onDeleteUser={async (uid) => {
                    await adminDeleteUser(uid, userProfile || undefined);
                    setUsers((prev) => prev.filter((u) => u.uid !== uid));
                    await loadAdminData();
                  }}
                />
              )}
              {currentTab === 'upload' && (
                <AdminUploadTab
                  allApps={allApps}
                  currencyCode={platformSettings.currencyCode}
                  onOpenUploadTower={() => setUploadTowerOpen(true)}
                  onOpenApkEditor={(app) => {
                    setEditingApp(app);
                    setApkEditorOpen(true);
                  }}
                  onOpenHealthAnalysis={(app) => {
                    setAnalyzingApp(app);
                    setHealthModalOpen(true);
                  }}
                  onUpdateAppStatus={async (appId, status) => {
                    const targetApp = allApps.find((a) => a.id === appId);
                    if (targetApp && userProfile) {
                      await adminSetAppStatus({ admin: userProfile, app: targetApp, status });
                      await loadAdminData();
                    }
                  }}
                  onDeleteApp={async (appId) => {
                    const targetApp = allApps.find((a) => a.id === appId);
                    if (targetApp && userProfile) {
                      await adminDeleteApp(userProfile, targetApp);
                      await loadAdminData();
                    }
                  }}
                />
              )}
              {currentTab === 'ads' && (
                <AdminAdsTab
                  ads={ads}
                  notifications={notifications}
                  users={users}
                  onAddAd={async (newAd) => {
                    await adminSaveHomeAd(newAd);
                    await loadAdminData();
                  }}
                  onDeleteAd={async (adId) => {
                    await adminDeleteHomeAd(adId);
                    await loadAdminData();
                  }}
                  onRefreshNotifications={() => loadAdminData()}
                />
              )}
              {currentTab === 'vip' && (
                <AdminVipControlCenter
                  adminUser={userProfile}
                  allApps={allApps}
                  currencyCode={platformSettings.currencyCode}
                  onCatalogChanged={() => loadAdminData()}
                />
              )}
              {currentTab === 'pricing' && (
                <AdminPriceCenterTab
                  adminUser={userProfile}
                  currencyCode={platformSettings.currencyCode}
                  onPricesChanged={() => loadAdminData()}
                />
              )}
              {currentTab === 'safety' && (
                <AdminModerationTab
                  reports={reports}
                  refundRequests={refundRequests}
                  allApps={allApps}
                  currencyCode={platformSettings.currencyCode}
                  onResolveRefund={async (request, decision, adminNote) => {
                    if (!userProfile) return;
                    const updated = await adminResolveRefundRequest({
                      admin: userProfile,
                      request,
                      decision,
                      adminNote,
                    });
                    setRefundRequests((prev) =>
                      prev.map((item) => (item.id === updated.id ? updated : item))
                    );
                    await loadAdminData();
                  }}
                  onResolveReport={async (report, status) => {
                    if (!userProfile) return;
                    await adminResolveReport(userProfile, report, status);
                    setReports((prev) =>
                      prev.map((item) => (item.id === report.id ? { ...item, status } : item))
                    );
                    await loadAdminData();
                  }}
                  onSuspendApp={async (appId) => {
                    const targetApp = allApps.find((a) => a.id === appId);
                    if (targetApp && userProfile) {
                      await adminSetAppStatus({
                        admin: userProfile,
                        app: targetApp,
                        status: 'suspended',
                      });
                      await loadAdminData();
                    }
                  }}
                />
              )}
              {currentTab === 'utility' && (
                <AdminUtilityTab
                  settings={platformSettings}
                  appCount={allApps.length}
                  userCount={users.length}
                  onOpenSettings={openPlatformSettingsPage}
                  onWipeAllData={handleWipeAllData}
                />
              )}
              {currentTab === 'payouts' && (
                <AdminPayoutsPage
                  payouts={payouts}
                  users={users}
                  developers={developers}
                  vipOrders={vipOrders}
                  allApps={allApps}
                  currencyCode={platformSettings.currencyCode}
                  onUpdatePayoutStatus={async (payout, status, notes) => {
                    if (!userProfile) return;
                    await adminUpdatePayoutStatus({
                      admin: userProfile,
                      payout,
                      status,
                      notes,
                    });
                    setPayouts((prev) =>
                      prev.map((item) =>
                        item.id === payout.id
                          ? {
                              ...item,
                              status,
                              transactionRef: notes?.transactionRef || item.transactionRef,
                              rejectionReason: notes?.rejectionReason || item.rejectionReason,
                              processedAt: new Date(),
                            }
                          : item
                      )
                    );
                  }}
                  onToggleSellerAutoPayout={async (seller, nextEnabled) => {
                    if (!userProfile) return;
                    await adminToggleSellerAutoPayout(userProfile, seller, nextEnabled);
                    setUsers((prev) =>
                      prev.map((u) =>
                        u.uid === seller.uid ? { ...u, autoPayoutEnabled: nextEnabled } : u
                      )
                    );
                  }}
                  onRefresh={() => loadAdminData()}
                  onBack={() => setCurrentTab('home')}
                />
              )}
              {currentTab === 'app-management' && (
                <AdminAppManagementTab
                  allApps={allApps}
                  users={users}
                  currencyCode={platformSettings.currencyCode}
                  onRefresh={() => loadAdminData()}
                  onUpdateApp={async (appId, title, iconUrl, bannerUrl) => {
                    if (userProfile) {
                      await adminUpdateAppListing(userProfile, appId, {
                        title,
                        iconUrl,
                        bannerUrl,
                      });
                      await loadAdminData();
                    }
                  }}
                  onDeleteApp={async (appId) => {
                    const target = allApps.find((a) => a.id === appId);
                    if (target && userProfile) {
                      await adminDeleteApp(userProfile, target);
                      await loadAdminData();
                    }
                  }}
                />
              )}
              {currentTab === 'achievements' && <AdminAchievementsTab />}
              {currentTab === 'diagnostics' && (
                <AdminDiagnosticsTab adminUser={userProfile} onRefresh={() => loadAdminData()} />
              )}
              {currentTab === 'payment-methods' && (
                <AdminPaymentMethodsTab onBack={() => setCurrentTab('home')} />
              )}
              {currentTab === 'subscriptions' && (
                <AdminSubscriptionsPage
                  adminUser={userProfile}
                  currencyCode={platformSettings.currencyCode}
                  platformSettings={platformSettings}
                  onUpdateMasterToggle={handleToggleSubscriptionMaster}
                  onRefreshAll={() => loadAdminData()}
                  onBack={() => setCurrentTab('home')}
                />
              )}
              {currentTab === 'branding' && (
                <AdminBrandingCenterPage
                  settings={platformSettings}
                  saving={savingSettings}
                  notice={settingsNotice}
                  error={settingsError}
                  onUpdateSetting={updateSetting}
                  onSave={handleSavePlatformSettings}
                  onBack={() => setCurrentTab('home')}
                />
              )}
              {currentTab === 'settings' && (
                <AdminPlatformSettingsPage
                  settings={platformSettings}
                  saving={savingSettings}
                  notice={settingsNotice}
                  error={settingsError}
                  processingBulk={processingBulk}
                  actionStatus={actionStatus}
                  onUpdateSetting={updateSetting}
                  onSave={handleSavePlatformSettings}
                  onBulkApprovePending={handleBulkApprovePending}
                  onGrantVipToSellers={handleGrantVipToSellers}
                  onWipeAllData={handleWipeAllData}
                  onRefreshAll={() => loadAdminData()}
                  onBack={() => setCurrentTab('home')}
                />
              )}
            </main>

            {/* Full-Page Panels */}
            <UserManagerModal
              open={addUserOpen}
              onClose={() => setAddUserOpen(false)}
              onAddUser={async (userData) => {
                if (!userProfile) {
                  throw new Error('Admin session not ready. Please try again.');
                }
                const created = await adminCreateUser(userProfile, userData);
                setUsers((prev) => [created, ...prev.filter((u) => u.uid !== created.uid)]);
                await loadAdminData();
              }}
            />

            <UserInfoModal
              adminUser={userProfile}
              user={selectedUser}
              userApps={allApps.filter(
                (a) =>
                  a.developerOwnerUid === selectedUser?.uid ||
                  a.developerId === selectedUser?.uid
              )}
              userOrders={vipOrders.filter((o) => o.uid === selectedUser?.uid)}
              userReports={reports.filter((r) => {
                if (!selectedUser) return false;
                if (r.reporterUid === selectedUser.uid) return true;
                return allApps.some(
                  (a) =>
                    a.id === r.appId &&
                    (a.developerOwnerUid === selectedUser.uid ||
                      a.developerId === selectedUser.uid)
                );
              })}
              open={userInfoOpen}
              onClose={() => setUserInfoOpen(false)}
              onUserUpdated={async (updatedUser) => {
                setSelectedUser(updatedUser);
                setUsers((prev) =>
                  prev.map((u) => (u.uid === updatedUser.uid ? updatedUser : u))
                );
                await loadAdminData();
              }}
              onToggleSuspendUser={async (uid, nextStatus) => {
                await adminToggleUserStatus(uid, nextStatus);
                setSelectedUser((prev) =>
                  prev && prev.uid === uid
                    ? { ...prev, status: nextStatus, suspended: nextStatus === 'suspended' }
                    : prev
                );
                setUsers((prev) =>
                  prev.map((u) =>
                    u.uid === uid
                      ? { ...u, status: nextStatus, suspended: nextStatus === 'suspended' }
                      : u
                  )
                );
                await loadAdminData();
              }}
              onDeleteUser={async (uid) => {
                await adminDeleteUser(uid, userProfile || undefined);
                setUsers((prev) => prev.filter((u) => u.uid !== uid));
                setSelectedUser(null);
                await loadAdminData();
              }}
              onOpenSellerManagement={(seller) => {
                setUserInfoOpen(false);
                setSelectedSeller(seller);
                setSellerModalOpen(true);
              }}
            />

            <SellerManagementModal
              seller={selectedSeller}
              sellerApps={allApps.filter(
                (a) =>
                  a.developerOwnerUid === selectedSeller?.uid ||
                  a.developerId === selectedSeller?.uid
              )}
              open={sellerModalOpen}
              currencyCode={platformSettings.currencyCode}
              onClose={() => setSellerModalOpen(false)}
              onUpdateCommission={async () => {
                await loadAdminData();
              }}
              onUpdateAppStatus={async (appId, status) => {
                const targetApp = allApps.find((a) => a.id === appId);
                if (targetApp && userProfile) {
                  await adminSetAppStatus({ admin: userProfile, app: targetApp, status });
                  await loadAdminData();
                }
              }}
              onDeleteApp={async (appId) => {
                const targetApp = allApps.find((a) => a.id === appId);
                if (targetApp && userProfile) {
                  await adminDeleteApp(userProfile, targetApp);
                  await loadAdminData();
                }
              }}
            />

            <UploadTowerModal
              open={uploadTowerOpen}
              currencyCode={platformSettings.currencyCode}
              onClose={() => setUploadTowerOpen(false)}
              onUploadApp={async (data) => {
                if (userProfile) {
                  await adminCreateAppListing(userProfile, {
                    title: data.title,
                    category: data.category,
                    priceUsd: data.price,
                    localPrice: data.localPrice,
                    localCurrency: data.localCurrency,
                    description: data.description,
                    iconUrl: data.iconUrl,
                    bannerUrl: data.bannerUrl,
                    screenshots: data.screenshots,
                    featured: data.featured,
                    versionName: data.versionName,
                    versionCode: data.versionCode,
                    minAndroid: data.minAndroid,
                    apkStorageId: data.apkStorageId,
                    fileSizeBytes: data.fileSizeBytes,
                    fileSizeLabel: data.fileSizeLabel,
                    sha256: data.sha256,
                  });
                  await loadAdminData();
                }
              }}
            />

            <ApkEditorModal
              app={editingApp}
              open={apkEditorOpen}
              currencyCode={platformSettings.currencyCode}
              onClose={() => setApkEditorOpen(false)}
              onSaveApp={async (updated) => {
                if (userProfile && updated.id) {
                  await adminUpdateAppListing(userProfile, updated.id, updated);
                  await loadAdminData();
                }
              }}
            />

            <ApkHealthAnalysisModal
              app={analyzingApp}
              open={healthModalOpen}
              onClose={() => setHealthModalOpen(false)}
              onForceApprove={async (appId) => {
                const targetApp = allApps.find((a) => a.id === appId);
                if (targetApp && userProfile) {
                  await adminSetAppStatus({ admin: userProfile, app: targetApp, status: 'approved' });
                  await loadAdminData();
                }
              }}
            />

            <AdminNotificationsModal
              open={notificationModalOpen}
              onClose={() => setNotificationModalOpen(false)}
              pendingApps={allApps.filter((a) => a.status === 'pending')}
              reports={reports}
              refundRequests={refundRequests}
              supportTickets={supportTickets}
              chatMessages={chatMessages}
              notifications={notifications}
              adminUid={userProfile?.uid || ''}
              onNavigateTab={(tab) => setCurrentTab(tab)}
              onOpenAppHealthModal={(app) => {
                setAnalyzingApp(app);
                setHealthModalOpen(true);
              }}
              onMarkMessageRead={async (messageId) => {
                await markChatMessageAsRead(messageId);
              }}
              onReplyToUser={async ({ recipientUid, recipientName, text }) => {
                if (!userProfile) return;
                await sendChatMessage({
                  senderUid: userProfile.uid,
                  senderName: userProfile.displayName || 'Vortex Admin',
                  senderRole: 'admin',
                  recipientUid,
                  recipientName,
                  text,
                });
              }}
            />
          </>
        )}

        {authReady && (
          <InstallAppBanner
            appMode="admin"
            brandName={platformSettings.adminAppName}
            brandIconUrl={platformSettings.adminAppIconUrl}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
