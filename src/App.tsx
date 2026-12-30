import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  Bell,
  Bookmark,
  Compass,
  Crown,
  Gamepad2,
  Home,
  Menu,
  MessageSquare,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { InAppChatModal } from './components/chat/InAppChatModal';
import { GetAppButton, InstallAppBanner } from './components/InstallAppBanner';
import { NotificationPermissionBar } from './components/NotificationPermissionBar';
import { NotificationToast } from './components/NotificationToast';
import { NotificationsCenterView } from './components/NotificationsCenterView';
import { VortexSplashScreen } from './components/VortexSplashScreen';
import {
  auth,
  beginAuthFlowGate,
  consumeGoogleRedirectResult,
  testFirestoreConnection,
  waitForAuthFlowGate,
} from './lib/firebase';
import {
  checkGoogleAccountEligibility,
  checkServerEmailVerifiedStatus,
  fetchCatalogIntegrity,
} from './lib/api';
import {
  DEFAULT_USER_APP_ICON,
  DEFAULT_USER_APP_NAME,
  DEFAULT_USER_APP_SHORT_NAME,
  DEFAULT_USER_APP_TAGLINE,
  fetchPlatformSettings,
} from './lib/platformSettings';
import {
  getNotificationPermission,
  isNotificationAllowedByPrefs,
  showBrowserNotification,
  type BrowserNotifPermission,
} from './lib/notifications';
import { INITIAL_CATEGORIES } from './data/seedCatalog';
import {
  checkExistingUserDocument,
  ensureUserDocuments,
  fetchApprovedApps,
  fetchCategories,
  fetchDevelopers,
  fetchNotificationsForUser,
  fetchUserLibrary,
  fetchUserRefundRequests,
  isAccountDeletedError,
  isInitialAdminEmail,
  isUserAccountDeleted,
  markAllNotificationsRead,
  markNotificationRead,
  recordRecentView,
  subscribeApprovedApps,
  subscribeToNotificationsForUser,
  subscribeToUserAccessState,
  toggleFollowDeveloper,
  toggleSavedApp,
  touchUserPresence,
} from './lib/marketplaceService';
import type {
  ActiveView,
  AppEntry,
  AppVersion,
  DeveloperProfile,
  DownloadRecord,
  FollowedDeveloper,
  HomeAd,
  MarketplaceCategory,
  NotificationItem,
  RecentView,
  RefundRequest,
  SavedItem,
  SellerSubscription,
  UnlockedAppRecord,
  UserPrivate,
  UserRewardsSummary,
  VipCampaign,
  VipEligibilitySettings,
  VipMembership,
  VipMembershipEvent,
  VipMembershipPayment,
  VipOffer,
  VipOrder,
  VipPlan,
  VipRedemption,
  VipSupportTicket,
} from './types/marketplace';
import { HomeView } from './components/HomeView';
import { CatalogView } from './components/CatalogView';
import { AppDetailView } from './components/AppDetailView';
import { LibraryView } from './components/LibraryView';
import { ProfileView } from './components/ProfileView';
import { DeveloperPortalView } from './components/DeveloperPortalView';
import { SellerSubscriptionModal } from './components/SellerSubscriptionModal';
import { ProductCheckoutModal } from './components/ProductCheckoutModal';
import { DownloadModal } from './components/DownloadModal';
import { AuthModal } from './components/AuthModal';
import { VerifyEmailView } from './components/VerifyEmailView';
import { InfoPageView } from './components/InfoPageView';
import { isLegalPageKey } from './data/legalPages';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppIcon } from './components/AppIcon';
import { SidePanel, type ProfileSettingsSection } from './components/SidePanel';
import { VipMarketView } from './components/VipMarketView';
import { AchievementBar } from './components/AchievementBar';
import { RewardsCenterView } from './components/RewardsCenterView';
import { formatDate, isSafeUrl } from './lib/format';
import {
  evaluateAchievements,
  getAppPricing,
  savePendingReferralFromUrl,
} from './lib/rewards';
import {
  claimAchievementTokens,
  countUserReviews,
  ensureUserRewards,
  fetchUnlockedApps,
  redeemReferralCode,
  unlockAppWithTokens,
} from './lib/rewardsService';
import {
  buildAdminVipMembership,
  createDefaultVipPlans,
  createDefaultVipSettings,
  evaluateMembershipState,
  isAdminAccount,
  resolveAppVipAccess,
  TIER_LABEL,
} from './lib/vipEngine';
import {
  checkSellerHasActiveVip,
  fetchUserVipState,
  fetchVipCatalogData,
  isSellerAccount,
  purchaseVipProduct,
  redeemVipTokenOffer,
  syncUserMembershipLifecycle,
} from './lib/vipService';
import {
  fetchSellerPlans,
  fetchSellerSubscription,
  isSellerSubscriptionActive,
  SELLER_PLANS,
} from './lib/sellerService';
import { fetchActiveHomeAds, subscribeActiveHomeAds } from './lib/homeAdsService';
import { usePreferences } from './contexts/PreferencesContext';
import { PreferencesCard } from './components/PreferencesCard';
import { BlizzBotWidget } from './components/BlizzBotWidget';

const VIEW_PATHS: Record<ActiveView, string> = {
  home: '/',
  apps: '/apps',
  games: '/games',
  categories: '/categories',
  updates: '/updates',
  library: '/library',
  profile: '/profile',
  developer: '/developer',
  seller: '/seller',
  messages: '/messages',
  vip: '/vip',
  rewards: '/rewards',
  notifications: '/notifications',
  'verify-email': '/verify-email',
  detail: '/app',
  about: '/about',
  privacy: '/privacy',
  terms: '/terms',
  dmca: '/dmca',
  guidelines: '/guidelines',
  faq: '/faq',
  contact: '/contact',
  'report-issue': '/report-issue',
};

function getAppBasePrefix(): string {
  const raw = (import.meta.env?.BASE_URL || '/').replace(/\/+$/, '');
  if (raw && raw !== '/') return raw;
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/vortex-market-premium')) {
    return '/vortex-market-premium';
  }
  return '';
}

function stripBasePrefix(pathname: string): string {
  const prefix = getAppBasePrefix();
  let cleaned = pathname || '/';
  if (prefix && cleaned.startsWith(prefix)) {
    cleaned = cleaned.slice(prefix.length) || '/';
  }
  return cleaned.replace(/\/+$/, '') || '/';
}

function withBasePrefix(routePath: string): string {
  const prefix = getAppBasePrefix();
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return prefix ? `${prefix}${normalized === '/' ? '/' : normalized}` : normalized;
}

function parseRouteFromLocation(): { view: ActiveView; appId: string | null } {
  const params = new URLSearchParams(window.location.search);
  const queryAppId = params.get('app');
  if (queryAppId && queryAppId.trim()) {
    return { view: 'detail', appId: queryAppId.trim() };
  }
  const path = stripBasePrefix(window.location.pathname);
  if (
    path === '/verify-email' ||
    (params.get('mode') === 'verifyEmail' && Boolean(params.get('oobCode')))
  ) {
    return { view: 'verify-email', appId: null };
  }
  if (path.startsWith('/app/')) {
    return { view: 'detail', appId: decodeURIComponent(path.slice(5)) };
  }
  const match = (Object.entries(VIEW_PATHS) as Array<[ActiveView, string]>).find(
    ([k, p]) => k !== 'detail' && p === path
  );
  return { view: match ? match[0] : 'home', appId: null };
}

export default function App() {
  const { t, platformSettings } = usePreferences();
  const platformSettingsRef = useRef(platformSettings);
  platformSettingsRef.current = platformSettings;

  useEffect(() => {
    const title = platformSettings.userAppName || DEFAULT_USER_APP_NAME;
    document.title = title;
    const iconUrl = platformSettings.userAppIconUrl || DEFAULT_USER_APP_ICON;
    const links = document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]');
    links.forEach((lnk) => {
      lnk.href = iconUrl;
    });
  }, [platformSettings.userAppIconUrl, platformSettings.userAppName]);
  const initialRoute = parseRouteFromLocation();
  const [view, setView] = useState<ActiveView>(initialRoute.view);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(initialRoute.appId);
  const [detailActionMode, setDetailActionMode] = useState<'download' | 'update'>('download');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Data state
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [categories, setCategories] = useState<MarketplaceCategory[]>(INITIAL_CATEGORIES);
  const [developers, setDevelopers] = useState<DeveloperProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [homeAds, setHomeAds] = useState<HomeAd[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  // Auth & user library state
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserPrivate | null>(null);
  const [sellerSubscription, setSellerSubscription] = useState<SellerSubscription | null>(null);
  const [showSellerSubModal, setShowSellerSubModal] = useState(false);
  const [sellerSubInitialPlanId, setSellerSubInitialPlanId] = useState<string | undefined>(undefined);
  const [profileFocusSection, setProfileFocusSection] = useState<ProfileSettingsSection | null>(null);
  const [saved, setSaved] = useState<SavedItem[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [recent, setRecent] = useState<RecentView[]>([]);
  const [following, setFollowing] = useState<FollowedDeveloper[]>([]);
  const [rewards, setRewards] = useState<UserRewardsSummary | null>(null);
  const [unlockedApps, setUnlockedApps] = useState<UnlockedAppRecord[]>([]);
  const [userReviewCount, setUserReviewCount] = useState(0);

  // VIP & Seller pricing state
  const [sellerPlans, setSellerPlans] = useState(() => SELLER_PLANS);
  const [vipPlans, setVipPlans] = useState<VipPlan[]>(() => createDefaultVipPlans());
  const [vipSettings, setVipSettings] = useState<VipEligibilitySettings>(() =>
    createDefaultVipSettings()
  );
  const vipSettingsRef = useRef(vipSettings);
  vipSettingsRef.current = vipSettings;
  const [vipOffers, setVipOffers] = useState<VipOffer[]>([]);
  const [vipCampaigns, setVipCampaigns] = useState<VipCampaign[]>([]);
  const [vipMembership, setVipMembership] = useState<VipMembership | null>(null);
  const [vipPayments, setVipPayments] = useState<VipMembershipPayment[]>([]);
  const [vipEvents, setVipEvents] = useState<VipMembershipEvent[]>([]);
  const [vipOrders, setVipOrders] = useState<VipOrder[]>([]);
  const [vipRedemptions, setVipRedemptions] = useState<VipRedemption[]>([]);
  const [vipSupportTickets, setVipSupportTickets] = useState<VipSupportTicket[]>([]);
  const [refundRequests, setRefundRequests] = useState<RefundRequest[]>([]);
  const [unlockProofs, setUnlockProofs] = useState<Record<string, string>>({});

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const integrityMapRef = useRef<Record<string, import('./types/marketplace').ApkIntegrityMeta>>({});

  // Overlays
  const [downloadTarget, setDownloadTarget] = useState<{
    app: AppEntry;
    version?: AppVersion | null;
  } | null>(null);
  const [productCheckoutTarget, setProductCheckoutTarget] = useState<{
    app: AppEntry;
    bundledApps?: AppEntry[];
    resolve: (res: {
      ok: boolean;
      message: string;
      order?: VipOrder;
      unlocked?: UnlockedAppRecord[];
    }) => void;
  } | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalInitialError, setAuthModalInitialError] = useState('');
  const [authModalInitialEmail, setAuthModalInitialEmail] = useState('');
  const [accountDeletedNotice, setAccountDeletedNotice] = useState<string | null>(null);
  const [searchActive, setSearchActive] = useState(false);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [showSidePanel, setShowSidePanel] = useState(false);
  const [notifPermission, setNotifPermission] = useState<BrowserNotifPermission>(() =>
    getNotificationPermission()
  );
  const [forceNotifPrompt, setForceNotifPrompt] = useState(false);
  const [showChatModal, setShowChatModal] = useState(false);
  const [chatParams, setChatParams] = useState<{
    appId?: string;
    appTitle?: string;
    recipientUid?: string;
    recipientName?: string;
  } | undefined>(undefined);
  const [headerVisible, setHeaderVisible] = useState(true);
  const headerRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchActive) {
      setHeaderVisible(true);
      const id = window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [searchActive]);

  useEffect(() => {
    if (!searchActive) return;
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSearchActive(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [searchActive]);

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const currentY = window.scrollY;
        const delta = currentY - lastY;
        if (currentY <= 24 || searchActive) {
          setHeaderVisible(true);
        } else if (delta > 4 && currentY > 40) {
          setHeaderVisible(false);
          setShowNotifPanel(false);
        } else if (delta < -4) {
          setHeaderVisible(true);
        }
        lastY = currentY;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [searchActive]);

  const loadCatalog = useCallback(async (uid?: string) => {
    try {
      const [
        integrityMap,
        remoteApps,
        remoteCats,
        remoteDevs,
        remoteNotifs,
        vipCatalog,
        remoteHomeAds,
        remoteSellerPlans,
      ] = await Promise.all([
        fetchCatalogIntegrity().catch(
          () => ({} as Record<string, import('./types/marketplace').ApkIntegrityMeta>)
        ),
        fetchApprovedApps().catch(() => [] as AppEntry[]),
        fetchCategories().catch(() => INITIAL_CATEGORIES),
        fetchDevelopers().catch(() => [] as DeveloperProfile[]),
        fetchNotificationsForUser(uid).catch(() => [] as NotificationItem[]),
        fetchVipCatalogData().catch(() => null),
        fetchActiveHomeAds().catch(() => [] as HomeAd[]),
        fetchSellerPlans().catch(() => SELLER_PLANS),
      ]);

      integrityMapRef.current = integrityMap;
      if (remoteApps.length > 0) {
        const merged = remoteApps.map((item) => {
          const live = integrityMap[item.apkStorageId];
          if (live && live.available) {
            return {
              ...item,
              fileSizeBytes: live.fileSizeBytes,
              fileSizeLabel: live.fileSizeLabel,
              sha256: live.sha256,
            };
          }
          return item;
        });
        setApps(merged);
      } else {
        setApps([]);
      }

      if (remoteCats.length > 0) setCategories(remoteCats);
      setDevelopers(remoteDevs);
      setNotifications(remoteNotifs);
      setHomeAds(remoteHomeAds);
      if (remoteSellerPlans && remoteSellerPlans.length > 0) {
        setSellerPlans(remoteSellerPlans);
      }
      if (vipCatalog) {
        setVipPlans(vipCatalog.plans);
        setVipSettings(vipCatalog.settings);
        setVipOffers(vipCatalog.offers);
        setVipCampaigns(vipCatalog.campaigns);
      }
      return vipCatalog?.settings;
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const loadLibrary = useCallback(async (uid: string) => {
    try {
      const lib = await fetchUserLibrary(uid);
      setSaved(lib.saved);
      setDownloads(lib.downloads);
      setRecent(lib.recent);
      setFollowing(lib.following);
    } catch {
      // Leave empty library on read error
    }
  }, []);

  const catalogLoadedOnceRef = useRef(false);

  useEffect(() => {
    savePendingReferralFromUrl();
    testFirestoreConnection();
    const releaseRedirectGate = beginAuthFlowGate();
    consumeGoogleRedirectResult(auth)
      .then(async (cred) => {
        if (cred?.user) {
          try {
            const adminUser = isInitialAdminEmail(cred.user.email, cred.user.emailVerified);
            if (!adminUser) {
              const existingDoc = await checkExistingUserDocument(cred.user.uid);
              let eligibility: Awaited<ReturnType<typeof checkGoogleAccountEligibility>> | null = null;
              if (!existingDoc) {
                const idToken = await cred.user.getIdToken();
                eligibility = await checkGoogleAccountEligibility(idToken).catch(() => null);
              }
              if (!existingDoc && (!eligibility || !eligibility.exists)) {
                const rejectedEmail = cred.user.email || '';
                await cred.user.delete().catch(async () => {
                  await signOut(auth).catch(() => {});
                });
                setAuthModalInitialEmail(rejectedEmail);
                setAuthModalInitialError(
                  "Your email doesn't exist in our database. Please create a new account first."
                );
                setShowAuthModal(true);
                return;
              }
              const profile = await ensureUserDocuments(cred.user, {
                phone: eligibility?.phone || undefined,
              });
              setUserProfile(profile);
            } else {
              const profile = await ensureUserDocuments(cred.user);
              setUserProfile(profile);
            }
          } catch (docErr) {
            console.warn('ensureUserDocuments on redirect error:', docErr);
          }
        }
      })
      .catch((err) => {
        console.warn('consumeGoogleRedirectResult error:', err);
      })
      .finally(() => {
        releaseRedirectGate();
      });
    loadCatalog().then(() => {
      catalogLoadedOnceRef.current = true;
    });

    const unsubApps = subscribeApprovedApps((liveApps) => {
      const liveMap = integrityMapRef.current;
      const merged = liveApps.map((item) => {
        const live = liveMap[item.apkStorageId];
        if (live && live.available) {
          return {
            ...item,
            fileSizeBytes: live.fileSizeBytes,
            fileSizeLabel: live.fileSizeLabel,
            sha256: live.sha256,
          };
        }
        return item;
      });
      setApps(merged);
      setLoadingCatalog(false);
    });
    const unsubAds = subscribeActiveHomeAds((liveAds) => {
      setHomeAds(liveAds);
    });
    return () => {
      unsubApps();
      unsubAds();
    };
  }, [loadCatalog]);

  const loadRewards = useCallback(async (uid: string) => {
    try {
      const [summary, unlocked] = await Promise.all([
        ensureUserRewards(uid),
        fetchUnlockedApps(uid),
      ]);
      setRewards(summary);
      setUnlockedApps(unlocked);
    } catch {
      // Keep graceful defaults if rewards read fails
    }
  }, []);

  const loadUserVip = useCallback(
    async (uid: string, activeSettings: VipEligibilitySettings) => {
      try {
        const [vipState, userRefunds] = await Promise.all([
          fetchUserVipState(uid),
          fetchUserRefundRequests(uid),
        ]);
        const syncedMembership = await syncUserMembershipLifecycle({
          membership: vipState.membership,
          settings: activeSettings,
        });
        setVipMembership(syncedMembership);
        setVipPayments(vipState.payments);
        setVipEvents(vipState.events);
        setVipOrders(vipState.orders);
        setVipRedemptions(vipState.redemptions);
        setVipSupportTickets(vipState.supportTickets);
        setRefundRequests(userRefunds);
      } catch {
        // Leave graceful defaults
      }
    },
    []
  );

  const clearUserSessionState = useCallback(() => {
    setUserProfile(null);
    setSellerSubscription(null);
    setSaved([]);
    setDownloads([]);
    setRecent([]);
    setFollowing([]);
    setRewards(null);
    setUnlockedApps([]);
    setUserReviewCount(0);
    setVipMembership(null);
    setVipPayments([]);
    setVipEvents([]);
    setVipOrders([]);
    setVipRedemptions([]);
    setVipSupportTickets([]);
    setRefundRequests([]);
    seenNotifIdsRef.current.clear();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      await waitForAuthFlowGate();
      if (!fbUser || auth.currentUser?.uid !== fbUser.uid) {
        clearUserSessionState();
        setAuthReady(true);
        return;
      }

      try {
        const isAdminUser = isInitialAdminEmail(fbUser.email, fbUser.emailVerified);
        let eligibilityPhone: string | undefined;

        if (!isAdminUser) {
          const deletedFirst = await isUserAccountDeleted(fbUser.uid);
          if (deletedFirst) {
            clearUserSessionState();
            setAccountDeletedNotice(
              'Akaunti yako imefutwa na msimamizi. Huna ruhusa ya kuingia tena.'
            );
            setShowAuthModal(false);
            setShowChatModal(false);
            setDownloadTarget(null);
            await signOut(auth).catch(() => {});
            setAuthReady(true);
            return;
          }

          const existingDoc = await checkExistingUserDocument(fbUser.uid);
          if (!existingDoc) {
            const idToken = await fbUser.getIdToken();
            const eligibility = await checkGoogleAccountEligibility(idToken).catch(() => null);
            if (!eligibility || !eligibility.exists) {
              const rejectedEmail = fbUser.email || '';
              clearUserSessionState();
              await fbUser.delete().catch(async () => {
                await signOut(auth).catch(() => {});
              });
              setAuthModalInitialEmail(rejectedEmail);
              setAuthModalInitialError(
                "Your email doesn't exist in our database. Please create a new account first."
              );
              setShowAuthModal(true);
              setAuthReady(true);
              return;
            }
            if (eligibility.phone) {
              eligibilityPhone = eligibility.phone;
            }
          }
        }

        let profile: UserPrivate;
        try {
          profile = await ensureUserDocuments(fbUser, {
            phone: eligibilityPhone,
          });
        } catch (docErr) {
          const deleted = isAccountDeletedError(docErr) || (await isUserAccountDeleted(fbUser.uid));
          if (deleted) {
            clearUserSessionState();
            setAccountDeletedNotice(
              'Akaunti yako imefutwa na msimamizi. Huna ruhusa ya kuingia tena.'
            );
            setShowAuthModal(false);
            setShowChatModal(false);
            setDownloadTarget(null);
            await signOut(auth).catch(() => {});
            return;
          }
          console.error('ensureUserDocuments fallback:', docErr);
          const fallbackEmail = fbUser.email || `${fbUser.uid}@local.user`;
          const fallbackName = fbUser.displayName || fallbackEmail.split('@')[0] || 'Member';
          profile = {
            uid: fbUser.uid,
            email: fallbackEmail,
            username: fallbackName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'member',
            displayName: fallbackName,
            photoURL: fbUser.photoURL || '',
            bio: '',
            role: 'user',
            emailVerified: fbUser.emailVerified,
            notifReleases: true,
            notifUpdates: true,
            notifAnnouncements: true,
          };
        }

        if (!isAdminUser) {
          const livePlatformSettings = await fetchPlatformSettings().catch(
            () => platformSettingsRef.current
          );
          if (
            livePlatformSettings.requireEmailVerification &&
            !fbUser.emailVerified &&
            !profile.emailVerified
          ) {
            const idToken = await fbUser.getIdToken();
            const serverStatus = await checkServerEmailVerifiedStatus(idToken).catch(() => ({
              verified: false,
            }));
            if (serverStatus.verified) {
              profile = await ensureUserDocuments(fbUser, { emailVerified: true });
            } else {
              clearUserSessionState();
              await signOut(auth).catch(() => {});
              setAuthReady(true);
              return;
            }
          }
        }

        setAccountDeletedNotice(null);
        setUserProfile(profile);

        const catalogOrNotifsPromise = catalogLoadedOnceRef.current
          ? fetchNotificationsForUser(fbUser.uid)
              .then((notifs) => {
                setNotifications(notifs);
                return vipSettingsRef.current;
              })
              .catch(() => vipSettingsRef.current)
          : loadCatalog(fbUser.uid).then((s) => {
              catalogLoadedOnceRef.current = true;
              return s;
            });

        const [fetchedSettings, fetchedSellerSub] = await Promise.all([
          catalogOrNotifsPromise,
          fetchSellerSubscription(fbUser.uid),
          loadLibrary(fbUser.uid),
          loadRewards(fbUser.uid),
        ]);
        setSellerSubscription(fetchedSellerSub);
        await loadUserVip(fbUser.uid, fetchedSettings || vipSettingsRef.current);
      } catch (err) {
        console.error('Auth hydration error:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [clearUserSessionState, loadCatalog, loadLibrary, loadRewards, loadUserVip]);

  useEffect(() => {
    if (!userProfile?.uid || isAdminAccount(userProfile)) return;
    const unsub = subscribeToUserAccessState(userProfile.uid, {
      onDeleted: () => {
        clearUserSessionState();
        setAccountDeletedNotice(
          'Akaunti yako imefutwa na msimamizi. Umetolewa kwenye mfumo mara moja.'
        );
        setShowAuthModal(false);
        setShowChatModal(false);
        setDownloadTarget(null);
        void signOut(auth).catch(() => {});
      },
      onProfileUpdate: (updated) => {
        setUserProfile((prev) => (prev && prev.uid === updated.uid ? { ...prev, ...updated } : prev));
      },
    });
    return () => unsub();
  }, [clearUserSessionState, userProfile?.uid, userProfile?.role, userProfile?.email]);

  useEffect(() => {
    if (!userProfile || apps.length === 0) return;
    countUserReviews(
      apps.map((a) => a.id),
      userProfile.uid
    )
      .then(setUserReviewCount)
      .catch(() => {});
  }, [apps, userProfile]);

  useEffect(() => {
    if (!userProfile?.uid) return;
    const uid = userProfile.uid;
    void touchUserPresence(uid);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void touchUserPresence(uid);
      }
    }, 5 * 60_000);
    return () => window.clearInterval(interval);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!authReady) return;
    seenNotifIdsRef.current.clear();
    const unsub = subscribeToNotificationsForUser(userProfile?.uid, (liveNotifs) => {
      setNotifications(liveNotifs);
    });
    return () => unsub();
  }, [authReady, userProfile?.uid]);

  const savedIds = useMemo(() => new Set(saved.map((s) => s.appId)), [saved]);
  const followedDevIds = useMemo(() => new Set(following.map((f) => f.developerId)), [following]);
  const downloadedIds = useMemo(() => new Set(downloads.map((d) => d.appId)), [downloads]);
  const unlockedIds = useMemo(() => new Set(unlockedApps.map((u) => u.appId)), [unlockedApps]);

  const achievementItems = useMemo(
    () =>
      evaluateAchievements({
        signedIn: Boolean(userProfile),
        downloadCount: downloadedIds.size,
        savedCount: savedIds.size,
        referralCount: rewards?.referralCount || 0,
        reviewCount: userReviewCount,
        claimedIds: rewards?.claimedAchievements || [],
      }),
    [downloadedIds.size, rewards?.claimedAchievements, rewards?.referralCount, savedIds.size, userProfile, userReviewCount]
  );

  const tokenBalance = rewards?.tokenBalance || 0;
  const claimableCount = useMemo(
    () => achievementItems.filter((i) => i.claimable).length,
    [achievementItems]
  );
  const affordableTokenCount = useMemo(
    () =>
      apps.filter((app) => {
        const p = getAppPricing(app);
        return p.type === 'token' && (unlockedIds.has(app.id) || tokenBalance >= p.tokenPrice);
      }).length,
    [apps, tokenBalance, unlockedIds]
  );

  const isAdmin = useMemo(() => isAdminAccount(userProfile), [userProfile]);

  const effectiveVipMembership = useMemo(
    () => (isAdmin && userProfile ? buildAdminVipMembership(userProfile) : vipMembership),
    [isAdmin, userProfile, vipMembership]
  );

  const vipEval = useMemo(
    () => evaluateMembershipState(effectiveVipMembership, vipSettings),
    [effectiveVipMembership, vipSettings]
  );
  const isSeller = useMemo(
    () =>
      isAdmin ||
      isSellerSubscriptionActive(sellerSubscription) ||
      isSellerAccount(userProfile, developers),
    [developers, isAdmin, sellerSubscription, userProfile]
  );

  const selectedApp = useMemo(
    () => apps.find((a) => a.id === selectedAppId) || null,
    [apps, selectedAppId]
  );

  const selectedAppDev = useMemo(
    () => (selectedApp ? developers.find((d) => d.id === selectedApp.developerId) : undefined),
    [selectedApp, developers]
  );

  // Count only unread notifications addressed to the currently signed-in user.
  // Broadcast announcements are intentionally excluded from the personal unread dot.
  const unreadCount = useMemo(
    () => userProfile?.uid
      ? notifications.filter((n) => n.recipientUid === userProfile.uid && n.read !== true).length
      : 0,
    [notifications, userProfile?.uid]
  );

  useEffect(() => {
    if (notifications.length === 0) return;
    if (seenNotifIdsRef.current.size === 0) {
      notifications.forEach((n) => seenNotifIdsRef.current.add(n.id));
      return;
    }
    const freshEvents = notifications.filter(
      (n) =>
        !seenNotifIdsRef.current.has(n.id) &&
        ((userProfile?.uid && n.recipientUid === userProfile.uid && !n.read) ||
          n.recipientUid === 'broadcast') &&
        isNotificationAllowedByPrefs(n.type, userProfile)
    );
    notifications.forEach((n) => seenNotifIdsRef.current.add(n.id));
    if (freshEvents.length > 0 && getNotificationPermission() === 'granted') {
      const top = freshEvents[0];
      void showBrowserNotification({
        title: top.title,
        body: top.message,
        tag: top.id,
        url: top.linkAppId ? `/app/${encodeURIComponent(top.linkAppId)}` : '/notifications',
      });
    }
  }, [notifications, userProfile]);

  const quickSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return apps.slice(0, 5);
    return apps
      .filter((a) =>
        [a.title, a.developerName, a.category, ...(a.tags || [])]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 6);
  }, [apps, searchQuery]);

  useEffect(() => {
    const onPopState = () => {
      const next = parseRouteFromLocation();
      setView(next.view);
      setSelectedAppId(next.appId);
      setDetailActionMode('download');
      setHeaderVisible(true);
      setShowNotifPanel(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextView: ActiveView, category?: string) => {
    if (category) setSelectedCategory(category);
    const nextPath = withBasePrefix(VIEW_PATHS[nextView] || '/');
    if (window.location.pathname !== nextPath || window.location.search) {
      window.history.pushState({ view: nextView }, '', nextPath);
    }
    setView(nextView);
    if (nextView !== 'detail') {
      setSelectedAppId(null);
      setDetailActionMode('download');
    }
    setShowNotifPanel(false);
    setSearchActive(false);
    setHeaderVisible(true);
    window.scrollTo(0, 0);
  };

  const handleSelectApp = (app: AppEntry, mode: 'download' | 'update' = 'download') => {
    const nextPath = withBasePrefix(`/app/${encodeURIComponent(app.id)}`);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ view: 'detail', appId: app.id }, '', nextPath);
    }
    setSelectedAppId(app.id);
    setDetailActionMode(mode);
    setView('detail');
    setSearchActive(false);
    setHeaderVisible(true);
    window.scrollTo(0, 0);
    if (userProfile) {
      recordRecentView(userProfile.uid, app).then(() => loadLibrary(userProfile.uid));
    }
  };

  const handleOpenInternalPath = (rawPath: string) => {
    const cleanPath = stripBasePrefix(rawPath.split('?')[0]);
    if (cleanPath.startsWith('/app/')) {
      const targetId = decodeURIComponent(cleanPath.slice(5));
      const found = apps.find((a) => a.id === targetId);
      if (found) {
        handleSelectApp(found);
        return;
      }
    }
    const matched = (Object.entries(VIEW_PATHS) as Array<[ActiveView, string]>).find(
      ([k, p]) => k !== 'detail' && p === cleanPath
    );
    navigate(matched ? matched[0] : 'home');
  };

  const handleToggleSave = async (app: AppEntry) => {
    if (!userProfile) {
      setShowAuthModal(true);
      return;
    }
    const isNowSaved = await toggleSavedApp(userProfile.uid, app, savedIds.has(app.id));
    setSaved((prev) =>
      isNowSaved
        ? [
            {
              appId: app.id,
              type: app.type,
              title: app.title,
              iconUrl: app.iconUrl,
              category: app.category,
              savedAt: new Date(),
            },
            ...prev,
          ]
        : prev.filter((s) => s.appId !== app.id)
    );
  };

  const handleToggleFollow = async (dev: DeveloperProfile) => {
    if (!userProfile) {
      setShowAuthModal(true);
      return;
    }
    const nowFollowing = await toggleFollowDeveloper(
      userProfile.uid,
      dev,
      followedDevIds.has(dev.id)
    );
    setFollowing((prev) =>
      nowFollowing
        ? [{ developerId: dev.id, studioName: dev.studioName, followedAt: new Date() }, ...prev]
        : prev.filter((f) => f.developerId !== dev.id)
    );
    setDevelopers((prev) =>
      prev.map((d) =>
        d.id === dev.id
          ? { ...d, followerCount: Math.max(0, d.followerCount + (nowFollowing ? 1 : -1)) }
          : d
      )
    );
  };

  const handleDownloaded = (appId: string) => {
    setApps((prev) =>
      prev.map((a) => (a.id === appId ? { ...a, downloadCount: (a.downloadCount || 0) + 1 } : a))
    );
    if (userProfile) {
      loadLibrary(userProfile.uid);
    }
  };

  const handleRequestDownload = (app: AppEntry, version?: AppVersion | null) => {
    if (isAdmin) {
      setDownloadTarget({ app, version });
      return;
    }
    const p = getAppPricing(app);
    const unlocked = unlockedIds.has(app.id);
    const vipRes = resolveAppVipAccess({
      app,
      membership: effectiveVipMembership,
      plans: vipPlans,
      offers: vipOffers,
      settings: vipSettings,
      isUnlocked: unlocked,
    });
    if ((!vipRes.canAccess && !unlocked) || (p.type !== 'free' && !unlocked)) {
      handleSelectApp(app);
      return;
    }
    setDownloadTarget({ app, version });
  };

  const handleClaimAchievement = async (achievementId: string) => {
    if (!userProfile || !rewards) {
      setShowAuthModal(true);
      return;
    }
    const updated = await claimAchievementTokens({
      uid: userProfile.uid,
      achievementId,
      current: rewards,
    });
    setRewards(updated);
  };

  const handleRedeemReferral = async (code: string) => {
    if (!userProfile || !rewards) {
      setShowAuthModal(true);
      return { ok: false, message: 'Sign in first to redeem a referral code.' };
    }
    const res = await redeemReferralCode({
      uid: userProfile.uid,
      code,
      current: rewards,
    });
    if (res.ok && res.updated) setRewards(res.updated);
    return { ok: res.ok, message: res.message };
  };

  const handleUnlockWithTokens = async (app: AppEntry, customCost?: number) => {
    if (!userProfile || !rewards) {
      setShowAuthModal(true);
      return { ok: false, message: 'Sign in to unlock apps with tokens.' };
    }
    const pricing = getAppPricing(app);
    if (pricing.type !== 'token') {
      return { ok: false, message: 'This app does not use token unlocking.' };
    }
    const cost = typeof customCost === 'number' && customCost > 0 ? customCost : pricing.tokenPrice;
    const res = await unlockAppWithTokens({
      uid: userProfile.uid,
      appId: app.id,
      tokenCost: cost,
      current: rewards,
    });
    if (res.ok && res.updated) {
      setRewards(res.updated);
      if (res.unlockProof) {
        setUnlockProofs((prev) => ({ ...prev, [app.id]: res.unlockProof! }));
      }
      setUnlockedApps((prev) =>
        prev.some((u) => u.appId === app.id)
          ? prev
          : [
              ...prev,
              {
                appId: app.id,
                pricingType: 'token',
                tokenCost: cost,
                source: 'token',
                unlockedAt: new Date(),
              },
            ]
      );
    }
    return { ok: res.ok, message: res.message };
  };

  const executePurchaseVipProduct = async (
    app: AppEntry,
    bundledApps?: AppEntry[],
    paymentMeta?: { paymentTxId?: string; paymentRef?: string; mode?: 'live' | 'sandbox' }
  ) => {
    if (!userProfile) {
      setShowAuthModal(true);
      return { ok: false, message: 'Sign in to complete purchase.' };
    }
    const sellerMembershipActive = await checkSellerHasActiveVip(app.developerOwnerUid);
    const res = await purchaseVipProduct({
      user: userProfile,
      app,
      bundledApps,
      membership: effectiveVipMembership,
      plans: vipPlans,
      offers: vipOffers,
      settings: vipSettings,
      sellerMembershipActive,
      isUnlocked: isAdmin || unlockedIds.has(app.id),
      paymentTxId: paymentMeta?.paymentTxId,
      paymentRef: paymentMeta?.paymentRef,
      paymentMode: paymentMeta?.mode,
    });
    if (res.ok) {
      if (res.order) {
        setVipOrders((prev) => [res.order!, ...prev]);
      }
      if (res.unlockProof) {
        setUnlockProofs((prev) => {
          const next = { ...prev, [app.id]: res.unlockProof! };
          for (const b of bundledApps || []) {
            next[b.id] = res.unlockProof!;
          }
          return next;
        });
      }
      if (res.unlocked && res.unlocked.length > 0) {
        setUnlockedApps((prev) => {
          const existing = new Set(prev.map((u) => u.appId));
          const additions = res.unlocked!.filter((u) => !existing.has(u.appId));
          return [...prev, ...additions];
        });
      }
      loadCatalog(userProfile.uid);
    }
    return res;
  };

  const handlePurchaseVipProduct = (
    app: AppEntry,
    bundledApps?: AppEntry[]
  ): Promise<{
    ok: boolean;
    message: string;
    order?: VipOrder;
    unlocked?: UnlockedAppRecord[];
  }> => {
    if (!userProfile) {
      setShowAuthModal(true);
      return Promise.resolve({ ok: false, message: 'Sign in to complete purchase.' });
    }
    return new Promise((resolve) => {
      setProductCheckoutTarget({ app, bundledApps, resolve });
    });
  };

  const handleRedeemVipTokenOffer = async (offer: VipOffer, targetApps: AppEntry[]) => {
    if (!userProfile || !rewards) {
      setShowAuthModal(true);
      return { ok: false, message: 'Sign in to redeem VIP token offers.' };
    }
    const res = await redeemVipTokenOffer({
      uid: userProfile.uid,
      membership: effectiveVipMembership,
      settings: vipSettings,
      offer,
      targetApps,
      rewards,
    });
    if (res.ok) {
      if (res.updatedRewards) setRewards(res.updatedRewards);
      if (res.unlockedApps && res.unlockedApps.length > 0) {
        setUnlockedApps((prev) => {
          const existing = new Set(prev.map((u) => u.appId));
          const additions = res.unlockedApps!.filter((u) => !existing.has(u.appId));
          return [...prev, ...additions];
        });
      }
      await Promise.all([
        loadUserVip(userProfile.uid, vipSettings),
        loadCatalog(userProfile.uid),
      ]);
    }
    return { ok: res.ok, message: res.message };
  };

  const handleMarkNotifRead = async (notif: NotificationItem) => {
    if (notif.recipientUid !== 'broadcast' && !notif.read) {
      await markNotificationRead(notif.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
      );
    }
    if (notif.linkAppId) {
      const target = apps.find((a) => a.id === notif.linkAppId);
      if (target) {
        setShowNotifPanel(false);
        handleSelectApp(target);
      }
    }
  };

  const handleMarkAllNotifsRead = async () => {
    if (!userProfile || unreadCount === 0) return;
    setNotifications((prev) =>
      prev.map((n) => (n.recipientUid === userProfile.uid ? { ...n, read: true } : n))
    );
    await markAllNotificationsRead(userProfile.uid, notifications);
  };

  const navButtons: Array<{ id: ActiveView; label: string; Icon: typeof Home }> = [
    { id: 'home', label: t('nav.home'), Icon: Home },
    { id: 'apps', label: t('nav.apps'), Icon: Compass },
    { id: 'games', label: t('nav.games'), Icon: Gamepad2 },
    { id: 'library', label: t('nav.library'), Icon: Bookmark },
  ];

  const handleAuthSuccess = (
    user?: import('firebase/auth').User,
    profile?: UserPrivate
  ) => {
    if (profile) {
      setUserProfile(profile);
    } else if (user) {
      const fallbackEmail = user.email || `${user.uid}@local.user`;
      const fallbackName = user.displayName || fallbackEmail.split('@')[0] || 'Member';
      setUserProfile({
        uid: user.uid,
        email: fallbackEmail,
        username: fallbackName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'member',
        displayName: fallbackName,
        photoURL: user.photoURL || '',
        bio: '',
        role: 'user',
        emailVerified: user.emailVerified,
        notifReleases: true,
        notifUpdates: true,
        notifAnnouncements: true,
      });
    }
    setAuthModalInitialError('');
    setAuthModalInitialEmail('');
    setShowAuthModal(false);
  };

  if (view === 'verify-email') {
    return (
      <ErrorBoundary>
        <VerifyEmailView
          onBackToLogin={(prefillEmail) => {
            setAuthModalInitialError('');
            setAuthModalInitialEmail(prefillEmail || '');
            navigate('home');
            setShowAuthModal(true);
          }}
          onGoHome={() => navigate('home')}
        />
        {showAuthModal && (
          <AuthModal
            initialError={authModalInitialError}
            initialEmail={authModalInitialEmail}
            onClose={() => {
              setShowAuthModal(false);
              setAuthModalInitialError('');
              setAuthModalInitialEmail('');
            }}
            onSuccess={handleAuthSuccess}
          />
        )}
      </ErrorBoundary>
    );
  }

  if (isLegalPageKey(view)) {
    return (
      <ErrorBoundary>
        <InfoPageView
          pageKey={view}
          user={userProfile}
          onBack={() => navigate('home')}
          onOpenPage={(key) => navigate(key)}
          onRequestAuth={() => setShowAuthModal(true)}
        />
        {showAuthModal && (
          <AuthModal
            initialError={authModalInitialError}
            initialEmail={authModalInitialEmail}
            onClose={() => {
              setShowAuthModal(false);
              setAuthModalInitialError('');
              setAuthModalInitialEmail('');
            }}
            onSuccess={handleAuthSuccess}
          />
        )}
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <VortexSplashScreen
        active={!authReady || loadingCatalog}
        ariaLabel={`${platformSettings.userAppName || DEFAULT_USER_APP_NAME} loading`}
        appName={platformSettings.userAppShortName || DEFAULT_USER_APP_SHORT_NAME}
        subtitle={platformSettings.userAppTagline || DEFAULT_USER_APP_TAGLINE}
        logoSrc={platformSettings.userAppIconUrl || `${import.meta.env.BASE_URL}pwa-512x512.png`}
        logoAlt={platformSettings.userAppName || DEFAULT_USER_APP_NAME}
      />
      <div className="min-h-screen flex flex-col bg-[#0D0F13] text-[#F3F4F6]">
        {/* Floating Scroll-Aware Header */}
        <header
          ref={headerRef}
          className={`fixed top-3 left-3 right-3 sm:left-6 sm:right-6 max-w-[1280px] mx-auto z-40 rounded-2xl vault-glass border border-white/10 shadow-2xl transition-all duration-300 ease-out ${
            headerVisible
              ? 'translate-y-0 opacity-100'
              : '-translate-y-24 opacity-0 pointer-events-none'
          }`}
        >
          <div className="px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2.5 sm:gap-3">
            {/* Left Zone: 3-bar Menu + Profile Pic / Username OR Inline Search Bar */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  setSearchActive(false);
                  setShowSidePanel(true);
                }}
                className="relative p-2 text-[#F3F4F6] hover:text-[#10B981] rounded-xl hover:bg-white/5 transition-all active:scale-95 shrink-0"
                aria-label={unreadCount > 0 ? `Open menu panel, ${unreadCount} unread notifications` : 'Open menu panel'}
                aria-haspopup="dialog"
              >
                <Menu className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span
                    aria-label={`${unreadCount} unread notifications`}
                    className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#EF4444] ring-2 ring-[#0D0F13] shadow-[0_0_8px_rgba(239,68,68,0.55)]"
                  />
                )}
              </button>

              {searchActive ? (
                <div className="flex-1 min-w-0 max-w-md flex items-center gap-2 h-9 px-3 rounded-xl bg-white/[0.06] border border-[#10B981]/50 focus-within:border-[#10B981] transition-all">
                  <Search className="w-4 h-4 text-[#10B981] shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setSearchActive(false);
                        navigate('categories');
                      } else if (e.key === 'Escape') {
                        setSearchQuery('');
                        setSearchActive(false);
                      }
                    }}
                    placeholder={t('nav.searchAppsPlaceholder')}
                    aria-label={t('nav.searchAppsPlaceholder')}
                    className="w-full min-w-0 bg-transparent text-sm text-[#F3F4F6] placeholder:text-[#9CA3AF] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchActive(false);
                    }}
                    className="p-0.5 text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors shrink-0"
                    aria-label="Close search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => (userProfile ? navigate('profile') : setShowAuthModal(true))}
                  disabled={!authReady && !userProfile}
                  className="flex items-center gap-2.5 min-w-0 pr-2 py-1 rounded-full hover:bg-white/5 transition-all active:scale-[0.98]"
                  aria-label={userProfile ? t('nav.accountSettings') : t('nav.signIn')}
                >
                  <div className="w-8 h-8 rounded-full overflow-hidden bg-[#222631] flex items-center justify-center border border-[#10B981]/40 shrink-0">
                    {userProfile?.photoURL && isSafeUrl(userProfile.photoURL) ? (
                      <img
                        src={userProfile.photoURL}
                        alt={userProfile.displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-4 h-4 text-[#10B981]" />
                    )}
                  </div>
                  <span className="text-sm font-medium text-[#F3F4F6] truncate max-w-[78px] sm:max-w-[200px]">
                    {userProfile ? userProfile.displayName : t('nav.signIn')}
                  </span>
                </button>
              )}
            </div>

            {/* Right Zone: Get App + Search Icon + Notification Icon + Messages + VIP Crown */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {!searchActive && <GetAppButton appMode="user" variant="header" />}
              {!searchActive && (
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifPanel(false);
                    setHeaderVisible(true);
                    setSearchActive(true);
                  }}
                  className="p-2 text-[#D1D5DB] hover:text-[#10B981] rounded-xl hover:bg-white/5 transition-all active:scale-95"
                  aria-label="Search apps and games"
                  title="Search apps & games"
                >
                  <Search className="w-5 h-5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSearchActive(false);
                  setShowNotifPanel(false);
                  navigate('notifications');
                }}
                className={`p-2 rounded-xl transition-all active:scale-95 relative ${
                  view === 'notifications'
                    ? 'bg-emerald-500 text-[#090A0F]'
                    : 'text-[#D1D5DB] hover:text-[#10B981] hover:bg-white/5'
                }`}
                aria-label="Open Notification Center"
                title="Notification Center"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && view !== 'notifications' && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#10B981]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setChatParams(undefined);
                  setShowChatModal(true);
                }}
                className={`p-2 rounded-xl transition-all active:scale-95 relative ${
                  showChatModal || view === 'messages'
                    ? 'bg-emerald-500 text-[#090A0F]'
                    : 'text-[#D1D5DB] hover:text-[#10B981] hover:bg-white/5'
                }`}
                aria-label="In-App Messages & Broadcast Alerts"
                title="In-App Messages & Broadcast Alerts"
              >
                <MessageSquare className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => navigate('vip')}
                className={`p-2 rounded-xl border transition-all active:scale-95 relative ${
                  view === 'vip'
                    ? 'bg-[#D4AF37] text-[#080808] border-[#D4AF37]'
                    : 'bg-[#D4AF37]/12 text-[#D4AF37] border-[#D4AF37]/35 hover:bg-[#D4AF37]/25'
                }`}
                aria-label="Open Premium VIP Market"
                title={vipEval.isActiveVip && vipEval.tier ? `VIP Market (${TIER_LABEL[vipEval.tier]})` : 'Premium VIP Market'}
              >
                <Crown className="w-5 h-5" />
                {vipEval.isActiveVip && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0D0F13]" />
                )}
              </button>
            </div>
          </div>

          {searchActive &&
            searchQuery.trim().length > 0 &&
            !['apps', 'games', 'categories', 'updates'].includes(view) && (
              <div className="border-t border-white/[0.07] max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
                {quickSearchResults.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#9CA3AF]">
                    {t('nav.noAppsMatch')} &ldquo;{searchQuery.trim()}&rdquo;.
                  </p>
                ) : (
                  <>
                    {quickSearchResults.map((app) => (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => handleSelectApp(app)}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] text-left transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#F3F4F6] truncate">{app.title}</p>
                            <p className="text-xs text-[#9CA3AF] truncate">
                              {app.developerName} · {app.category}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-nums text-[11px] text-[#10B981] shrink-0">
                          v{app.currentVersion}
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSearchActive(false);
                        navigate('categories');
                      }}
                      className="w-full px-4 py-2.5 text-center text-xs font-medium text-[#10B981] hover:bg-white/[0.03] transition-colors"
                    >
                      {t('nav.viewAllResults')} &ldquo;{searchQuery.trim()}&rdquo;
                    </button>
                  </>
                )}
              </div>
            )}
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-5 sm:px-8 pt-24 pb-24">
          {accountDeletedNotice && (
            <div className="mb-5 flex items-start justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3.5 text-sm text-red-200 shadow-lg">
              <div className="space-y-0.5">
                <p className="font-semibold text-red-100">Akaunti Imeondolewa</p>
                <p className="text-xs text-red-200/90">{accountDeletedNotice}</p>
              </div>
              <button
                type="button"
                onClick={() => setAccountDeletedNotice(null)}
                className="p-1 rounded-lg text-red-200 hover:bg-red-500/20 transition-colors shrink-0"
                aria-label="Funga ujumbe"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {view !== 'rewards' && (
            <AchievementBar
              items={achievementItems}
              tokenBalance={tokenBalance}
              signedIn={Boolean(userProfile)}
              onOpenRewards={() => navigate('rewards')}
            />
          )}

          {loadingCatalog ? (
            <div className="space-y-8 animate-pulse">
              <div className="h-[380px] rounded-3xl bg-[#171A22]" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-44 rounded-2xl bg-[#171A22]" />
                ))}
              </div>
            </div>
          ) : (
            <div
              key={view === 'detail' ? `detail-${selectedAppId ?? 'none'}` : view}
              className="page-enter"
            >
              {view === 'home' ? (
                <HomeView
                  apps={apps}
                  developers={developers}
                  categories={categories}
                  homeAds={homeAds}
                  followedDevIds={followedDevIds}
                  loadingCatalog={loadingCatalog}
                  onSelectApp={handleSelectApp}
                  onDownloadApp={handleRequestDownload}
                  onNavigate={navigate}
                  onOpenInternalPath={handleOpenInternalPath}
                  onToggleFollow={handleToggleFollow}
                />
              ) : view === 'detail' && selectedApp ? (
                <AppDetailView
                  app={selectedApp}
                  allApps={apps}
                  developer={selectedAppDev}
                  user={userProfile}
                  userDownloads={downloads}
                  isSaved={savedIds.has(selectedApp.id)}
                  isFollowingDev={selectedAppDev ? followedDevIds.has(selectedAppDev.id) : false}
                  hasDownloaded={downloadedIds.has(selectedApp.id)}
                  actionMode={detailActionMode}
                  tokenBalance={tokenBalance}
                  isUnlocked={isAdmin || unlockedIds.has(selectedApp.id)}
                  unlockProof={unlockProofs[selectedApp.id]}
                  vipMembership={effectiveVipMembership}
                  vipPlans={vipPlans}
                  vipOffers={vipOffers}
                  vipSettings={vipSettings}
                  userVipOrders={vipOrders}
                  userRefundRequests={refundRequests}
                  onRefundSubmitted={(req) => setRefundRequests((prev) => [req, ...prev])}
                  onUnlockWithTokens={handleUnlockWithTokens}
                  onPurchaseVipProduct={handlePurchaseVipProduct}
                  onRedeemVipTokenOffer={handleRedeemVipTokenOffer}
                  onOpenVipMarket={() => navigate('vip')}
                  onOpenRewards={() => navigate('rewards')}
                  onBack={() => navigate('home')}
                  onSelectApp={handleSelectApp}
                  onDownload={handleRequestDownload}
                  onDownloaded={handleDownloaded}
                  onToggleSave={handleToggleSave}
                  onToggleFollow={handleToggleFollow}
                  onRequestAuth={() => setShowAuthModal(true)}
                  onOpenChat={(targetApp) => {
                    setChatParams({
                      appId: targetApp.id,
                      appTitle: targetApp.title,
                      recipientUid: targetApp.developerOwnerUid,
                      recipientName: targetApp.developerName,
                    });
                    setShowChatModal(true);
                  }}
                  onReviewUpdated={() => {
                    loadCatalog(userProfile?.uid);
                    if (userProfile) {
                      countUserReviews(
                        apps.map((a) => a.id),
                        userProfile.uid
                      )
                        .then(setUserReviewCount)
                        .catch(() => {});
                    }
                  }}
                />
              ) : view === 'apps' || view === 'games' || view === 'categories' || view === 'updates' ? (
                <CatalogView
                  mode={view}
                  apps={apps}
                  categories={categories}
                  searchQuery={searchQuery}
                  selectedCategory={selectedCategory}
                  onSearchChange={setSearchQuery}
                  onCategoryChange={setSelectedCategory}
                  onSelectApp={handleSelectApp}
                  onDownloadApp={handleRequestDownload}
                />
              ) : view === 'library' ? (
                <LibraryView
                  user={userProfile}
                  apps={apps}
                  developers={developers}
                  saved={saved}
                  downloads={downloads}
                  recent={recent}
                  following={following}
                  onSelectApp={handleSelectApp}
                  onDownloadApp={handleRequestDownload}
                  onToggleFollow={handleToggleFollow}
                  onRequestAuth={() => setShowAuthModal(true)}
                />
              ) : view === 'rewards' ? (
                <RewardsCenterView
                  user={userProfile}
                  rewards={rewards}
                  achievements={achievementItems}
                  apps={apps}
                  unlockedIds={unlockedIds}
                  onBack={() => navigate('home')}
                  onRequestAuth={() => setShowAuthModal(true)}
                  onClaimAchievement={handleClaimAchievement}
                  onRedeemReferral={handleRedeemReferral}
                  onUnlockWithTokens={handleUnlockWithTokens}
                  onSelectApp={handleSelectApp}
                />
              ) : view === 'profile' ? (
                userProfile ? (
                  <ProfileView
                    user={userProfile}
                    sellerSubscription={sellerSubscription}
                    vipMembership={effectiveVipMembership}
                    vipSettings={vipSettings}
                    refundRequests={refundRequests}
                    focusSection={profileFocusSection}
                    onProfileSaved={(updated) => setUserProfile(updated)}
                    onRefundSubmitted={(req) => setRefundRequests((prev) => [req, ...prev])}
                    onNavigate={navigate}
                    onOpenSellerSub={() => setShowSellerSubModal(true)}
                    onNotificationPermissionChange={setNotifPermission}
                  />
                ) : (
                  <div className="max-w-4xl space-y-6 pb-16">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
                      <div>
                        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F3F4F6]">
                          {t('settings.preferencesTitle')}
                        </h1>
                        <p className="text-sm text-[#9CA3AF] mt-2">
                          {t('settings.preferencesSubtitle')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAuthModal(true)}
                        className="self-start px-5 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors"
                      >
                        {t('nav.signIn')}
                      </button>
                    </div>
                    <PreferencesCard />
                  </div>
                )
              ) : view === 'developer' || view === 'seller' ? (
                <DeveloperPortalView
                  user={userProfile}
                  developers={developers}
                  categories={categories}
                  sellerPlans={sellerPlans}
                  sellerSubscription={sellerSubscription}
                  vipMembership={effectiveVipMembership}
                  vipSettings={vipSettings}
                  onDeveloperRegistered={(dev) => {
                    setDevelopers((prev) => [dev, ...prev]);
                    setUserProfile((prev) => (prev ? { ...prev, role: prev.role === 'admin' ? 'admin' : 'developer' } : prev));
                  }}
                  onRequestAuth={() => setShowAuthModal(true)}
                  onRequestSellerSub={(planId) => {
                    setSellerSubInitialPlanId(planId);
                    setShowSellerSubModal(true);
                  }}
                  onSellerSubUpdated={(nextSub) => setSellerSubscription(nextSub)}
                  onOpenVipMarket={() => navigate('vip')}
                />
              ) : view === 'messages' ? (
                <InAppChatModal
                  currentUser={userProfile}
                  isAdmin={isAdmin}
                  developers={developers}
                  onClose={() => navigate('home')}
                  onRequestAuth={() => setShowAuthModal(true)}
                  initialAppId={chatParams?.appId}
                  initialAppTitle={chatParams?.appTitle}
                  initialRecipientUid={chatParams?.recipientUid}
                  initialRecipientName={chatParams?.recipientName}
                />
              ) : view === 'notifications' ? (
                <NotificationsCenterView
                  notifications={notifications}
                  unreadCount={unreadCount}
                  notificationPermission={notifPermission}
                  onEnableNotifications={() => setForceNotifPrompt(true)}
                  onBack={() => navigate('home')}
                  onNotificationClick={handleMarkNotifRead}
                  onMarkAllRead={handleMarkAllNotifsRead}
                />
              ) : view === 'vip' ? (
                <VipMarketView
                  apps={apps}
                  user={userProfile}
                  isSeller={isSeller}
                  rewards={rewards}
                  unlockedIds={unlockedIds}
                  plans={vipPlans}
                  settings={vipSettings}
                  offers={vipOffers}
                  campaigns={vipCampaigns}
                  membership={effectiveVipMembership}
                  payments={vipPayments}
                  events={vipEvents}
                  orders={vipOrders}
                  redemptions={vipRedemptions}
                  supportTickets={vipSupportTickets}
                  onBack={() => navigate('home')}
                  onSelectApp={handleSelectApp}
                  onDownloadApp={handleRequestDownload}
                  onOpenRewards={() => navigate('rewards')}
                  onRequestAuth={() => setShowAuthModal(true)}
                  onMembershipUpdated={(nextMem, payment) => {
                    setVipMembership(nextMem);
                    if (payment) {
                      setVipPayments((prev) => [payment, ...prev]);
                    }
                    if (userProfile) {
                      loadUserVip(userProfile.uid, vipSettings);
                      loadCatalog(userProfile.uid);
                    }
                  }}
                  onPurchaseVipProduct={handlePurchaseVipProduct}
                  onRedeemVipTokenOffer={handleRedeemVipTokenOffer}
                  onSupportTicketCreated={(ticket) => {
                    setVipSupportTickets((prev) => [ticket, ...prev]);
                  }}
                />
              ) : view === 'detail' && !selectedApp ? (
                <div className="max-w-lg mx-auto my-12 rounded-3xl bg-[#141720] border border-white/10 p-7 text-center space-y-4">
                  <h2 className="font-display text-2xl font-bold text-[#F3F4F6]">
                    App Not Found or Unapproved
                  </h2>
                  <p className="text-sm text-[#9CA3AF]">
                    This shared app link may have been removed, suspended, or is waiting for administrator approval.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-sm font-bold transition-colors"
                  >
                    Back to Marketplace
                  </button>
                </div>
              ) : (
                <HomeView
                  apps={apps}
                  developers={developers}
                  categories={categories}
                  homeAds={homeAds}
                  followedDevIds={followedDevIds}
                  onSelectApp={handleSelectApp}
                  onDownloadApp={handleRequestDownload}
                  onNavigate={navigate}
                  onOpenInternalPath={handleOpenInternalPath}
                  onToggleFollow={handleToggleFollow}
                />
              )}
            </div>
          )}
        </main>

        {/* Floating Minimal Smoked Dock Navigation Bar */}
        <nav
          aria-label="Primary navigation"
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[min(calc(100%-3rem),310px)] rounded-[24px] border-0 bg-[#0B0E14]/78 backdrop-blur-2xl shadow-[0_16px_42px_rgba(0,0,0,0.68)] px-2 py-1.5 grid grid-cols-4 gap-0.5 overflow-hidden"
          style={{ WebkitBackdropFilter: 'blur(26px) saturate(150%)' }}
        >
          {/* Subtle top internal glass sheen (borderless) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 top-0 h-6 bg-gradient-to-b from-white/[0.06] to-transparent rounded-full blur-md"
          />

          {navButtons.map(({ id, label, Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className="group relative flex flex-col items-center justify-center gap-1 py-1 rounded-[18px] transition-all duration-200 active:scale-95 focus-visible:outline-emerald-400"
              >
                {/* Soft emerald ambient halo behind the active icon */}
                {active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-9 h-7 rounded-full bg-[#10B981]/24 blur-lg"
                  />
                )}
                <Icon
                  strokeWidth={active ? 2 : 1.65}
                  className={`relative w-[19px] h-[19px] transition-all duration-200 ${
                    active
                      ? 'text-[#10B981] -translate-y-0.5 drop-shadow-[0_0_9px_rgba(16,185,129,0.55)]'
                      : 'text-white/50 group-hover:text-white/85'
                  }`}
                />
                <span
                  className={`relative text-[10px] leading-none tracking-[0.01em] transition-colors duration-200 ${
                    active ? 'font-semibold text-white' : 'font-normal text-white/50'
                  }`}
                >
                  {label}
                </span>
                <span
                  aria-hidden="true"
                  className={`w-1 h-1 rounded-full transition-all duration-200 ${
                    active
                      ? 'bg-[#34D399] opacity-100 scale-100 shadow-[0_0_8px_#34D399]'
                      : 'bg-transparent opacity-0 scale-50'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Animated Mini Floating Blizz Bot */}
        <BlizzBotWidget
          apps={apps}
          currentView={view}
          userName={userProfile?.displayName}
          hidden={Boolean(
            downloadTarget ||
              showAuthModal ||
              showChatModal ||
              showSellerSubModal ||
              productCheckoutTarget ||
              showSidePanel
          )}
        />

        {/* Slide-Out Side Panel */}
        <SidePanel
          open={showSidePanel}
          activeView={view}
          user={userProfile}
          sellerSubscription={sellerSubscription}
          vipMembership={effectiveVipMembership}
          vipSettings={vipSettings}
          tokenBalance={tokenBalance}
          affordableTokenCount={affordableTokenCount}
          claimableCount={claimableCount}
          onClose={() => setShowSidePanel(false)}
          onNavigate={navigate}
          onOpenProfileSection={(section) => {
            setProfileFocusSection(section);
            navigate('profile');
          }}
          onOpenSellerSub={() => setShowSellerSubModal(true)}
          onRequestAuth={() => setShowAuthModal(true)}
          onOpenInfo={(key) => navigate(key)}
        />

        {/* Download Verification Modal */}
        {downloadTarget && (
          <DownloadModal
            app={downloadTarget.app}
            version={downloadTarget.version}
            userUid={userProfile?.uid}
            membershipProof={effectiveVipMembership?.verificationProof}
            unlockProof={unlockProofs[downloadTarget.app.id]}
            accessPolicy={(() => {
              if (isAdmin) {
                return {
                  vipOnly: false,
                  eligibleTiers: ['silver', 'gold', 'platinum'] as Array<'silver' | 'gold' | 'platinum'>,
                };
              }
              const vipRes = resolveAppVipAccess({
                app: downloadTarget.app,
                membership: effectiveVipMembership,
                plans: vipPlans,
                offers: vipOffers,
                settings: vipSettings,
                isUnlocked: unlockedIds.has(downloadTarget.app.id),
              });
              return {
                vipOnly: vipRes.isVipOnly || vipRes.isVipTokenExclusive,
                eligibleTiers: vipRes.eligibleTiers,
                earlyAccessStartAt: vipRes.earlyAccessStartMs
                  ? new Date(vipRes.earlyAccessStartMs).toISOString()
                  : downloadTarget.app.earlyAccessStartAt,
                publicReleaseAt: vipRes.publicReleaseMs
                  ? new Date(vipRes.publicReleaseMs).toISOString()
                  : downloadTarget.app.publicReleaseAt,
              };
            })()}
            onClose={() => setDownloadTarget(null)}
            onDownloaded={handleDownloaded}
          />
        )}

        {/* Auth Modal */}
        {showAuthModal && (
          <AuthModal
            initialError={authModalInitialError}
            initialEmail={authModalInitialEmail}
            onClose={() => {
              setShowAuthModal(false);
              setAuthModalInitialError('');
              setAuthModalInitialEmail('');
            }}
            onSuccess={handleAuthSuccess}
          />
        )}

        {/* Seller Subscription Checkout Modal */}
        {showSellerSubModal && userProfile && (
          <SellerSubscriptionModal
            user={userProfile}
            plans={sellerPlans}
            currentSubscription={sellerSubscription}
            initialPlanId={sellerSubInitialPlanId}
            onClose={() => {
              setShowSellerSubModal(false);
              setSellerSubInitialPlanId(undefined);
            }}
            onSuccess={(nextSub) => {
              setSellerSubscription(nextSub);
              setShowSellerSubModal(false);
              setSellerSubInitialPlanId(undefined);
              navigate('developer');
            }}
          />
        )}

        {/* Product Purchase Bento Checkout Modal */}
        {productCheckoutTarget && userProfile && (
          <ProductCheckoutModal
            user={userProfile}
            app={productCheckoutTarget.app}
            bundledApps={productCheckoutTarget.bundledApps}
            membership={effectiveVipMembership}
            plans={vipPlans}
            offers={vipOffers}
            settings={vipSettings}
            isUnlocked={isAdmin || unlockedIds.has(productCheckoutTarget.app.id)}
            onConfirmPurchase={(paymentMeta) =>
              executePurchaseVipProduct(
                productCheckoutTarget.app,
                productCheckoutTarget.bundledApps,
                paymentMeta
              )
            }
            onComplete={(res) => {
              const resolver = productCheckoutTarget.resolve;
              setProductCheckoutTarget(null);
              resolver(res);
            }}
            onClose={() => {
              const resolver = productCheckoutTarget.resolve;
              setProductCheckoutTarget(null);
              resolver({ ok: false, message: '' });
            }}
          />
        )}

        {/* In-App Encrypted Chat & Broadcast Communications Modal */}
        {showChatModal && (
          <InAppChatModal
            currentUser={userProfile}
            isAdmin={isAdmin}
            developers={developers}
            onClose={() => setShowChatModal(false)}
            onRequestAuth={() => setShowAuthModal(true)}
            initialAppId={chatParams?.appId}
            initialAppTitle={chatParams?.appTitle}
            initialRecipientUid={chatParams?.recipientUid}
            initialRecipientName={chatParams?.recipientName}
          />
        )}

        {/* Public Market PWA install banner */}
        <InstallAppBanner appMode="user" />

        {/* Pop-up styled bar requesting notification permissions */}
        <NotificationPermissionBar
          forceOpen={forceNotifPrompt}
          onForceOpenConsumed={() => setForceNotifPrompt(false)}
          onPermissionChange={setNotifPermission}
        />

        {/* Header Toast Popup Notifications */}
        <NotificationToast
          notifications={notifications}
          currentUserUid={userProfile?.uid}
          onOpenNotifications={() => navigate('notifications')}
        />
      </div>
    </ErrorBoundary>
  );
}
