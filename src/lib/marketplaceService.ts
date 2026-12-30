import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  increment,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  INITIAL_ADMIN_EMAIL,
  OperationType,
  provisionAuthUserWithEmailPassword,
} from './firebase';
import { adminWipeServerStorage, sendNotificationEmail } from './api';
import { INITIAL_CATEGORIES } from '../data/seedCatalog';
import { slugifyId } from './format';
import type {
  AppEntry,
  AppReview,
  AppStatus,
  AppVersion,
  AuditLogItem,
  DeveloperProfile,
  DownloadRecord,
  FollowedDeveloper,
  MarketplaceCategory,
  NotificationItem,
  NotificationKind,
  RecentView,
  RefundRequest,
  ReportItem,
  ReportReason,
  SavedItem,
  UserPrivate,
} from '../types/marketplace';

export const ACCOUNT_DELETED_ERROR = 'ACCOUNT_DELETED';

export function isAccountDeletedError(err: unknown): boolean {
  return err instanceof Error && err.message === ACCOUNT_DELETED_ERROR;
}

export async function isUserAccountDeleted(uid: string): Promise<boolean> {
  if (!uid) return false;
  try {
    const snap = await getDoc(doc(db, 'deletedUsers', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeToUserAccessState(
  uid: string,
  callbacks: {
    onDeleted: () => void;
    onProfileUpdate?: (data: UserPrivate) => void;
  }
): () => void {
  if (!uid) return () => {};
  let active = true;

  const unsubTombstone = onSnapshot(
    doc(db, 'deletedUsers', uid),
    (snap) => {
      if (active && snap.exists()) {
        callbacks.onDeleted();
      }
    },
    () => {
      // Ignore transient offline errors
    }
  );

  const unsubProfile = onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (active && snap.exists() && callbacks.onProfileUpdate) {
        callbacks.onProfileUpdate({ ...(snap.data() as UserPrivate), uid: snap.id });
      }
    },
    () => {
      // Permission denied may occur immediately after deletion; tombstone listener handles kick-out
    }
  );

  return () => {
    active = false;
    unsubTombstone();
    unsubProfile();
  };
}

export function isInitialAdminEmail(email?: string | null, _emailVerified?: boolean): boolean {
  return Boolean(email && email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase());
}

export async function checkExistingUserDocument(uid: string): Promise<UserPrivate | null> {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserPrivate) : null;
  } catch {
    return null;
  }
}

export async function ensureUserDocuments(
  user: User,
  opts?: { phone?: string; displayName?: string; emailVerified?: boolean }
): Promise<UserPrivate> {
  const userPath = `users/${user.uid}`;
  const pubPath = `publicProfiles/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const pubRef = doc(db, 'publicProfiles', user.uid);
  const cleanPhone = (opts?.phone || '').trim().slice(0, 40);

  try {
    const adminByEmail = isInitialAdminEmail(user.email, user.emailVerified);
    if (!adminByEmail) {
      const deletedSnap = await getDoc(doc(db, 'deletedUsers', user.uid)).catch(() => null);
      if (deletedSnap && deletedSnap.exists()) {
        throw new Error(ACCOUNT_DELETED_ERROR);
      }
    }

    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const data = existingSnap.data() as UserPrivate;
      const pubSnap = await getDoc(pubRef).catch(() => null);
      if (pubSnap && !pubSnap.exists()) {
        await setDoc(pubRef, {
          uid: user.uid,
          username: data.username || slugifyId(user.displayName || user.email || 'member').slice(0, 28) || 'member',
          displayName: (data.displayName || user.displayName || 'Member').slice(0, 80),
          photoURL: data.photoURL || user.photoURL || '',
          bio: data.bio || '',
          isDeveloper: false,
          developerId: '',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      const patchFields: Record<string, unknown> = {};
      if (cleanPhone && !data.phone && !data.phoneNumber) {
        patchFields.phone = cleanPhone;
        patchFields.phoneNumber = cleanPhone;
      }
      if ((opts?.emailVerified || user.emailVerified) && !data.emailVerified) {
        patchFields.emailVerified = true;
      }

      if (adminByEmail) {
        await setDoc(doc(db, 'admins', user.uid), {
          uid: user.uid,
          email: user.email || data.email,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        if (data.role !== 'admin') {
          patchFields.role = 'admin';
          patchFields.emailVerified = true;
        }
      }

      if (Object.keys(patchFields).length > 0) {
        patchFields.updatedAt = serverTimestamp();
        await updateDoc(userRef, patchFields).catch(() => {});
        return {
          ...data,
          ...(patchFields.phone ? { phone: String(patchFields.phone), phoneNumber: String(patchFields.phone) } : {}),
          ...(patchFields.emailVerified ? { emailVerified: true } : {}),
          ...(patchFields.role ? { role: 'admin' as const } : {}),
        };
      }
      return data;
    }

    const email = user.email || `${user.uid}@local.user`;
    const baseName = (opts?.displayName || user.displayName || email.split('@')[0] || 'Member').trim() || 'Member';
    const rawSlug = slugifyId(baseName).slice(0, 28);
    const username = rawSlug.length >= 2 ? rawSlug : `${rawSlug || 'member'}_vtx`.slice(0, 28);
    const rawPhoto = (user.photoURL || '').trim();
    const photoURL =
      rawPhoto.length <= 500 && (rawPhoto.startsWith('https://') || rawPhoto.startsWith('http://'))
        ? rawPhoto
        : '';
    const effectiveVerified = Boolean(opts?.emailVerified ?? user.emailVerified);

    const newPrivate: Record<string, unknown> = {
      uid: user.uid,
      email: email.slice(0, 200),
      username,
      displayName: baseName.slice(0, 80),
      photoURL,
      bio: '',
      role: adminByEmail ? 'admin' : 'user',
      emailVerified: effectiveVerified,
      ...(cleanPhone ? { phone: cleanPhone, phoneNumber: cleanPhone } : {}),
      notifReleases: true,
      notifUpdates: true,
      notifAnnouncements: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const newPublic: Record<string, unknown> = {
      uid: user.uid,
      username,
      displayName: baseName.slice(0, 80),
      photoURL,
      bio: '',
      isDeveloper: false,
      developerId: '',
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newPrivate);
    await setDoc(pubRef, newPublic);

    if (adminByEmail) {
      await setDoc(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }

    return {
      ...(newPrivate as unknown as UserPrivate),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    if (isAccountDeletedError(err)) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, userPath || pubPath);
  }
}

export async function ensureCategoriesIfNeeded(adminUser: User): Promise<boolean> {
  if (!isInitialAdminEmail(adminUser.email, adminUser.emailVerified)) {
    return false;
  }
  try {
    const existingCats = await getDocs(query(collection(db, 'categories'), limit(1)));
    if (!existingCats.empty) {
      return false;
    }
    const batch = writeBatch(db);
    for (const cat of INITIAL_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), cat);
    }
    await batch.commit();
    return true;
  } catch (err) {
    console.warn('Category initialization skipped or failed:', err);
    return false;
  }
}

export async function seedMarketplaceIfNeeded(adminUser: User): Promise<boolean> {
  // Official production mode: only initialize category taxonomy, never seed demo apps or fake studios.
  return ensureCategoriesIfNeeded(adminUser);
}

function toAppTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return Number((val as { toMillis: () => number }).toMillis()) || 0;
  }
  if (typeof val === 'string') return Date.parse(val) || 0;
  return 0;
}

export function normalizeAppEntry(raw: AppEntry): AppEntry {
  const priceNum = Number(raw.priceUsd ?? 0);
  const tokenNum = Number(raw.tokenPrice ?? 0);
  const hasPositiveUsd = Number.isFinite(priceNum) && priceNum > 0;
  const hasPositiveTokens = Number.isFinite(tokenNum) && tokenNum > 0;
  if (raw.pricingType === 'token' || (!raw.pricingType && hasPositiveTokens)) {
    if (hasPositiveTokens) {
      return {
        ...raw,
        pricingType: 'token',
        priceUsd: 0,
        tokenPrice: Math.max(1, Math.round(tokenNum)),
      };
    }
    return {
      ...raw,
      pricingType: 'free',
      priceUsd: 0,
      tokenPrice: 0,
    };
  }
  if (hasPositiveUsd) {
    const cleanUsd = Math.max(0.000001, Number(priceNum.toFixed(6)));
    return {
      ...raw,
      pricingType: 'paid',
      priceUsd: cleanUsd,
    };
  }
  return {
    ...raw,
    pricingType: 'free',
    priceUsd: 0,
    tokenPrice: 0,
  };
}

export async function fetchApprovedApps(): Promise<AppEntry[]> {
  try {
    const q = query(
      collection(db, 'apps'),
      where('status', '==', 'approved'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeAppEntry(d.data() as AppEntry))
      .sort((a, b) => toAppTimestampMs(b.updatedAt || b.createdAt) - toAppTimestampMs(a.updatedAt || a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'apps');
  }
}

export function subscribeApprovedApps(
  onUpdate: (apps: AppEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, 'apps'),
    where('status', '==', 'approved'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeAppEntry(d.data() as AppEntry))
        .sort((a, b) => toAppTimestampMs(b.updatedAt || b.createdAt) - toAppTimestampMs(a.updatedAt || a.createdAt));
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Live approved apps subscription error:', err);
    }
  );
}

export async function fetchAllAppsForAdmin(): Promise<AppEntry[]> {
  try {
    const q = query(collection(db, 'apps'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => normalizeAppEntry(d.data() as AppEntry));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'apps');
  }
}

export async function fetchDeveloperApps(ownerUid: string): Promise<AppEntry[]> {
  try {
    const q = query(
      collection(db, 'apps'),
      where('developerOwnerUid', '==', ownerUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => normalizeAppEntry(d.data() as AppEntry));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'apps');
  }
}

export async function fetchCategories(): Promise<MarketplaceCategory[]> {
  try {
    const q = query(collection(db, 'categories'), orderBy('order', 'asc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MarketplaceCategory);
  } catch (err) {
    console.warn('Using bundled categories fallback:', err);
    return INITIAL_CATEGORIES;
  }
}

export async function fetchDevelopers(): Promise<DeveloperProfile[]> {
  try {
    const q = query(collection(db, 'developers'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DeveloperProfile);
  } catch (err) {
    console.warn('Using bundled developers fallback:', err);
    return [];
  }
}

export async function fetchAppVersions(appId: string): Promise<AppVersion[]> {
  try {
    const q = query(
      collection(db, 'apps', appId, 'versions'),
      orderBy('versionCode', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AppVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `apps/${appId}/versions`);
  }
}

export async function fetchAppReviews(appId: string, includeHidden = false): Promise<AppReview[]> {
  try {
    const q = includeHidden
      ? query(collection(db, 'apps', appId, 'reviews'), limit(50))
      : query(
          collection(db, 'apps', appId, 'reviews'),
          where('status', '==', 'active'),
          limit(50)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AppReview);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `apps/${appId}/reviews`);
  }
}

export async function recordDownloadAndIncrement(
  app: AppEntry,
  version: { versionName: string; versionCode: number; fileSizeLabel: string; sha256: string },
  uid?: string
): Promise<void> {
  // Best-effort download counter increment on approved apps
  try {
    await updateDoc(doc(db, 'apps', app.id), {
      downloadCount: increment(1),
    });
  } catch (err) {
    console.warn('Download counter update skipped:', err);
  }

  if (uid) {
    const dlId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'users', uid, 'downloads', dlId), {
        id: dlId,
        appId: app.id,
        appTitle: app.title.slice(0, 80),
        iconUrl: app.iconUrl || '',
        versionName: version.versionName.slice(0, 40),
        versionCode: version.versionCode,
        fileSizeLabel: version.fileSizeLabel.slice(0, 30),
        sha256: version.sha256,
        downloadedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/downloads/${dlId}`);
    }
  }
}

export async function toggleSavedApp(uid: string, app: AppEntry, currentlySaved: boolean): Promise<boolean> {
  const ref = doc(db, 'users', uid, 'saved', app.id);
  try {
    if (currentlySaved) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      appId: app.id,
      type: app.type,
      title: app.title.slice(0, 80),
      iconUrl: app.iconUrl || '',
      category: app.category.slice(0, 50),
      savedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/saved/${app.id}`);
  }
}

export async function recordRecentView(uid: string, app: AppEntry): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'recent', app.id), {
      appId: app.id,
      appTitle: app.title.slice(0, 80),
      category: app.category.slice(0, 50),
      iconUrl: app.iconUrl || '',
      viewedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical telemetry
  }
}

export async function toggleFollowDeveloper(
  uid: string,
  dev: DeveloperProfile,
  currentlyFollowing: boolean
): Promise<boolean> {
  const followRef = doc(db, 'users', uid, 'following', dev.id);
  const devRef = doc(db, 'developers', dev.id);
  try {
    if (currentlyFollowing) {
      await deleteDoc(followRef);
      await updateDoc(devRef, { followerCount: increment(-1) }).catch(() => {});
      return false;
    }
    await setDoc(followRef, {
      developerId: dev.id,
      studioName: dev.studioName.slice(0, 80),
      followedAt: serverTimestamp(),
    });
    await updateDoc(devRef, { followerCount: increment(1) }).catch(() => {});
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/following/${dev.id}`);
  }
}

export async function fetchUserLibrary(uid: string): Promise<{
  saved: SavedItem[];
  downloads: DownloadRecord[];
  recent: RecentView[];
  following: FollowedDeveloper[];
}> {
  try {
    const [savedSnap, dlSnap, recentSnap, folSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'saved'), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'downloads'), orderBy('downloadedAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'recent'), orderBy('viewedAt', 'desc'), limit(20))),
      getDocs(query(collection(db, 'users', uid, 'following'), limit(50))),
    ]);
    return {
      saved: savedSnap.docs.map((d) => d.data() as SavedItem),
      downloads: dlSnap.docs.map((d) => d.data() as DownloadRecord),
      recent: recentSnap.docs.map((d) => d.data() as RecentView),
      following: folSnap.docs.map((d) => d.data() as FollowedDeveloper),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
  }
}

export async function submitReview(params: {
  app: AppEntry;
  user: UserPrivate;
  rating: number;
  title: string;
  body: string;
  verifiedDownload: boolean;
}): Promise<void> {
  const { app, user, rating, title, body, verifiedDownload } = params;
  const revRef = doc(db, 'apps', app.id, 'reviews', user.uid);
  try {
    const existing = await getDoc(revRef);
    const cleanRating = Math.min(5, Math.max(1, Math.round(rating)));
    if (existing.exists()) {
      await updateDoc(revRef, {
        rating: cleanRating,
        title: title.trim().slice(0, 100),
        body: body.trim().slice(0, 1500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(revRef, {
        appId: app.id,
        authorUid: user.uid,
        authorName: (user.displayName || user.username).slice(0, 80),
        rating: cleanRating,
        title: title.trim().slice(0, 100),
        body: body.trim().slice(0, 1500),
        verifiedDownload,
        helpfulCount: 0,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Recalculate rating aggregate from active reviews
    const reviewsSnap = await getDocs(
      query(collection(db, 'apps', app.id, 'reviews'), where('status', '==', 'active'), limit(100))
    );
    const ratings = reviewsSnap.docs.map((d) => Number(d.data().rating) || 0).filter((r) => r >= 1 && r <= 5);
    const count = ratings.length;
    const avg = count > 0 ? Number((ratings.reduce((a, b) => a + b, 0) / count).toFixed(2)) : 0;
    await updateDoc(doc(db, 'apps', app.id), {
      ratingAvg: avg,
      ratingCount: count,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `apps/${app.id}/reviews/${user.uid}`);
  }
}

export async function voteReviewHelpful(appId: string, authorUid: string, voterUid: string): Promise<boolean> {
  const voteRef = doc(db, 'apps', appId, 'reviews', authorUid, 'votes', voterUid);
  const revRef = doc(db, 'apps', appId, 'reviews', authorUid);
  try {
    const existing = await getDoc(voteRef);
    if (existing.exists()) return false;
    await setDoc(voteRef, {
      voterUid,
      createdAt: serverTimestamp(),
    });
    await updateDoc(revRef, { helpfulCount: increment(1) });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `apps/${appId}/reviews/${authorUid}/votes/${voterUid}`);
  }
}

export async function submitReport(params: {
  targetType: 'app' | 'review';
  targetId: string;
  appId?: string;
  appTitle?: string;
  reason: ReportReason;
  details: string;
  reporterUid: string;
}): Promise<void> {
  const reportId = `rpt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'reports', reportId), {
      id: reportId,
      targetType: params.targetType,
      targetId: params.targetId,
      appId: params.appId || '',
      appTitle: (params.appTitle || '').slice(0, 80),
      reason: params.reason,
      details: params.details.trim().slice(0, 1000),
      reporterUid: params.reporterUid,
      status: 'open',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function writeAuditLog(params: {
  actorUid: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: params.actorUid,
      actorLabel: params.actorLabel.slice(0, 120),
      action: params.action.slice(0, 80),
      targetType: params.targetType.slice(0, 40),
      targetId: params.targetId.slice(0, 128),
      details: params.details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function createNotification(params: {
  recipientUid: string;
  type: NotificationKind;
  title: string;
  message: string;
  linkAppId?: string;
  strict?: boolean;
}): Promise<void> {
  const notifId = `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.recipientUid,
      type: params.type,
      title: params.title.slice(0, 100),
      message: params.message.slice(0, 500),
      linkAppId: params.linkAppId || '',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    if (params.strict) {
      handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
    }
    console.warn('Notification create skipped:', err);
  }
}

export async function fetchNotificationsForUser(uid?: string): Promise<NotificationItem[]> {
  try {
    const broadcastQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', 'broadcast'),
      limit(20)
    );
    const snap = await getDocs(broadcastQ);
    const list = snap.docs.map((d) => d.data() as NotificationItem);
    if (uid) {
      const userQ = query(
        collection(db, 'notifications'),
        where('recipientUid', '==', uid),
        limit(30)
      );
      const userSnap = await getDocs(userQ);
      list.push(...userSnap.docs.map((d) => d.data() as NotificationItem));
    }
    return list.sort((a, b) => {
      const ta = a.createdAt && typeof (a.createdAt as { toMillis?: () => number }).toMillis === 'function'
        ? (a.createdAt as { toMillis: () => number }).toMillis()
        : 0;
      const tb = b.createdAt && typeof (b.createdAt as { toMillis?: () => number }).toMillis === 'function'
        ? (b.createdAt as { toMillis: () => number }).toMillis()
        : 0;
      return tb - ta;
    });
  } catch (err) {
    console.warn('Notification fetch failed:', err);
    return [];
  }
}

export function subscribeToNotificationsForUser(
  uid: string | undefined,
  onUpdate: (list: NotificationItem[]) => void
): () => void {
  let broadcastItems: NotificationItem[] = [];
  let userItems: NotificationItem[] = [];
  let broadcastReady = false;
  let userReady = !uid;

  const emitMerged = () => {
    if (!broadcastReady || !userReady) return;
    const mergedMap = new Map<string, NotificationItem>();
    for (const item of [...broadcastItems, ...userItems]) {
      if (item?.id) mergedMap.set(item.id, item);
    }
    const sorted = Array.from(mergedMap.values()).sort((a, b) => {
      const ta =
        a.createdAt && typeof (a.createdAt as { toMillis?: () => number }).toMillis === 'function'
          ? (a.createdAt as { toMillis: () => number }).toMillis()
          : 0;
      const tb =
        b.createdAt && typeof (b.createdAt as { toMillis?: () => number }).toMillis === 'function'
          ? (b.createdAt as { toMillis: () => number }).toMillis()
          : 0;
      return tb - ta;
    });
    onUpdate(sorted);
  };

  const broadcastQ = query(
    collection(db, 'notifications'),
    where('recipientUid', '==', 'broadcast'),
    limit(20)
  );
  const unsubBroadcast = onSnapshot(
    broadcastQ,
    (snap) => {
      broadcastItems = snap.docs.map((d) => d.data() as NotificationItem);
      broadcastReady = true;
      emitMerged();
    },
    (err) => {
      console.warn('Broadcast notifications listener error:', err);
      broadcastReady = true;
      emitMerged();
    }
  );

  let unsubUser = () => {};
  if (uid) {
    const userQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(30)
    );
    unsubUser = onSnapshot(
      userQ,
      (snap) => {
        userItems = snap.docs.map((d) => d.data() as NotificationItem);
        userReady = true;
        emitMerged();
      },
      (err) => {
        console.warn('User notifications listener error:', err);
        userReady = true;
        emitMerged();
      }
    );
  }

  return () => {
    unsubBroadcast();
    unsubUser();
  };
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch {
    // Broadcast notifications are read-only for regular users
  }
}

export async function markAllNotificationsRead(
  uid: string,
  items: NotificationItem[]
): Promise<void> {
  const unreadPersonal = items.filter((n) => n.recipientUid === uid && !n.read);
  if (unreadPersonal.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of unreadPersonal.slice(0, 40)) {
      batch.update(doc(db, 'notifications', item.id), { read: true });
    }
    await batch.commit();
  } catch {
    // Best-effort batch update
  }
}

export async function deleteNotificationRecord(notifId: string): Promise<void> {
  await deleteDoc(doc(db, 'notifications', notifId));
}

export async function adminFetchAllNotifications(): Promise<NotificationItem[]> {
  try {
    const q = query(collection(db, 'notifications'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as NotificationItem)
      .sort((a, b) => {
        const ta = a.createdAt && typeof (a.createdAt as { toMillis?: () => number }).toMillis === 'function'
          ? (a.createdAt as { toMillis: () => number }).toMillis()
          : 0;
        const tb = b.createdAt && typeof (b.createdAt as { toMillis?: () => number }).toMillis === 'function'
          ? (b.createdAt as { toMillis: () => number }).toMillis()
          : 0;
        return tb - ta;
      });
  } catch (err) {
    console.warn('Failed to fetch admin notifications:', err);
    return [];
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    username: string;
    bio: string;
    photoURL: string;
    notifReleases: boolean;
    notifUpdates: boolean;
    notifAnnouncements: boolean;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 80),
      username: slugifyId(updates.username).slice(0, 40) || 'member',
      bio: updates.bio.trim().slice(0, 300),
      photoURL: updates.photoURL.trim().slice(0, 500),
      notifReleases: updates.notifReleases,
      notifUpdates: updates.notifUpdates,
      notifAnnouncements: updates.notifAnnouncements,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'publicProfiles', uid), {
      displayName: updates.displayName.trim().slice(0, 80),
      username: slugifyId(updates.username).slice(0, 40) || 'member',
      bio: updates.bio.trim().slice(0, 300),
      photoURL: updates.photoURL.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function registerDeveloperStudio(params: {
  user: UserPrivate;
  studioName: string;
  bio: string;
  website: string;
  logoUrl?: string;
}): Promise<DeveloperProfile> {
  const devId = `dev-${slugifyId(params.studioName)}-${params.user.uid.slice(0, 6)}`;
  const payload = {
    id: devId,
    ownerUid: params.user.uid,
    studioName: params.studioName.trim().slice(0, 80),
    bio: params.bio.trim().slice(0, 500),
    website: params.website.trim().slice(0, 300),
    logoUrl: params.logoUrl || '',
    verified: false,
    status: 'active' as const,
    followerCount: 0,
    appCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'developers', devId), payload);
    if (params.user.role === 'user') {
      await updateDoc(doc(db, 'users', params.user.uid), {
        role: 'developer',
        updatedAt: serverTimestamp(),
      });
    }
    await updateDoc(doc(db, 'publicProfiles', params.user.uid), {
      isDeveloper: true,
      developerId: devId,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: params.user.uid,
      actorLabel: params.user.email,
      action: 'developer_registered',
      targetType: 'developer',
      targetId: devId,
      details: `Registered studio "${payload.studioName}"`,
    });
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `developers/${devId}`);
  }
}

export async function submitDeveloperApp(params: {
  developer: DeveloperProfile;
  ownerUid: string;
  actorLabel: string;
  appId?: string;
  title: string;
  packageName: string;
  category: string;
  type: 'app' | 'game';
  shortDescription: string;
  description: string;
  whatsNew: string;
  features: string[];
  permissions: string[];
  tags: string[];
  iconUrl: string;
  bannerUrl: string;
  screenshots: string[];
  currentVersion: string;
  currentVersionCode: number;
  fileSizeBytes: number;
  fileSizeLabel: string;
  minAndroid: string;
  sha256: string;
  apkStorageId: string;
  pricingType?: 'free' | 'paid' | 'token';
  priceUsd?: number;
  localPrice?: number;
  localCurrency?: string;
  tokenPrice?: number;
}): Promise<string> {
  const cleanStorageId = (params.apkStorageId || '').trim();
  if (!cleanStorageId || cleanStorageId === 'pkg-default') {
    throw new Error('Tafadhali upload faili halali ya APK kabla ya kusubmit.');
  }
  const id = params.appId || `${slugifyId(params.title)}-${Date.now().toString(36).slice(-4)}`;
  const isNew = !params.appId;

  const rawDevPrice = Number(params.priceUsd || 0);
  const hasDevPositivePrice = Number.isFinite(rawDevPrice) && rawDevPrice > 0;
  const rawDevTokens = Number(params.tokenPrice || 0);
  const hasDevPositiveTokens = Number.isFinite(rawDevTokens) && rawDevTokens > 0;
  const effectiveDevPricingType: AppEntry['pricingType'] =
    params.pricingType === 'token' && hasDevPositiveTokens
      ? 'token'
      : hasDevPositivePrice
        ? 'paid'
        : 'free';
  const cleanDevPrice =
    effectiveDevPricingType === 'paid'
      ? Math.max(0.000001, Math.min(999, Number(rawDevPrice.toFixed(6))))
      : 0;
  const rawDevLocal = Number(params.localPrice || 0);
  const cleanDevLocal =
    effectiveDevPricingType === 'paid' && Number.isFinite(rawDevLocal) && rawDevLocal > 0
      ? Math.min(100_000_000, rawDevLocal)
      : 0;
  const cleanDevLocalCurrency =
    cleanDevLocal > 0 && params.localCurrency ? params.localCurrency.trim().toUpperCase().slice(0, 10) : '';
  const cleanDevTokens =
    effectiveDevPricingType === 'token'
      ? Math.max(1, Math.min(100000, Math.round(rawDevTokens)))
      : 0;

  try {
    let nextVersionCode = Math.max(1, Math.round(params.currentVersionCode || 1));
    if (isNew) {
      await setDoc(doc(db, 'apps', id), {
        id,
        title: params.title.trim().slice(0, 80),
        packageName: params.packageName.trim().slice(0, 120),
        developerId: params.developer.id,
        developerName: params.developer.studioName.slice(0, 80),
        developerOwnerUid: params.ownerUid,
        category: params.category.slice(0, 50),
        type: params.type,
        status: 'pending',
        featured: false,
        editorsChoice: false,
        trending: false,
        shortDescription: params.shortDescription.trim().slice(0, 180),
        description: params.description.trim().slice(0, 4000),
        whatsNew: params.whatsNew.trim().slice(0, 1500),
        features: params.features.slice(0, 20),
        permissions: params.permissions.slice(0, 30),
        tags: params.tags.slice(0, 15),
        iconUrl: params.iconUrl,
        bannerUrl: params.bannerUrl,
        screenshots: params.screenshots.slice(0, 10),
        currentVersion: params.currentVersion.trim().slice(0, 40),
        currentVersionCode: nextVersionCode,
        fileSizeBytes: params.fileSizeBytes,
        fileSizeLabel: params.fileSizeLabel,
        minAndroid: params.minAndroid,
        sha256: params.sha256,
        apkStorageId: params.apkStorageId,
        downloadCount: 0,
        ratingAvg: 0,
        ratingCount: 0,
        licenseConfirmed: true,
        pricingType: effectiveDevPricingType,
        priceUsd: cleanDevPrice,
        localPrice: cleanDevLocal,
        localCurrency: cleanDevLocalCurrency,
        tokenPrice: cleanDevTokens,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingSnap = await getDoc(doc(db, 'apps', id)).catch(() => null);
      const prevData = existingSnap?.exists() ? (existingSnap.data() as AppEntry) : null;
      const prevCode = Number(prevData?.currentVersionCode || 1);
      const prevVer = String(prevData?.currentVersion || '').trim();
      const prevPkg = String(prevData?.apkStorageId || '').trim();
      const cleanNextVer = params.currentVersion.trim().slice(0, 40);
      const changedBuild =
        cleanNextVer !== prevVer ||
        params.apkStorageId.trim() !== prevPkg ||
        params.whatsNew.trim().length > 0;
      if (changedBuild && nextVersionCode <= prevCode) {
        nextVersionCode = prevCode + 1;
      } else if (nextVersionCode < prevCode) {
        nextVersionCode = prevCode;
      }

      await updateDoc(doc(db, 'apps', id), {
        title: params.title.trim().slice(0, 80),
        category: params.category.slice(0, 50),
        shortDescription: params.shortDescription.trim().slice(0, 180),
        description: params.description.trim().slice(0, 4000),
        whatsNew: params.whatsNew.trim().slice(0, 1500),
        features: params.features.slice(0, 20),
        permissions: params.permissions.slice(0, 30),
        tags: params.tags.slice(0, 15),
        iconUrl: params.iconUrl,
        bannerUrl: params.bannerUrl,
        screenshots: params.screenshots.slice(0, 10),
        currentVersion: cleanNextVer,
        currentVersionCode: nextVersionCode,
        fileSizeBytes: params.fileSizeBytes,
        fileSizeLabel: params.fileSizeLabel,
        minAndroid: params.minAndroid,
        sha256: params.sha256,
        apkStorageId: params.apkStorageId,
        pricingType: effectiveDevPricingType,
        priceUsd: cleanDevPrice,
        localPrice: cleanDevLocal,
        localCurrency: cleanDevLocalCurrency,
        tokenPrice: cleanDevTokens,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    }

    const versionId = `v-${nextVersionCode}-${Date.now().toString(36).slice(-3)}`;
    await setDoc(doc(db, 'apps', id, 'versions', versionId), {
      id: versionId,
      appId: id,
      versionName: params.currentVersion.trim().slice(0, 40),
      versionCode: nextVersionCode,
      changelog: params.whatsNew.trim().slice(0, 1500),
      fileSizeBytes: params.fileSizeBytes,
      fileSizeLabel: params.fileSizeLabel,
      minAndroid: params.minAndroid,
      sha256: params.sha256,
      apkStorageId: params.apkStorageId,
      uploadedBy: params.ownerUid,
      createdAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: params.ownerUid,
      actorLabel: params.actorLabel,
      action: isNew ? 'app_submitted' : 'app_updated',
      targetType: 'app',
      targetId: id,
      details: `${isNew ? 'Submitted' : 'Updated'} ${params.title} v${params.currentVersion} (build ${nextVersionCode}) for review`,
    });

    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `apps/${id}`);
  }
}

// Admin operations
export async function adminSetAppStatus(params: {
  admin: UserPrivate;
  app: AppEntry;
  status: AppStatus;
  rejectionReason?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'apps', params.app.id), {
      status: params.status,
      rejectionReason: (params.rejectionReason || '').slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    if (params.status === 'approved' || params.status === 'rejected') {
      const title = `${params.app.title} ${params.status === 'approved' ? 'Approved' : 'Rejected'}`;
      const message =
        params.status === 'approved'
          ? `Version ${params.app.currentVersion} is now published on Vortex Premium Market.`
          : params.rejectionReason || 'Your submission requires revision before publication.';
      await createNotification({
        recipientUid: params.app.developerOwnerUid,
        type: params.status === 'approved' ? 'approval' : 'rejection',
        title,
        message,
        linkAppId: params.app.id,
      });

      if (params.status === 'approved') {
        const isUpdate =
          Number(params.app.currentVersionCode || 1) > 1 ||
          Boolean(params.app.whatsNew && params.app.whatsNew.trim().length > 0);
        const changelogSummary = params.app.whatsNew?.trim();
        await createNotification({
          recipientUid: 'broadcast',
          type: isUpdate ? 'update' : 'release',
          title: isUpdate
            ? `Update Available: ${params.app.title}`
            : `New App Release: ${params.app.title}`,
          message:
            isUpdate && changelogSummary
              ? `v${params.app.currentVersion} — ${changelogSummary.slice(0, 420)}`
              : `Version ${params.app.currentVersion} is now available on Vortex Premium Market.`,
          linkAppId: params.app.id,
        });
      }

      // Fire-and-forget transactional email notification to seller
      getDoc(doc(db, 'users', params.app.developerOwnerUid))
        .then((uSnap) => {
          const sellerData = uSnap.exists() ? (uSnap.data() as UserPrivate) : null;
          if (!sellerData?.email) return;
          return sendNotificationEmail({
            recipientEmail: sellerData.email,
            subject: `${title} — Vortex Market`,
            title,
            message,
            ctaLabel: params.status === 'approved' ? 'View Live Listing' : 'Open Developer Portal',
          });
        })
        .catch(() => {});
    }
    await writeAuditLog({
      actorUid: params.admin.uid,
      actorLabel: params.admin.email,
      action: `app_${params.status}`,
      targetType: 'app',
      targetId: params.app.id,
      details: `${params.app.title} set to ${params.status}${params.rejectionReason ? `: ${params.rejectionReason}` : ''}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `apps/${params.app.id}`);
  }
}

export async function adminToggleAppFlag(
  admin: UserPrivate,
  app: AppEntry,
  flag: 'featured' | 'editorsChoice' | 'trending',
  value: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'apps', app.id), {
      [flag]: value,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: `app_flag_${flag}`,
      targetType: 'app',
      targetId: app.id,
      details: `Set ${flag}=${value} on ${app.title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `apps/${app.id}`);
  }
}

export async function adminDeleteApp(admin: UserPrivate, app: AppEntry): Promise<void> {
  try {
    await deleteDoc(doc(db, 'apps', app.id));
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'app_deleted',
      targetType: 'app',
      targetId: app.id,
      details: `Deleted listing ${app.title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `apps/${app.id}`);
  }
}

export async function adminFetchUsers(): Promise<UserPrivate[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    const list = snap.docs.map((d) => ({ ...(d.data() as UserPrivate), uid: d.id }));
    const toMs = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'number') return val;
      if (val instanceof Date) return val.getTime();
      if (typeof val === 'object' && val !== null && 'toMillis' in val) {
        return Number((val as { toMillis: () => number }).toMillis()) || 0;
      }
      if (typeof val === 'string') return Date.parse(val) || 0;
      return 0;
    };
    return list.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminCreateUser(
  admin: UserPrivate,
  input: {
    username: string;
    email: string;
    phone?: string;
    password?: string;
    role?: string;
  }
): Promise<UserPrivate> {
  const displayName = input.username.trim().slice(0, 80);
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 200);
  const cleanPhone = (input.phone || '').trim().slice(0, 40);
  const cleanPassword = (input.password || '').trim();
  const role: UserPrivate['role'] =
    input.role === 'developer' || input.role === 'admin' ? input.role : 'user';

  if (displayName.length < 2) {
    throw new Error('Username must be at least 2 characters.');
  }
  if (cleanEmail.length < 3 || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanPassword.length < 6) {
    throw new Error('Password must be at least 6 characters so the user can sign in.');
  }

  // Ensure username satisfies rules (2..40 chars)
  const rawSlug = displayName.toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const username = (rawSlug.length >= 2 ? rawSlug : `user_${Date.now().toString().slice(-4)}`).slice(0, 40);

  // Create real Firebase Auth email/password credentials without disrupting admin session
  const authCred = await provisionAuthUserWithEmailPassword(cleanEmail, cleanPassword, displayName);
  const uid = authCred.uid;

  const payload = {
    uid,
    email: cleanEmail,
    username,
    displayName,
    role,
    phone: cleanPhone,
    phoneNumber: cleanPhone,
    status: 'active' as const,
    suspended: false,
    emailVerified: authCred.emailVerified,
    phoneVerified: false,
    vipBlocked: false,
    notifReleases: true,
    notifUpdates: true,
    notifAnnouncements: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid), payload);
    await setDoc(doc(db, 'publicProfiles', uid), {
      uid,
      username,
      displayName,
      photoURL: '',
      bio: '',
      isDeveloper: role === 'developer',
      developerId: '',
      updatedAt: serverTimestamp(),
    });
    if (role === 'admin') {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: cleanEmail,
        createdAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'admin_create_user',
      targetType: 'user',
      targetId: uid,
      details: `Created ${role} account ${displayName} (${cleanEmail}) with email/password login.`,
    }).catch(() => {});

    return {
      ...payload,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    } as unknown as UserPrivate;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
  }
}

export async function touchUserPresence(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastActiveAt: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical presence update; ignore transient offline or permission errors
  }
}

export async function adminToggleUserStatus(uid: string, newStatus: 'active' | 'suspended'): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      status: newStatus,
      suspended: newStatus === 'suspended',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminDeleteUser(
  uid: string,
  admin?: UserPrivate,
  reason?: string
): Promise<void> {
  const cleanUid = (uid || '').trim();
  if (!cleanUid) {
    throw new Error('Invalid user ID.');
  }
  if (admin && cleanUid === admin.uid) {
    throw new Error('Cannot delete your own administrator account.');
  }

  // Read target profile first to protect bootstrap admin & capture audit label
  let targetLabel = cleanUid;
  try {
    const targetSnap = await getDoc(doc(db, 'users', cleanUid));
    if (targetSnap.exists()) {
      const targetData = targetSnap.data() as Partial<UserPrivate>;
      if (isInitialAdminEmail(targetData.email, targetData.emailVerified)) {
        throw new Error('Cannot delete the primary administrator account.');
      }
      targetLabel = targetData.email || targetData.displayName || cleanUid;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('primary administrator')) {
      throw err;
    }
  }

  // 1) Delete user subcollections in chunks
  const subcollections = ['saved', 'downloads', 'recent', 'following', 'unlockedApps', 'rewards'];
  for (const sub of subcollections) {
    try {
      const subSnap = await getDocs(collection(db, 'users', cleanUid, sub));
      if (subSnap.empty) continue;
      for (let i = 0; i < subSnap.docs.length; i += 400) {
        const chunkBatch = writeBatch(db);
        subSnap.docs.slice(i, i + 400).forEach((d) => chunkBatch.delete(d.ref));
        await chunkBatch.commit();
      }
    } catch (subErr) {
      console.warn(`Could not clear subcollection users/${cleanUid}/${sub}:`, subErr);
    }
  }

  // 2) Remove owned developer studio documents
  try {
    const devSnap = await getDocs(
      query(collection(db, 'developers'), where('ownerUid', '==', cleanUid))
    );
    if (!devSnap.empty) {
      for (let i = 0; i < devSnap.docs.length; i += 400) {
        const devBatch = writeBatch(db);
        devSnap.docs.slice(i, i + 400).forEach((d) => devBatch.delete(d.ref));
        await devBatch.commit();
      }
    }
  } catch (devErr) {
    console.warn(`Could not remove developer profile(s) for ${cleanUid}:`, devErr);
  }

  // 3) Suspend owned apps so they are removed from the public catalog while keeping order history intact
  try {
    const appsSnap = await getDocs(
      query(collection(db, 'apps'), where('developerOwnerUid', '==', cleanUid))
    );
    for (const appDoc of appsSnap.docs) {
      try {
        await updateDoc(appDoc.ref, {
          status: 'suspended',
          rejectionReason: 'Publisher account removed by administrator.',
          updatedAt: serverTimestamp(),
        });
      } catch (appUpdateErr) {
        console.warn(`Could not suspend app ${appDoc.id} for deleted user ${cleanUid}:`, appUpdateErr);
      }
    }
  } catch (appsErr) {
    console.warn(`Could not query apps for deleted user ${cleanUid}:`, appsErr);
  }

  // 4) Atomically remove top-level account records and write permanent non-PII tombstone block
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', cleanUid));
    batch.delete(doc(db, 'publicProfiles', cleanUid));
    batch.delete(doc(db, 'admins', cleanUid));
    batch.delete(doc(db, 'sellerSubscriptions', cleanUid));
    batch.delete(doc(db, 'vipMemberships', cleanUid));
    batch.delete(doc(db, 'users', cleanUid, 'rewards', 'summary'));
    batch.set(doc(db, 'deletedUsers', cleanUid), {
      uid: cleanUid,
      deletedBy: (admin?.uid || 'admin').slice(0, 128),
      reason: (reason || 'Removed by administrator').slice(0, 300),
      deletedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${cleanUid}`);
  }

  // 5) Verify deletion and tombstone actually persisted in Firestore
  const verifyUserSnap = await getDoc(doc(db, 'users', cleanUid));
  if (verifyUserSnap.exists()) {
    throw new Error('User record still exists in the database. Check admin permissions and try again.');
  }
  const verifyTombSnap = await getDoc(doc(db, 'deletedUsers', cleanUid));
  if (!verifyTombSnap.exists()) {
    throw new Error('User data was removed, but the access block record could not be verified.');
  }

  // 6) Record immutable audit log
  await writeAuditLog({
    actorUid: admin?.uid || 'admin',
    actorLabel: admin?.email || 'Administrator',
    action: 'admin_delete_user',
    targetType: 'user',
    targetId: cleanUid,
    details: `Deleted account records for ${targetLabel}, suspended published apps, and wrote permanent access block.`,
  }).catch(() => {});
}

export interface AdminUserProfileUpdates {
  role?: 'user' | 'developer' | 'admin';
  displayName?: string;
  username?: string;
  phone?: string;
  country?: string;
  bio?: string;
  status?: 'active' | 'suspended';
  emailVerified?: boolean;
  phoneVerified?: boolean;
  vipBlocked?: boolean;
  autoPayoutEnabled?: boolean;
}

export async function adminUpdateUserProfile(
  admin: UserPrivate,
  targetUser: UserPrivate,
  updates: AdminUserProfileUpdates
): Promise<UserPrivate> {
  const uid = targetUser.uid;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.role !== undefined) payload.role = updates.role;
  if (updates.displayName !== undefined) {
    payload.displayName = updates.displayName.trim().slice(0, 80) || targetUser.displayName;
  }
  if (updates.username !== undefined) {
    const cleanUsername = updates.username.trim().replace(/^@+/, '').slice(0, 40);
    if (cleanUsername.length >= 2) payload.username = cleanUsername;
  }
  if (updates.phone !== undefined) {
    const cleanPhone = updates.phone.trim().slice(0, 40);
    payload.phone = cleanPhone;
    payload.phoneNumber = cleanPhone;
  }
  if (updates.country !== undefined) {
    payload.country = updates.country.trim().slice(0, 64);
  }
  if (updates.bio !== undefined) {
    payload.bio = updates.bio.trim().slice(0, 300);
  }
  if (updates.status !== undefined) {
    payload.status = updates.status;
    payload.suspended = updates.status === 'suspended';
  }
  if (updates.emailVerified !== undefined) payload.emailVerified = updates.emailVerified;
  if (updates.phoneVerified !== undefined) payload.phoneVerified = updates.phoneVerified;
  if (updates.vipBlocked !== undefined) payload.vipBlocked = updates.vipBlocked;
  if (updates.autoPayoutEnabled !== undefined) payload.autoPayoutEnabled = updates.autoPayoutEnabled;

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  // Sync non-PII public profile safely if it exists
  try {
    const pubRef = doc(db, 'publicProfiles', uid);
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      const pubPayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (payload.displayName !== undefined) pubPayload.displayName = payload.displayName;
      if (payload.username !== undefined) pubPayload.username = payload.username;
      if (payload.bio !== undefined) pubPayload.bio = payload.bio;
      if (updates.role !== undefined) pubPayload.isDeveloper = updates.role === 'developer';
      await updateDoc(pubRef, pubPayload);
    }
  } catch {
    // Non-critical public profile sync
  }

  // Sync admins/{uid} marker when role changes to/from admin
  if (updates.role !== undefined && updates.role !== targetUser.role) {
    try {
      if (updates.role === 'admin') {
        await setDoc(doc(db, 'admins', uid), {
          uid,
          email: targetUser.email,
          grantedBy: admin.uid,
          grantedAt: serverTimestamp(),
        });
      } else if (targetUser.role === 'admin' && uid !== admin.uid) {
        await deleteDoc(doc(db, 'admins', uid));
      }
    } catch {
      // Non-critical marker sync (root admin email always retains access)
    }
  }

  const changedFields = Object.keys(updates).filter(
    (k) => (updates as Record<string, unknown>)[k] !== undefined
  );
  await writeAuditLog({
    actorUid: admin.uid,
    actorLabel: admin.displayName || admin.email || 'Admin',
    action: 'user_profile_updated',
    targetType: 'user',
    targetId: uid,
    details: `Updated fields: ${changedFields.join(', ') || 'profile'}${
      updates.role && updates.role !== targetUser.role
        ? ` (role: ${targetUser.role} → ${updates.role})`
        : ''
    }`,
  });

  return {
    ...targetUser,
    role: updates.role ?? targetUser.role,
    displayName: (payload.displayName as string | undefined) ?? targetUser.displayName,
    username: (payload.username as string | undefined) ?? targetUser.username,
    phone: (payload.phone as string | undefined) ?? targetUser.phone,
    phoneNumber: (payload.phoneNumber as string | undefined) ?? targetUser.phoneNumber,
    country: (payload.country as string | undefined) ?? targetUser.country,
    bio: (payload.bio as string | undefined) ?? targetUser.bio,
    status: updates.status ?? targetUser.status,
    suspended: updates.status !== undefined ? updates.status === 'suspended' : targetUser.suspended,
    emailVerified: updates.emailVerified ?? targetUser.emailVerified,
    phoneVerified: updates.phoneVerified ?? targetUser.phoneVerified,
    vipBlocked: updates.vipBlocked ?? targetUser.vipBlocked,
    autoPayoutEnabled: updates.autoPayoutEnabled ?? targetUser.autoPayoutEnabled,
  };
}

export async function adminSetUserVipExpiry(
  admin: UserPrivate,
  targetUser: UserPrivate,
  vipExpiresAtMs: number,
  actionLabel: string
): Promise<UserPrivate> {
  const uid = targetUser.uid;
  try {
    await updateDoc(doc(db, 'users', uid), {
      vipExpiresAt: vipExpiresAtMs,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  const isRevoked = vipExpiresAtMs <= Date.now();
  await adminSendUserNotification({
    admin,
    recipientUid: uid,
    type: isRevoked ? 'vip_suspension' : 'vip_welcome',
    title: isRevoked ? 'VIP Access Updated' : 'VIP Access Granted',
    message: isRevoked
      ? 'Your VIP membership status has been updated by an administrator.'
      : `Congratulations! Your account has been granted VIP access (${actionLabel}) until ${new Date(
          vipExpiresAtMs
        ).toLocaleDateString()}.`,
  }).catch(() => {});

  await writeAuditLog({
    actorUid: admin.uid,
    actorLabel: admin.displayName || admin.email || 'Admin',
    action: isRevoked ? 'vip_revoked' : 'vip_granted',
    targetType: 'user',
    targetId: uid,
    details: isRevoked
      ? `Revoked VIP access for ${targetUser.displayName}`
      : `Granted VIP (${actionLabel}) until ${new Date(vipExpiresAtMs).toISOString().slice(0, 10)}`,
  });

  return { ...targetUser, vipExpiresAt: vipExpiresAtMs };
}

export async function adminSendUserNotification(params: {
  admin: UserPrivate;
  recipientUid: string;
  type: NotificationKind;
  title: string;
  message: string;
  linkAppId?: string;
}): Promise<NotificationItem> {
  const cleanTitle = params.title.trim().slice(0, 100);
  const cleanMessage = params.message.trim().slice(0, 500);
  const safeTitle = cleanTitle.length >= 2 ? cleanTitle : 'Message from Admin';
  const safeMessage = cleanMessage.length >= 2 ? cleanMessage : 'Please check your account details.';
  const notifId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const docData: Record<string, unknown> = {
    id: notifId,
    recipientUid: params.recipientUid,
    type: params.type,
    title: safeTitle,
    message: safeMessage,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (params.linkAppId) docData.linkAppId = params.linkAppId.slice(0, 128);

  try {
    await setDoc(doc(db, 'notifications', notifId), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
  }

  await writeAuditLog({
    actorUid: params.admin.uid,
    actorLabel: params.admin.displayName || params.admin.email || 'Admin',
    action: `notification_${params.type}`,
    targetType: 'user',
    targetId: params.recipientUid,
    details: `${safeTitle}: ${safeMessage.slice(0, 120)}`,
  }).catch(() => {});

  return {
    id: notifId,
    recipientUid: params.recipientUid,
    type: params.type,
    title: safeTitle,
    message: safeMessage,
    linkAppId: params.linkAppId,
    read: false,
    createdAt: new Date(),
  };
}

export async function adminFetchUserNotifications(uid: string): Promise<NotificationItem[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as NotificationItem);
    const toMs = (val: unknown) => {
      if (!val) return 0;
      if (val instanceof Date) return val.getTime();
      if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      if (typeof val === 'number') return val;
      return 0;
    };
    return items.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `notifications?recipientUid=${uid}`);
    return [];
  }
}

export async function adminDeleteNotification(notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notifications/${notifId}`);
  }
}

export async function adminFetchUserAuditLogs(uid: string): Promise<AuditLogItem[]> {
  try {
    const q = query(
      collection(db, 'auditLogs'),
      where('targetId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as AuditLogItem);
    const toMs = (val: unknown) => {
      if (!val) return 0;
      if (val instanceof Date) return val.getTime();
      if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      if (typeof val === 'number') return val;
      return 0;
    };
    return items.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  } catch {
    return [];
  }
}

function normalizeAdminAppStatus(status?: string): AppStatus {
  if (status === 'active' || status === 'approved') return 'approved';
  if (status === 'pending_review' || status === 'pending') return 'pending';
  if (status === 'rejected') return 'rejected';
  if (status === 'deactivated' || status === 'out_of_market' || status === 'suspended') {
    return 'suspended';
  }
  return 'approved';
}

function buildValidPackageName(title: string): string {
  const rawParts = slugifyId(title)
    .split('-')
    .map((seg) => seg.replace(/[^a-zA-Z0-9_]/g, ''))
    .filter(Boolean)
    .map((seg) => (/^[a-zA-Z]/.test(seg) ? seg : `a${seg}`));
  const suffix = rawParts.length > 0 ? rawParts.join('.') : 'app';
  return `com.vortex.${suffix}`.slice(0, 120);
}

function normalizeAdminDescriptions(rawDescription: string, title: string) {
  const cleanTitle = title.trim() || 'Vortex Application';
  const trimmed = (rawDescription || '').trim();
  const baseDesc =
    trimmed.length >= 20
      ? trimmed
      : trimmed.length > 0
        ? `${trimmed} — Verified Android package available on Vortex Market.`
        : `${cleanTitle} is a verified Android application published on Vortex Premium Market.`;
  const description = baseDesc.slice(0, 4000);
  const shortBase =
    trimmed.length >= 10 ? trimmed : `${cleanTitle} — Verified Vortex Market release.`;
  const shortDescription = shortBase.slice(0, 180);
  return { shortDescription, description };
}

function sanitizeAppAssetUrl(raw?: string): string {
  const trimmed = String(raw || '').trim().slice(0, 500);
  if (!trimmed) return '';
  if (/^(https?:\/\/|\/api\/assets\/|\/src\/assets\/)/i.test(trimmed)) return trimmed;
  return '';
}

function normalizeValidSha256(raw?: string): string {
  const clean = String(raw || '').trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(clean)
    ? clean
    : 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
}

export async function adminUpdateAppListing(
  admin: UserPrivate,
  appId: string,
  updates: Partial<AppEntry>
): Promise<void> {
  try {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Admin session expired. Please sign in again before saving changes.');
    }

    const existingSnap = await getDoc(doc(db, 'apps', appId)).catch(() => null);
    const prevApp = existingSnap?.exists() ? (existingSnap.data() as AppEntry) : null;

    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) {
      const cleanTitle = updates.title.trim().slice(0, 80);
      if (cleanTitle.length >= 2) {
        payload.title = cleanTitle;
      }
    }
    if (updates.description !== undefined) {
      const { shortDescription, description } = normalizeAdminDescriptions(
        updates.description,
        updates.title || prevApp?.title || appId
      );
      payload.description = description;
      payload.shortDescription = shortDescription;
    }
    if (updates.priceUsd !== undefined || updates.pricingType !== undefined || updates.tokenPrice !== undefined || updates.localPrice !== undefined) {
      const rawPrice = Number(updates.priceUsd ?? 0);
      const cleanPrice =
        Number.isFinite(rawPrice) && rawPrice > 0
          ? Math.max(0.000001, Math.min(999, Number(rawPrice.toFixed(6))))
          : 0;
      const rawTokens = Number(updates.tokenPrice ?? prevApp?.tokenPrice ?? 0);
      const cleanTokens = Number.isFinite(rawTokens) && rawTokens > 0 ? Math.min(100000, Math.round(rawTokens)) : 0;
      const requestedType = updates.pricingType;
      if (requestedType === 'token' && cleanTokens > 0) {
        payload.pricingType = 'token';
        payload.priceUsd = 0;
        payload.localPrice = 0;
        payload.localCurrency = '';
        payload.tokenPrice = cleanTokens;
      } else if (cleanPrice > 0) {
        payload.pricingType = 'paid';
        payload.priceUsd = cleanPrice;
        if (updates.localPrice !== undefined) {
          const cleanLocal = Math.max(0, Math.min(100_000_000, Number(updates.localPrice) || 0));
          payload.localPrice = cleanLocal;
          payload.localCurrency =
            cleanLocal > 0 && updates.localCurrency ? updates.localCurrency.trim().toUpperCase().slice(0, 10) : '';
        }
      } else {
        payload.pricingType = 'free';
        payload.priceUsd = 0;
        payload.localPrice = 0;
        payload.localCurrency = '';
        payload.tokenPrice = 0;
      }
    }
    if (updates.iconUrl !== undefined) {
      payload.iconUrl = sanitizeAppAssetUrl(updates.iconUrl);
    }
    if (updates.bannerUrl !== undefined) {
      payload.bannerUrl = sanitizeAppAssetUrl(updates.bannerUrl);
    }
    if (updates.screenshots !== undefined && Array.isArray(updates.screenshots)) {
      payload.screenshots = updates.screenshots
        .map((u) => sanitizeAppAssetUrl(u))
        .filter((u) => u.length > 0)
        .slice(0, 8);
    }
    if (updates.category !== undefined) {
      const cleanCat = updates.category.trim().slice(0, 50);
      if (cleanCat.length >= 2) {
        payload.category = cleanCat;
        payload.type = cleanCat.toLowerCase() === 'games' ? 'game' : 'app';
      }
    }

    const prevVersion = String(prevApp?.currentVersion || '1.0.0').trim();
    const prevVersionCode = Math.max(1, Math.round(Number(prevApp?.currentVersionCode || 1)));
    const prevStorageId = String(prevApp?.apkStorageId || 'pkg-default').trim();

    let nextVersion = prevVersion;
    if (updates.currentVersion !== undefined) {
      const cleanVer = updates.currentVersion.trim().slice(0, 40);
      if (cleanVer.length >= 1) {
        payload.currentVersion = cleanVer;
        nextVersion = cleanVer;
      }
    }

    let nextStorageId = prevStorageId;
    if (updates.apkStorageId !== undefined && updates.apkStorageId.trim().length > 0) {
      nextStorageId = updates.apkStorageId.trim().slice(0, 180);
      payload.apkStorageId = nextStorageId;
    }

    const nextFileSizeBytes =
      updates.fileSizeBytes !== undefined
        ? Math.max(0, Math.min(524288000, Math.round(Number(updates.fileSizeBytes) || 0)))
        : Math.max(0, Math.round(Number(prevApp?.fileSizeBytes ?? 0)));
    if (updates.fileSizeBytes !== undefined) {
      payload.fileSizeBytes = nextFileSizeBytes;
    }

    const nextFileSizeLabel =
      updates.fileSizeLabel !== undefined && updates.fileSizeLabel.trim().length > 0
        ? updates.fileSizeLabel.trim().slice(0, 30)
        : String(prevApp?.fileSizeLabel || '25 MB').slice(0, 30);
    if (updates.fileSizeLabel !== undefined && updates.fileSizeLabel.trim().length > 0) {
      payload.fileSizeLabel = nextFileSizeLabel;
    }

    const nextSha256 =
      updates.sha256 !== undefined
        ? normalizeValidSha256(updates.sha256)
        : normalizeValidSha256(prevApp?.sha256);
    if (updates.sha256 !== undefined) {
      payload.sha256 = nextSha256;
    }

    const nextMinAndroid =
      updates.minAndroid !== undefined && updates.minAndroid.trim().length > 0
        ? updates.minAndroid.trim().slice(0, 30)
        : String(prevApp?.minAndroid || '8.0+').slice(0, 30);
    if (updates.minAndroid !== undefined && updates.minAndroid.trim().length > 0) {
      payload.minAndroid = nextMinAndroid;
    }

    const cleanWhatsNew =
      updates.whatsNew !== undefined ? updates.whatsNew.trim().slice(0, 1500) : String(prevApp?.whatsNew || '').trim();
    if (updates.whatsNew !== undefined) {
      payload.whatsNew = cleanWhatsNew;
    }

    const versionChanged = nextVersion !== prevVersion;
    const apkChanged = nextStorageId !== prevStorageId;
    const requestedVersionCode =
      updates.currentVersionCode !== undefined
        ? Math.max(1, Math.round(Number(updates.currentVersionCode) || 1))
        : prevVersionCode;
    const whatsNewChanged =
      updates.whatsNew !== undefined &&
      cleanWhatsNew.length > 0 &&
      cleanWhatsNew !== String(prevApp?.whatsNew || '').trim();

    let nextVersionCode = prevVersionCode;
    if (requestedVersionCode > prevVersionCode) {
      nextVersionCode = requestedVersionCode;
      payload.currentVersionCode = nextVersionCode;
    } else if (versionChanged || apkChanged || whatsNewChanged) {
      nextVersionCode = prevVersionCode + 1;
      payload.currentVersionCode = nextVersionCode;
    } else if (updates.currentVersionCode !== undefined) {
      nextVersionCode = requestedVersionCode;
      payload.currentVersionCode = nextVersionCode;
    }

    if (updates.status !== undefined) {
      payload.status = normalizeAdminAppStatus(updates.status);
    }
    if (updates.featured !== undefined) payload.featured = Boolean(updates.featured);
    if (updates.editorsChoice !== undefined) payload.editorsChoice = Boolean(updates.editorsChoice);
    if (updates.trending !== undefined) payload.trending = Boolean(updates.trending);

    await updateDoc(doc(db, 'apps', appId), payload);

    const isBuildUpdate =
      versionChanged || apkChanged || nextVersionCode > prevVersionCode || whatsNewChanged;

    if (isBuildUpdate) {
      const versionId = `v-${nextVersionCode}-${Date.now().toString(36).slice(-3)}`;
      await setDoc(doc(db, 'apps', appId, 'versions', versionId), {
        id: versionId,
        appId,
        versionName: nextVersion,
        versionCode: nextVersionCode,
        changelog: cleanWhatsNew || `Updated to v${nextVersion}`,
        fileSizeBytes: nextFileSizeBytes,
        fileSizeLabel: nextFileSizeLabel,
        minAndroid: nextMinAndroid,
        sha256: nextSha256,
        apkStorageId: nextStorageId,
        uploadedBy: currentUser.uid,
        createdAt: serverTimestamp(),
      });

      const effectiveStatus = (payload.status as string | undefined) || prevApp?.status || 'approved';
      const effectiveTitle = (payload.title as string | undefined) || prevApp?.title || appId;
      if (effectiveStatus === 'approved') {
        await createNotification({
          recipientUid: 'broadcast',
          type: 'update',
          title: `Update Available: ${effectiveTitle}`,
          message: cleanWhatsNew
            ? `v${nextVersion} — ${cleanWhatsNew.slice(0, 420)}`
            : `Version ${nextVersion} is now available to download on Vortex Premium Market.`,
          linkAppId: appId,
        });
      }
    }

    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: isBuildUpdate ? 'app_admin_release_update' : 'app_admin_update',
      targetType: 'app',
      targetId: appId,
      details: isBuildUpdate
        ? `Published update v${nextVersion} (build ${nextVersionCode}) for ${appId}`
        : `Updated app listing ${appId}`,
    });
  } catch (err) {
    const currentUser = auth.currentUser;
    const tokenResult = currentUser ? await currentUser.getIdTokenResult(false).catch(() => null) : null;
    const claimEmail = typeof tokenResult?.claims?.email === 'string' ? tokenResult.claims.email : '';
    console.error('[adminUpdateAppListing] failed for', appId, {
      keys: Object.keys(updates || {}),
      pricingType: updates?.pricingType,
      priceUsd: updates?.priceUsd,
      localPrice: updates?.localPrice,
      localCurrency: updates?.localCurrency,
      claimEmailMatches: claimEmail.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase(),
      authEmailMatches: (currentUser?.email || '').toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase(),
    });
    handleFirestoreError(err, OperationType.UPDATE, `apps/${appId}`);
  }
}

export async function adminCreateAppListing(
  admin: UserPrivate,
  data: {
    title: string;
    category: string;
    priceUsd: number;
    localPrice?: number;
    localCurrency?: string;
    description: string;
    whatsNew?: string;
    iconUrl?: string;
    bannerUrl?: string;
    screenshots?: string[];
    featured?: boolean;
    versionName?: string;
    versionCode?: number;
    minAndroid?: string;
    apkStorageId?: string;
    fileSizeBytes?: number;
    fileSizeLabel?: string;
    sha256?: string;
  }
): Promise<string> {
  const cleanTitle = data.title.trim().slice(0, 80);
  if (cleanTitle.length < 2) {
    throw new Error('App title must be at least 2 characters.');
  }
  const cleanCategory = (data.category || 'Tools').trim().slice(0, 50);
  const rawCreatePrice = Number(data.priceUsd) || 0;
  const cleanPrice =
    rawCreatePrice > 0 ? Math.max(0.000001, Math.min(999, Number(rawCreatePrice.toFixed(6)))) : 0;
  const rawLocalPrice = Number(data.localPrice) || 0;
  const cleanLocalPrice =
    cleanPrice > 0 && Number.isFinite(rawLocalPrice) && rawLocalPrice > 0
      ? Math.min(100_000_000, rawLocalPrice)
      : 0;
  const cleanLocalCurrency =
    cleanLocalPrice > 0 && data.localCurrency ? data.localCurrency.trim().toUpperCase().slice(0, 10) : '';
  const { shortDescription, description } = normalizeAdminDescriptions(data.description, cleanTitle);
  const id = `${slugifyId(cleanTitle).slice(0, 40) || 'app'}-${Date.now().toString(36).slice(-4)}`;
  const rawName = (admin.displayName || admin.username || 'Vortex Market').trim().slice(0, 80);
  const developerName = rawName.length >= 2 ? rawName : 'Vortex Market';

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Admin session expired. Please sign in again before publishing.');
  }
  const tokenResult = await currentUser.getIdTokenResult(false).catch(() => null);
  const ownerUid = currentUser.uid || admin.uid;

  const initialVersion = (data.versionName || '1.0.0').trim().slice(0, 40) || '1.0.0';
  const initialVersionCode = Math.max(1, Math.round(Number(data.versionCode || 1) || 1));
  const initialFileSizeBytes = Math.max(0, Math.min(524288000, Math.round(Number(data.fileSizeBytes ?? 25000000) || 0)));
  const initialFileSizeLabel = (data.fileSizeLabel || '25 MB').slice(0, 30);
  const initialMinAndroid = (data.minAndroid || '8.0+').trim().slice(0, 30) || '8.0+';
  const initialSha256 = normalizeValidSha256(data.sha256);
  const initialStorageId = (data.apkStorageId || '').trim();
  if (!initialStorageId || initialStorageId === 'pkg-default') {
    throw new Error('Tafadhali upload faili halali ya APK kabla ya kuchapisha.');
  }
  const initialWhatsNew = (data.whatsNew || '').trim().slice(0, 1500);

  const payload = {
    id,
    title: cleanTitle,
    packageName: buildValidPackageName(cleanTitle),
    developerId: 'admin',
    developerName,
    developerOwnerUid: ownerUid,
    category: cleanCategory,
    type: cleanCategory.toLowerCase() === 'games' ? 'game' : 'app',
    status: 'approved',
    featured: Boolean(data.featured),
    editorsChoice: false,
    trending: false,
    shortDescription,
    description,
    whatsNew: initialWhatsNew,
    features: [] as string[],
    permissions: ['Internet Access'],
    tags: [cleanCategory.toLowerCase()],
    iconUrl: sanitizeAppAssetUrl(data.iconUrl),
    bannerUrl: sanitizeAppAssetUrl(data.bannerUrl),
    screenshots: Array.isArray(data.screenshots)
      ? data.screenshots
          .map((u) => sanitizeAppAssetUrl(u))
          .filter((u) => u.length > 0)
          .slice(0, 8)
      : [],
    currentVersion: initialVersion,
    currentVersionCode: initialVersionCode,
    fileSizeBytes: initialFileSizeBytes,
    fileSizeLabel: initialFileSizeLabel,
    minAndroid: initialMinAndroid,
    sha256: initialSha256,
    apkStorageId: initialStorageId,
    downloadCount: 0,
    ratingAvg: 5.0,
    ratingCount: 1,
    licenseConfirmed: true,
    pricingType: cleanPrice > 0 ? 'paid' : 'free',
    priceUsd: cleanPrice,
    localPrice: cleanLocalPrice,
    localCurrency: cleanLocalCurrency,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'apps', id), payload);
    const initialVersionId = `v-${initialVersionCode}-${Date.now().toString(36).slice(-3)}`;
    await setDoc(doc(db, 'apps', id, 'versions', initialVersionId), {
      id: initialVersionId,
      appId: id,
      versionName: initialVersion,
      versionCode: initialVersionCode,
      changelog: initialWhatsNew || 'Initial marketplace release',
      fileSizeBytes: initialFileSizeBytes,
      fileSizeLabel: initialFileSizeLabel,
      minAndroid: initialMinAndroid,
      sha256: initialSha256,
      apkStorageId: initialStorageId,
      uploadedBy: ownerUid,
      createdAt: serverTimestamp(),
    });
    await createNotification({
      recipientUid: 'broadcast',
      type: 'release',
      title: `New Release: ${cleanTitle}`,
      message: shortDescription,
      linkAppId: id,
    });
    return id;
  } catch (err) {
    const claimEmail = typeof tokenResult?.claims?.email === 'string' ? tokenResult.claims.email : '';
    const diagFlags = {
      id: payload.id,
      pkg: payload.packageName,
      category: payload.category,
      type: payload.type,
      status: payload.status,
      shortLen: payload.shortDescription.length,
      descLen: payload.description.length,
      iconUrlPrefix: payload.iconUrl.slice(0, 16),
      bannerUrlPrefix: payload.bannerUrl.slice(0, 16),
      shotsCount: payload.screenshots.length,
      fileSizeBytes: payload.fileSizeBytes,
      fileSizeLabel: payload.fileSizeLabel,
      sha256Len: payload.sha256.length,
      apkStorageId: payload.apkStorageId,
      pricingType: payload.pricingType,
      priceUsd: payload.priceUsd,
      developerId: payload.developerId,
      developerNameLen: payload.developerName.length,
      hasOwnerUid: Boolean(payload.developerOwnerUid),
      claimEmailMatches: claimEmail.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase(),
      hasClaimEmail: Boolean(claimEmail),
      claimEmailVerified: Boolean(tokenResult?.claims?.email_verified),
      authEmailMatches: (currentUser.email || '').toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase(),
    };
    console.error('[adminCreateAppListing] payload check:', diagFlags);
    const enrichedMsg =
      err instanceof Error ? err.message : String(err);
    const briefDiag = [
      `claim:${diagFlags.hasClaimEmail ? (diagFlags.claimEmailMatches ? 'ok' : 'mismatch') : 'none'}`,
      `ver:${diagFlags.claimEmailVerified ? '1' : '0'}`,
      `price:${payload.pricingType}/${payload.priceUsd}`,
      `desc:${diagFlags.shortLen}/${diagFlags.descLen}`,
      `sha:${diagFlags.sha256Len}`,
      `shots:${diagFlags.shotsCount}`,
      `icon:${diagFlags.iconUrlPrefix || 'empty'}`,
      `ban:${diagFlags.bannerUrlPrefix || 'empty'}`,
    ].join(' ');
    handleFirestoreError(
      new Error(`${enrichedMsg} [${briefDiag}]`),
      OperationType.CREATE,
      `apps/${id}`
    );
    throw err;
  }
}



export async function adminFetchReports(): Promise<ReportItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(100)));
    return snap.docs.map((d) => d.data() as ReportItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reports');
  }
}

export async function adminResolveReport(
  admin: UserPrivate,
  report: ReportItem,
  status: 'resolved' | 'dismissed'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', report.id), { status });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: `report_${status}`,
      targetType: 'report',
      targetId: report.id,
      details: `Marked ${report.reason} report as ${status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${report.id}`);
  }
}

function resolveOrderCreatedMs(createdAt: unknown): number {
  if (!createdAt) return 0;
  if (typeof createdAt === 'number') return createdAt;
  if (createdAt instanceof Date) return createdAt.getTime();
  if (
    typeof createdAt === 'object' &&
    createdAt !== null &&
    'toMillis' in createdAt &&
    typeof (createdAt as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (createdAt as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export async function fetchUserRefundRequests(uid: string): Promise<RefundRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'refundRequests'), where('buyerUid', '==', uid), limit(30))
    );
    return snap.docs
      .map((d) => d.data() as RefundRequest)
      .sort((a, b) => resolveOrderCreatedMs(b.createdAt) - resolveOrderCreatedMs(a.createdAt));
  } catch {
    return [];
  }
}

export async function submitRefundRequest(params: {
  order: import('../types/marketplace').VipOrder;
  user: UserPrivate;
  reason: string;
  details: string;
}): Promise<RefundRequest> {
  const { order, user, reason, details } = params;
  const orderCreatedAtMs = resolveOrderCreatedMs(order.createdAt) || Date.now();
  if (Date.now() - orderCreatedAtMs > 86_400_000) {
    throw new Error('The 24-hour buyer escrow refund window has expired for this order.');
  }
  if (order.status === 'refunded') {
    throw new Error('This order has already been refunded.');
  }

  const existing = await getDocs(
    query(collection(db, 'refundRequests'), where('orderId', '==', order.id), limit(2))
  ).catch(() => null);
  if (existing && !existing.empty) {
    throw new Error('A refund request has already been submitted for this order.');
  }

  const cleanDetails = details.trim().slice(0, 1000);
  if (cleanDetails.length < 5) {
    throw new Error('Please describe the issue in at least 5 characters.');
  }

  const id = `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const record: RefundRequest = {
    id,
    orderId: order.id,
    buyerUid: user.uid,
    buyerEmail: (user.email || order.userEmail || 'buyer@vortex.app').slice(0, 200),
    appId: order.appId,
    appTitle: order.appTitle.slice(0, 100),
    developerOwnerUid: order.developerOwnerUid,
    amountUsd: Math.max(0, Number(order.finalPaidUsd || 0)),
    currency: (order.currency || 'USD').slice(0, 10),
    orderCreatedAtMs,
    reason: reason.trim().slice(0, 80) || 'broken',
    details: cleanDetails,
    status: 'pending',
  };

  await setDoc(doc(db, 'refundRequests', id), {
    ...record,
    createdAt: serverTimestamp(),
  });

  if (order.developerOwnerUid) {
    await createNotification({
      recipientUid: order.developerOwnerUid,
      type: 'refund_request',
      title: `24h Escrow Refund Request: ${order.appTitle}`,
      message: `A buyer requested a $${record.amountUsd.toFixed(2)} escrow refund (${record.reason}). Admin review is in progress.`,
      linkAppId: order.appId,
    });
  }

  await writeAuditLog({
    actorUid: user.uid,
    actorLabel: user.email,
    action: 'refund_requested',
    targetType: 'refundRequest',
    targetId: id,
    details: `Requested $${record.amountUsd.toFixed(2)} refund for ${order.appTitle}`,
  });

  return { ...record, createdAt: new Date() };
}

export async function adminFetchRefundRequests(): Promise<RefundRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'refundRequests'), orderBy('createdAt', 'desc'), limit(100))
    ).catch(() => getDocs(query(collection(db, 'refundRequests'), limit(100))));
    return snap.docs.map((d) => d.data() as RefundRequest);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'refundRequests');
  }
}

export async function adminResolveRefundRequest(params: {
  admin: UserPrivate;
  request: RefundRequest;
  decision: 'approved' | 'rejected';
  adminNote?: string;
}): Promise<RefundRequest> {
  const { admin, request, decision, adminNote = '' } = params;
  const cleanNote = adminNote.trim().slice(0, 500);

  await updateDoc(doc(db, 'refundRequests', request.id), {
    status: decision,
    adminNote: cleanNote,
    resolvedAt: serverTimestamp(),
  });

  if (decision === 'approved') {
    await updateDoc(doc(db, 'vipOrders', request.orderId), {
      status: 'refunded',
    }).catch(() => {});
    await deleteDoc(doc(db, 'users', request.buyerUid, 'unlockedApps', request.appId)).catch(() => {});
  }

  const buyerHeadline =
    decision === 'approved'
      ? `Refund Approved: ${request.appTitle}`
      : `Refund Request Declined: ${request.appTitle}`;
  const buyerBody =
    decision === 'approved'
      ? `Your 24h escrow refund of $${request.amountUsd.toFixed(2)} has been approved.${cleanNote ? ` Note: ${cleanNote}` : ''}`
      : `Your refund request for ${request.appTitle} was reviewed and declined.${cleanNote ? ` Reason: ${cleanNote}` : ''}`;

  await createNotification({
    recipientUid: request.buyerUid,
    type: 'refund_resolved',
    title: buyerHeadline,
    message: buyerBody,
    linkAppId: request.appId,
  });

  if (request.developerOwnerUid && request.developerOwnerUid !== request.buyerUid) {
    await createNotification({
      recipientUid: request.developerOwnerUid,
      type: 'refund_resolved',
      title: `Escrow Case ${decision === 'approved' ? 'Refunded' : 'Closed'}: ${request.appTitle}`,
      message: `Admin marked refund request (${request.orderId}) as ${decision}.`,
      linkAppId: request.appId,
    });
  }

  if (request.buyerEmail) {
    void sendNotificationEmail({
      recipientEmail: request.buyerEmail,
      subject: `${buyerHeadline} — Vortex Market`,
      title: buyerHeadline,
      message: buyerBody,
      ctaLabel: 'Open Payment Receipts',
    }).catch(() => {});
  }

  await writeAuditLog({
    actorUid: admin.uid,
    actorLabel: admin.email,
    action: `refund_${decision}`,
    targetType: 'refundRequest',
    targetId: request.id,
    details: `${decision.toUpperCase()} $${request.amountUsd.toFixed(2)} refund on order ${request.orderId}`,
  });

  return {
    ...request,
    status: decision,
    adminNote: cleanNote,
    resolvedAt: new Date(),
  };
}

export async function adminFetchAuditLogs(): Promise<AuditLogItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(80)));
    return snap.docs.map((d) => d.data() as AuditLogItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

export async function adminUpsertCategory(admin: UserPrivate, cat: MarketplaceCategory): Promise<void> {
  try {
    await setDoc(doc(db, 'categories', cat.id), {
      id: cat.id,
      name: cat.name.trim().slice(0, 50),
      description: (cat.description || '').trim().slice(0, 200),
      order: Number(cat.order) || 1,
    });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'category_saved',
      targetType: 'category',
      targetId: cat.id,
      details: `Saved category "${cat.name}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${cat.id}`);
  }
}

export async function adminDeleteCategory(admin: UserPrivate, catId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', catId));
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'category_deleted',
      targetType: 'category',
      targetId: catId,
      details: `Deleted category ${catId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${catId}`);
  }
}

export async function adminUpdateDeveloper(
  admin: UserPrivate,
  dev: DeveloperProfile,
  updates: { verified?: boolean; status?: 'active' | 'suspended' }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'developers', dev.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'developer_updated',
      targetType: 'developer',
      targetId: dev.id,
      details: `Updated ${dev.studioName}: ${JSON.stringify(updates)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `developers/${dev.id}`);
  }
}

export async function adminModerateReview(
  admin: UserPrivate,
  appId: string,
  authorUid: string,
  action: 'hide' | 'restore' | 'delete'
): Promise<void> {
  const ref = doc(db, 'apps', appId, 'reviews', authorUid);
  try {
    if (action === 'delete') {
      await deleteDoc(ref);
    } else {
      await updateDoc(ref, { status: action === 'hide' ? 'hidden' : 'active' });
    }
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: `review_${action}`,
      targetType: 'review',
      targetId: `${appId}/${authorUid}`,
      details: `Moderated review by ${authorUid} on ${appId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `apps/${appId}/reviews/${authorUid}`);
  }
}

export async function adminWipeAllMarketplaceData(
  admin: UserPrivate,
  options?: { includeNonAdminUsers?: boolean }
): Promise<{ deletedDocs: number; deletedFiles: number }> {
  let deletedDocs = 0;
  const includeUsers = options?.includeNonAdminUsers !== false;

  const deleteCollectionDocs = async (colRef: ReturnType<typeof collection>) => {
    for (let pass = 0; pass < 25; pass++) {
      const snap = await getDocs(query(colRef, limit(200))).catch(() => null);
      if (!snap || snap.empty) break;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      try {
        await batch.commit();
        deletedDocs += snap.size;
      } catch {
        for (const d of snap.docs) {
          try {
            await deleteDoc(d.ref);
            deletedDocs += 1;
          } catch {
            // Skip protected documents
          }
        }
      }
      if (snap.size < 200) break;
    }
  };

  // 1. Wipe apps & subcollections (versions, reviews, review votes)
  for (let pass = 0; pass < 25; pass++) {
    const appsSnap = await getDocs(query(collection(db, 'apps'), limit(100))).catch(() => null);
    if (!appsSnap || appsSnap.empty) break;
    for (const appDoc of appsSnap.docs) {
      await deleteCollectionDocs(collection(db, 'apps', appDoc.id, 'versions'));
      const revSnap = await getDocs(query(collection(db, 'apps', appDoc.id, 'reviews'), limit(200))).catch(() => null);
      if (revSnap && !revSnap.empty) {
        for (const revDoc of revSnap.docs) {
          await deleteCollectionDocs(collection(db, 'apps', appDoc.id, 'reviews', revDoc.id, 'votes'));
          await deleteDoc(revDoc.ref).then(() => { deletedDocs += 1; }).catch(() => {});
        }
      }
      await deleteDoc(appDoc.ref).then(() => { deletedDocs += 1; }).catch(() => {});
    }
    if (appsSnap.size < 100) break;
  }

  // 2. Wipe all marketplace operational collections (keep categories, vipPlans, vipSettings, sellerPlans, platformSettings, admins)
  const collectionsToWipe = [
    'developers',
    'notifications',
    'homeAds',
    'reports',
    'chatMessages',
    'orders',
    'sellerPayouts',
    'vipOffers',
    'vipCampaigns',
    'vipMemberships',
    'vipSupport',
    'sellerSubscriptions',
    'referrals',
  ];
  for (const colName of collectionsToWipe) {
    await deleteCollectionDocs(collection(db, colName));
  }

  // 3. Clear admin's own test library history (saved, downloads, recent, following, unlockedApps)
  for (const sub of ['saved', 'downloads', 'recent', 'following', 'unlockedApps']) {
    await deleteCollectionDocs(collection(db, 'users', admin.uid, sub));
  }

  // 4. Wipe non-admin test user accounts & publicProfiles (preserving real Admin accounts)
  if (includeUsers) {
    const adminUids = new Set<string>([admin.uid]);
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(500))).catch(() => null);
    if (usersSnap && !usersSnap.empty) {
      for (const uDoc of usersSnap.docs) {
        const uData = uDoc.data() as UserPrivate;
        if (uData.role === 'admin' || isInitialAdminEmail(uData.email, true)) {
          adminUids.add(uDoc.id);
          continue;
        }
        for (const sub of ['saved', 'downloads', 'recent', 'following', 'rewards', 'unlockedApps']) {
          await deleteCollectionDocs(collection(db, 'users', uDoc.id, sub));
        }
        await deleteDoc(uDoc.ref).then(() => { deletedDocs += 1; }).catch(() => {});
      }
    }

    const pubSnap = await getDocs(query(collection(db, 'publicProfiles'), limit(500))).catch(() => null);
    if (pubSnap && !pubSnap.empty) {
      for (const pDoc of pubSnap.docs) {
        if (adminUids.has(pDoc.id)) continue;
        await deleteDoc(pDoc.ref).then(() => { deletedDocs += 1; }).catch(() => {});
      }
    }
  }

  // 5. Ensure categories remain intact
  const catsSnap = await getDocs(query(collection(db, 'categories'), limit(1))).catch(() => null);
  if (catsSnap && catsSnap.empty) {
    const catBatch = writeBatch(db);
    for (const cat of INITIAL_CATEGORIES) {
      catBatch.set(doc(db, 'categories', cat.id), cat);
    }
    await catBatch.commit().catch(() => {});
  }

  // 6. Wipe local storage vault & server memory caches
  const storageRes = await adminWipeServerStorage();

  return {
    deletedDocs,
    deletedFiles: storageRes.deletedFiles,
  };
}
