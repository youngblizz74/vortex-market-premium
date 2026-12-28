import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  completeVipProductOrder,
  createVipCheckoutIntent,
  requestVipPriceQuote,
  verifyVipCheckoutPayment,
} from './api';
import {
  createNotification,
  writeAuditLog,
} from './marketplaceService';
import {
  computeOfferLifecycleStatus,
  createDefaultVipCampaigns,
  createDefaultVipOffers,
  createDefaultVipPlans,
  createDefaultVipSettings,
  evaluateMembershipState,
  isAdminAccount,
  isVipSellerQualified,
  TIER_LABEL,
} from './vipEngine';
import type {
  AppEntry,
  DeveloperProfile,
  NotificationKind,
  SellerSubscription,
  UnlockedAppRecord,
  UserPrivate,
  UserRewardsSummary,
  VipCampaign,
  VipEligibilitySettings,
  VipMembership,
  VipMembershipEvent,
  VipMembershipPayment,
  VipMembershipStatus,
  VipOffer,
  VipOrder,
  VipPlan,
  VipProductAccessType,
  VipRedemption,
  VipSupportTicket,
  VipTier,
} from '../types/marketplace';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// Seed structural VIP Plans & Settings once if empty (never seed fake promotional offers or campaigns)
export async function seedVipEcosystemIfNeeded(adminUser?: UserPrivate | null): Promise<void> {
  if (!adminUser || adminUser.role !== 'admin') return;
  try {
    const [plansSnap, settingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'vipPlans'), limit(5))),
      getDoc(doc(db, 'vipSettings', 'global')),
    ]);

    const batch = writeBatch(db);
    let writes = 0;

    if (!settingsSnap.exists()) {
      batch.set(doc(db, 'vipSettings', 'global'), {
        ...createDefaultVipSettings(),
        updatedBy: adminUser.uid,
        updatedAt: serverTimestamp(),
      });
      writes += 1;
    }

    if (plansSnap.empty) {
      for (const plan of createDefaultVipPlans()) {
        batch.set(doc(db, 'vipPlans', plan.id), {
          ...plan,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writes += 1;
      }
    }

    if (writes > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('VIP seed skipped:', err);
  }
}

export async function fetchVipCatalogData(): Promise<{
  plans: VipPlan[];
  settings: VipEligibilitySettings;
  offers: VipOffer[];
  campaigns: VipCampaign[];
}> {
  try {
    const [plansSnap, settingsSnap, offersSnap, campSnap] = await Promise.all([
      getDocs(query(collection(db, 'vipPlans'), limit(20))).catch(() => null),
      getDoc(doc(db, 'vipSettings', 'global')).catch(() => null),
      getDocs(query(collection(db, 'vipOffers'), limit(50))).catch(() => null),
      getDocs(query(collection(db, 'vipCampaigns'), limit(20))).catch(() => null),
    ]);

    const plans =
      plansSnap && !plansSnap.empty
        ? plansSnap.docs.map((d) => d.data() as VipPlan)
        : createDefaultVipPlans();

    const settings =
      settingsSnap && settingsSnap.exists()
        ? (settingsSnap.data() as VipEligibilitySettings)
        : createDefaultVipSettings();

    const offers =
      offersSnap && !offersSnap.empty
        ? offersSnap.docs.map((d) => d.data() as VipOffer)
        : [];

    const campaigns =
      campSnap && !campSnap.empty
        ? campSnap.docs.map((d) => d.data() as VipCampaign)
        : [];

    return { plans, settings, offers, campaigns };
  } catch {
    return {
      plans: createDefaultVipPlans(),
      settings: createDefaultVipSettings(),
      offers: [],
      campaigns: [],
    };
  }
}

export async function fetchUserVipState(uid: string): Promise<{
  membership: VipMembership | null;
  payments: VipMembershipPayment[];
  events: VipMembershipEvent[];
  orders: VipOrder[];
  redemptions: VipRedemption[];
  supportTickets: VipSupportTicket[];
}> {
  try {
    const [memSnap, paySnap, evtSnap, ordSnap, redSnap, supSnap] = await Promise.all([
      getDoc(doc(db, 'vipMemberships', uid)).catch(() => null),
      getDocs(query(collection(db, 'vipPayments'), where('uid', '==', uid), limit(30))).catch(() => null),
      getDocs(query(collection(db, 'vipMembershipEvents'), where('uid', '==', uid), limit(40))).catch(() => null),
      getDocs(query(collection(db, 'vipOrders'), where('uid', '==', uid), limit(40))).catch(() => null),
      getDocs(query(collection(db, 'vipRedemptions'), where('uid', '==', uid), limit(40))).catch(() => null),
      getDocs(query(collection(db, 'vipSupport'), where('uid', '==', uid), limit(25))).catch(() => null),
    ]);

    const sortDesc = <T extends { createdAt?: unknown }>(arr: T[]): T[] =>
      arr.sort((a, b) => {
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

    return {
      membership: memSnap && memSnap.exists() ? (memSnap.data() as VipMembership) : null,
      payments: paySnap ? sortDesc(paySnap.docs.map((d) => d.data() as VipMembershipPayment)) : [],
      events: evtSnap ? sortDesc(evtSnap.docs.map((d) => d.data() as VipMembershipEvent)) : [],
      orders: ordSnap ? sortDesc(ordSnap.docs.map((d) => d.data() as VipOrder)) : [],
      redemptions: redSnap ? sortDesc(redSnap.docs.map((d) => d.data() as VipRedemption)) : [],
      supportTickets: supSnap ? sortDesc(supSnap.docs.map((d) => d.data() as VipSupportTicket)) : [],
    };
  } catch {
    return {
      membership: null,
      payments: [],
      events: [],
      orders: [],
      redemptions: [],
      supportTickets: [],
    };
  }
}

export async function recordVipEvent(params: {
  uid: string;
  eventType: VipMembershipEvent['eventType'];
  tier: VipTier;
  status: VipMembershipStatus;
  summary: string;
  actorUid: string;
}): Promise<VipMembershipEvent> {
  const id = makeId('vevt');
  const event: VipMembershipEvent = {
    id,
    uid: params.uid,
    eventType: params.eventType,
    tier: params.tier,
    status: params.status,
    summary: params.summary.slice(0, 300),
    actorUid: params.actorUid,
  };
  await setDoc(doc(db, 'vipMembershipEvents', id), {
    ...event,
    createdAt: serverTimestamp(),
  }).catch(() => {});
  return { ...event, createdAt: new Date() };
}

export async function syncPublicVipSellerBadge(params: {
  uid: string;
  membership: VipMembership | null;
  settings?: VipEligibilitySettings | null;
}): Promise<void> {
  const { uid, membership, settings } = params;
  try {
    const [subSnap, userSnap, devsSnap] = await Promise.all([
      getDoc(doc(db, 'sellerSubscriptions', uid)).catch(() => null),
      getDoc(doc(db, 'users', uid)).catch(() => null),
      getDocs(query(collection(db, 'developers'), where('ownerUid', '==', uid), limit(3))).catch(() => null),
    ]);
    const userData = userSnap?.exists() ? (userSnap.data() as UserPrivate) : null;
    const isOwnerAdmin = isAdminAccount(userData);
    const subData = subSnap?.exists() ? (subSnap.data() as SellerSubscription) : null;
    const nowMs = Date.now();
    const hasSub = Boolean(
      subData &&
        (subData.status === 'active' || subData.status === 'cancelled') &&
        subData.expiresAtMs > nowMs
    );
    const hasStudio = Boolean(
      devsSnap && devsSnap.docs.some((d) => (d.data() as DeveloperProfile).status !== 'suspended')
    );
    const isSeller = isOwnerAdmin || hasSub || hasStudio || userData?.role === 'developer';
    const qualified = isVipSellerQualified({
      isSeller,
      vipMembership: membership,
      vipSettings: settings || createDefaultVipSettings(),
      isAdmin: isOwnerAdmin,
      nowMs,
    });
    await updateDoc(doc(db, 'publicProfiles', uid), {
      vipSellerActive: qualified.isVipSeller,
      vipSellerTier: qualified.isVipSeller && qualified.tier ? qualified.tier : 'none',
      vipSellerExpiresAtMs: qualified.isVipSeller && membership ? membership.expiresAtMs || 0 : 0,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch {
    // Non-critical public badge sync
  }
}

// Check membership expiration + trigger scheduled reminders (7d, 3d, 1d, expired) safely & deduplicated
export async function syncUserMembershipLifecycle(params: {
  membership: VipMembership | null;
  settings: VipEligibilitySettings;
}): Promise<VipMembership | null> {
  const { membership, settings } = params;
  if (!membership) return null;

  const evaluated = evaluateMembershipState(membership, settings, Date.now());
  const nextSent = Array.from(new Set([...(membership.sentReminderDays || []), ...evaluated.dueReminderDays]));
  const statusChanged = evaluated.effectiveStatus !== membership.status;
  const remindersAdded = nextSent.length !== (membership.sentReminderDays || []).length;

  if (!statusChanged && !remindersAdded) {
    return membership;
  }

  try {
    await updateDoc(doc(db, 'vipMemberships', membership.uid), {
      status: evaluated.effectiveStatus,
      sentReminderDays: nextSent,
      updatedAt: serverTimestamp(),
    });

    await syncPublicVipSellerBadge({
      uid: membership.uid,
      membership: { ...membership, status: evaluated.effectiveStatus },
      settings,
    });

    for (const dayMarker of evaluated.dueReminderDays) {
      if (dayMarker === 0) {
        await createNotification({
          recipientUid: membership.uid,
          type: 'vip_expired',
          title: 'VIP Membership Expired',
          message: `Your ${TIER_LABEL[membership.tier]} membership has expired. Renew anytime to restore VIP Market privileges. Your standard account and purchased apps remain intact.`,
        });
        await recordVipEvent({
          uid: membership.uid,
          eventType: 'expired',
          tier: membership.tier,
          status: 'expired',
          summary: `${TIER_LABEL[membership.tier]} membership expired automatically.`,
          actorUid: membership.uid,
        });
      } else {
        await createNotification({
          recipientUid: membership.uid,
          type: 'vip_expiry_warning',
          title: `VIP Expires in ${dayMarker} ${dayMarker === 1 ? 'Day' : 'Days'}`,
          message: `Your ${TIER_LABEL[membership.tier]} plan ends on ${new Date(membership.expiresAtMs).toLocaleDateString()}. Renew early to avoid losing VIP discounts and Early Access.`,
        });
        await recordVipEvent({
          uid: membership.uid,
          eventType: 'reminder_sent',
          tier: membership.tier,
          status: evaluated.effectiveStatus,
          summary: `Sent ${dayMarker}-day expiration reminder.`,
          actorUid: membership.uid,
        });
      }
    }

    return {
      ...membership,
      status: evaluated.effectiveStatus,
      sentReminderDays: nextSent,
    };
  } catch {
    return membership;
  }
}

// Complete server-verified VIP subscription purchase / renewal / tier upgrade
export async function completeVipMembershipPurchase(params: {
  user: UserPrivate;
  isSeller: boolean;
  plan: VipPlan;
  durationMonths: number;
  provider: string;
  termsAccepted: boolean;
  settings: VipEligibilitySettings;
  currentMembership: VipMembership | null;
  countryOverride?: string;
  simulateFailure?: boolean;
  paymentTxId?: string;
  paymentRef?: string;
  paymentMode?: 'live' | 'sandbox';
}): Promise<{
  ok: boolean;
  message: string;
  membership?: VipMembership;
  payment?: VipMembershipPayment;
}> {
  const {
    user,
    isSeller,
    plan,
    durationMonths,
    provider,
    termsAccepted,
    settings,
    currentMembership,
    countryOverride,
    simulateFailure,
    paymentTxId,
    paymentRef,
    paymentMode,
  } = params;

  const isUpgrade = Boolean(currentMembership && currentMembership.tier !== plan.tier);
  const isRenewal = Boolean(currentMembership && currentMembership.tier === plan.tier);
  const idempotencyKey = `vip-${user.uid}-${plan.id}-${durationMonths}-${Date.now()}`;

  let createdAtMs = 0;
  if (user.createdAt && typeof (user.createdAt as { toMillis?: () => number }).toMillis === 'function') {
    createdAtMs = (user.createdAt as { toMillis: () => number }).toMillis();
  }

  try {
    const intent = await createVipCheckoutIntent({
      plan,
      durationMonths,
      termsAccepted,
      provider,
      idempotencyKey,
      isRenewal,
      isUpgrade,
      countryOverride,
      settings,
      userMeta: {
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        country: user.country,
        vipBlocked: user.vipBlocked,
        createdAtMs: createdAtMs || undefined,
      },
      currentMembership,
    });

    const verified = await verifyVipCheckoutPayment({
      intentToken: intent.intentToken,
      simulateFailure,
      paymentTxId,
      paymentRef,
      paymentMode,
    });

    if (!verified.verified || verified.status === 'payment_failed') {
      const failedPayment: VipMembershipPayment = {
        id: verified.paymentId,
        uid: user.uid,
        userEmail: user.email,
        planId: plan.id,
        planName: plan.name,
        tier: plan.tier,
        durationMonths,
        amount: intent.amount,
        taxAmount: intent.taxAmount,
        totalAmount: intent.totalAmount,
        currency: intent.currency,
        provider,
        idempotencyKey,
        status: 'failed',
        transactionRef: verified.transactionRef,
        verificationSignature: verified.verificationSignature,
        failureReason: verified.failureReason || 'Payment failed verification.',
        isRenewal,
        isUpgrade,
        ...(currentMembership?.tier ? { previousTier: currentMembership.tier } : {}),
      };
      await setDoc(doc(db, 'vipPayments', failedPayment.id), {
        ...failedPayment,
        createdAt: serverTimestamp(),
      });
      await recordVipEvent({
        uid: user.uid,
        eventType: 'payment_failed',
        tier: plan.tier,
        status: 'payment_failed',
        summary: `Payment failed (${failedPayment.failureReason})`,
        actorUid: user.uid,
      });
      await createNotification({
        recipientUid: user.uid,
        type: 'vip_payment',
        title: 'VIP Payment Failed',
        message: `${failedPayment.failureReason} No VIP membership privileges were activated.`,
      });
      return {
        ok: false,
        message: failedPayment.failureReason || 'Payment declined.',
        payment: { ...failedPayment, createdAt: new Date() },
      };
    }

    const paymentRecord: VipMembershipPayment = {
      id: verified.paymentId,
      uid: user.uid,
      userEmail: user.email,
      planId: plan.id,
      planName: plan.name,
      tier: plan.tier,
      durationMonths,
      amount: verified.amount ?? intent.amount,
      taxAmount: verified.taxAmount ?? intent.taxAmount,
      totalAmount: verified.totalAmount ?? intent.totalAmount,
      currency: verified.currency ?? plan.currency,
      provider,
      idempotencyKey,
      status: 'succeeded',
      transactionRef: verified.transactionRef,
      verificationSignature: verified.verificationSignature,
      isRenewal,
      isUpgrade,
      ...(currentMembership?.tier ? { previousTier: currentMembership.tier } : {}),
    };

    const nextMembership: VipMembership = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      accountType: isSeller ? 'seller' : 'buyer',
      planId: plan.id,
      planName: plan.name,
      tier: plan.tier,
      status: 'active',
      durationMonths,
      pricePaid: paymentRecord.totalAmount,
      currency: paymentRecord.currency,
      autoRenew: plan.autoRenewDefault,
      activatedAtMs: verified.activatedAtMs || Date.now(),
      expiresAtMs: verified.expiresAtMs || Date.now() + durationMonths * 30 * 86400_000,
      graceEndsAtMs: verified.graceEndsAtMs || Date.now() + (durationMonths * 30 + plan.gracePeriodDays) * 86400_000,
      sentReminderDays: [],
      verificationProof: verified.verificationProof || '',
      lastPaymentId: paymentRecord.id,
    };

    await setDoc(doc(db, 'vipPayments', paymentRecord.id), {
      ...paymentRecord,
      createdAt: serverTimestamp(),
      verifiedAt: serverTimestamp(),
    });

    const memRef = doc(db, 'vipMemberships', user.uid);
    const existingMemSnap = currentMembership
      ? { exists: () => true }
      : await getDoc(memRef).catch(() => null);

    if (existingMemSnap?.exists()) {
      await updateDoc(memRef, {
        ...nextMembership,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(memRef, {
        ...nextMembership,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await syncPublicVipSellerBadge({
      uid: user.uid,
      membership: nextMembership,
      settings,
    });

    const eventType: VipMembershipEvent['eventType'] = isUpgrade
      ? 'upgraded'
      : isRenewal
        ? 'renewed'
        : 'activated';
    const notifType: NotificationKind = isUpgrade
      ? 'vip_upgrade'
      : isRenewal
        ? 'vip_renewal'
        : 'vip_welcome';

    await recordVipEvent({
      uid: user.uid,
      eventType,
      tier: plan.tier,
      status: 'active',
      summary: `${plan.name} (${durationMonths} mo) verified via ${provider} (${paymentRecord.transactionRef}).`,
      actorUid: user.uid,
    });

    await createNotification({
      recipientUid: user.uid,
      type: notifType,
      title: isUpgrade
        ? `Upgraded to ${plan.name}`
        : isRenewal
          ? `${plan.name} Renewed`
          : `Welcome to ${plan.name}`,
      message: `Your membership is active until ${new Date(nextMembership.expiresAtMs).toLocaleDateString()}. Ref: ${paymentRecord.transactionRef}.`,
    });

    await writeAuditLog({
      actorUid: user.uid,
      actorLabel: user.email,
      action: `vip_${eventType}`,
      targetType: 'vipMembership',
      targetId: user.uid,
      details: `${plan.name} ${durationMonths}mo ($${paymentRecord.totalAmount})`,
    });

    return {
      ok: true,
      message: `${plan.name} is now active!`,
      membership: { ...nextMembership, createdAt: new Date(), updatedAt: new Date() },
      payment: { ...paymentRecord, createdAt: new Date(), verifiedAt: new Date() },
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'VIP checkout could not be completed.',
    };
  }
}

export async function toggleVipAutoRenewOrCancel(params: {
  membership: VipMembership;
  action: 'cancel' | 'enable_autorenew' | 'disable_autorenew';
}): Promise<VipMembership> {
  const { membership, action } = params;
  const nowMs = Date.now();
  const updates =
    action === 'cancel'
      ? { autoRenew: false, status: 'cancelled' as VipMembershipStatus, cancelledAtMs: nowMs }
      : { autoRenew: action === 'enable_autorenew' };

  await updateDoc(doc(db, 'vipMemberships', membership.uid), {
    ...updates,
    updatedAt: serverTimestamp(),
  });

  if (action === 'cancel') {
    await recordVipEvent({
      uid: membership.uid,
      eventType: 'cancelled',
      tier: membership.tier,
      status: 'cancelled',
      summary: 'User cancelled auto-renewal; existing paid access ends at expiry.',
      actorUid: membership.uid,
    });
  }

  const nextMem = { ...membership, ...updates };
  await syncPublicVipSellerBadge({
    uid: membership.uid,
    membership: nextMem,
  });

  return nextMem;
}

// Atomic VIP Token Offer redemption (verifies active VIP, deducts balance atomically, unlocks apps, increments offer count)
export async function redeemVipTokenOffer(params: {
  uid: string;
  membership: VipMembership | null;
  settings: VipEligibilitySettings;
  offer: VipOffer;
  targetApps: AppEntry[];
  rewards: UserRewardsSummary;
}): Promise<{ ok: boolean; message: string; updatedRewards?: UserRewardsSummary; unlockedApps?: UnlockedAppRecord[] }> {
  const { uid, membership, settings, offer, targetApps, rewards } = params;

  const memState = evaluateMembershipState(membership, settings, Date.now());
  if (!memState.isActiveVip || !memState.tier) {
    return { ok: false, message: 'An active VIP Membership is required to claim VIP Token Offers.' };
  }
  if (!offer.eligibleTiers.includes(memState.tier)) {
    return { ok: false, message: `This token offer requires ${offer.eligibleTiers.map((t) => TIER_LABEL[t]).join(' or ')}.` };
  }
  if (computeOfferLifecycleStatus(offer) !== 'active') {
    return { ok: false, message: 'This VIP offer is no longer active.' };
  }

  const cost = Math.max(0, Math.round(Number(offer.vipTokenCost ?? offer.tokenCost ?? 0)));
  if (rewards.tokenBalance < cost) {
    return { ok: false, message: `You need ${cost - rewards.tokenBalance} more tokens to claim this VIP Token Offer.` };
  }

  try {
    const rewardsRef = doc(db, 'users', uid, 'rewards', 'summary');
    const offerRef = doc(db, 'vipOffers', offer.id);
    const redemptionId = makeId('vred');
    const unlockedRecords: UnlockedAppRecord[] = [];

    await runTransaction(db, async (tx) => {
      const rwSnap = await tx.get(rewardsRef);
      if (!rwSnap.exists()) throw new Error('Rewards wallet not initialized.');
      const rw = rwSnap.data() as UserRewardsSummary;
      if (rw.tokenBalance < cost) throw new Error('Insufficient token balance.');

      tx.update(rewardsRef, {
        tokenBalance: rw.tokenBalance - cost,
        totalSpent: rw.totalSpent + cost,
        updatedAt: serverTimestamp(),
      });

      const offerSnap = await tx.get(offerRef);
      if (offerSnap.exists()) {
        const od = offerSnap.data() as VipOffer;
        if (od.maxQuantity > 0 && od.claimedCount >= od.maxQuantity) {
          throw new Error('Offer quantity sold out.');
        }
        tx.update(offerRef, {
          claimedCount: (od.claimedCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }

      for (const app of targetApps) {
        const unlockRef = doc(db, 'users', uid, 'unlockedApps', app.id);
        const rec: UnlockedAppRecord = {
          appId: app.id,
          pricingType: 'token',
          tokenCost: cost,
          source: offer.discountType === 'free_bonus' ? 'vip_bonus' : 'vip_token_offer',
          vipOfferId: offer.id,
        };
        tx.set(unlockRef, { ...rec, unlockedAt: serverTimestamp() });
        unlockedRecords.push({ ...rec, unlockedAt: new Date() });
      }

      const redemption: VipRedemption = {
        id: redemptionId,
        uid,
        offerId: offer.id,
        offerTitle: offer.title,
        appId: targetApps[0]?.id || offer.targetAppIds[0] || offer.id,
        appTitle: targetApps.map((a) => a.title).join(', ').slice(0, 100) || offer.title,
        redemptionType: offer.discountType === 'free_bonus' ? 'free_bonus' : 'token_offer',
        tokensSpent: cost,
        discountUsd: 0,
        vipTierAtRedemption: memState.tier || 'none',
      };
      tx.set(doc(db, 'vipRedemptions', redemptionId), {
        ...redemption,
        createdAt: serverTimestamp(),
      });
    });

    await createNotification({
      recipientUid: uid,
      type: 'vip_offer',
      title: `VIP Offer Redeemed: ${offer.title}`,
      message: cost > 0 ? `Unlocked with ${cost} VTX tokens.` : 'Complimentary VIP bonus added to your permanent library.',
      linkAppId: targetApps[0]?.id,
    });

    return {
      ok: true,
      message: cost > 0 ? `Redeemed using ${cost} VTX Tokens!` : 'VIP Bonus unlocked in your library!',
      updatedRewards: {
        ...rewards,
        tokenBalance: rewards.tokenBalance - cost,
        totalSpent: rewards.totalSpent + cost,
      },
      unlockedApps: unlockedRecords,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to redeem VIP token offer.',
    };
  }
}

// Purchase VIP paid product or bundle via server quote + VIP Seller 10%/90% commission calculation
export async function purchaseVipProduct(params: {
  user: UserPrivate;
  app: AppEntry;
  bundledApps?: AppEntry[];
  membership: VipMembership | null;
  plans: VipPlan[];
  offers: VipOffer[];
  settings: VipEligibilitySettings;
  sellerMembershipActive: boolean;
  isUnlocked: boolean;
  paymentTxId?: string;
  paymentRef?: string;
  paymentMode?: 'live' | 'sandbox';
}): Promise<{
  ok: boolean;
  message: string;
  order?: VipOrder;
  unlocked?: UnlockedAppRecord[];
  unlockProof?: string;
}> {
  const {
    user,
    app,
    bundledApps = [],
    membership,
    plans,
    offers,
    settings,
    sellerMembershipActive,
    isUnlocked,
    paymentTxId,
    paymentRef,
    paymentMode,
  } = params;

  try {
    const quote = await requestVipPriceQuote({
      app,
      membership,
      plans,
      offers,
      settings,
      isUnlocked,
    });

    const idempotencyKey = `ord-${user.uid}-${app.id}-${Date.now()}`;
    const completed = await completeVipProductOrder({
      quoteToken: quote.quoteToken,
      idempotencyKey,
      isVipSellerActive: sellerMembershipActive,
      vipSellerCommissionRate: settings.vipSellerCommissionRate ?? 10,
      standardSellerCommissionRate: settings.standardSellerCommissionRate ?? 20,
      paymentTxId,
      paymentRef,
      paymentMode,
    });

    const allTargetIds = Array.from(new Set([app.id, ...bundledApps.map((b) => b.id)]));
    const orderRecord: VipOrder = {
      id: completed.orderId,
      uid: user.uid,
      userEmail: user.email,
      appId: app.id,
      appTitle: app.title,
      developerId: app.developerId,
      developerOwnerUid: app.developerOwnerUid,
      orderType: bundledApps.length > 0 ? 'bundle' : completed.finalPaidUsd === 0 ? 'free_bonus' : 'paid',
      listPriceUsd: completed.listPriceUsd,
      discountAppliedUsd: completed.discountAppliedUsd,
      finalPaidUsd: completed.finalPaidUsd,
      currency: 'USD',
      vipOfferId: completed.vipOfferId,
      vipTierAtPurchase: completed.vipTierAtPurchase,
      isVipSellerAtPurchase: completed.isVipSellerAtPurchase,
      platformCommissionRate: completed.platformCommissionRate,
      platformFeeUsd: completed.platformFeeUsd,
      sellerNetEarningsUsd: completed.sellerNetEarningsUsd,
      bundledAppIds: allTargetIds,
      verificationSignature: completed.verificationSignature,
      idempotencyKey,
      status: 'completed',
    };

    await setDoc(doc(db, 'vipOrders', orderRecord.id), {
      ...orderRecord,
      createdAt: serverTimestamp(),
    });

    const unlockedList: UnlockedAppRecord[] = [];
    for (const targetId of allTargetIds) {
      const rec: UnlockedAppRecord = {
        appId: targetId,
        pricingType: 'paid',
        source: bundledApps.length > 0 ? 'vip_bundle' : completed.finalPaidUsd === 0 ? 'vip_bonus' : 'paid',
        orderId: orderRecord.id,
        amountPaidUsd: completed.finalPaidUsd,
        vipOfferId: completed.vipOfferId,
      };
      await setDoc(doc(db, 'users', user.uid, 'unlockedApps', targetId), {
        ...rec,
        unlockedAt: serverTimestamp(),
      });
      unlockedList.push({ ...rec, unlockedAt: new Date() });
    }

    await createNotification({
      recipientUid: user.uid,
      type: 'vip_payment',
      title: `Purchase Verified: ${app.title}`,
      message:
        completed.discountAppliedUsd > 0
          ? `Paid $${completed.finalPaidUsd.toFixed(2)} (saved $${completed.discountAppliedUsd.toFixed(2)} with VIP privilege).`
          : `Paid $${completed.finalPaidUsd.toFixed(2)}. Permanent access unlocked.`,
      linkAppId: app.id,
    });

    return {
      ok: true,
      message: `Unlocked ${app.title} permanently!`,
      order: { ...orderRecord, createdAt: new Date() },
      unlocked: unlockedList,
      unlockProof: completed.unlockProof,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Purchase failed.',
    };
  }
}

export async function createVipSupportTicket(params: {
  user: UserPrivate;
  vipTier: VipTier | 'none';
  prioritySupport: boolean;
  subject: string;
  category: VipSupportTicket['category'];
  message: string;
}): Promise<VipSupportTicket> {
  const id = makeId('vsup');
  const ticket: VipSupportTicket = {
    id,
    uid: params.user.uid,
    userEmail: params.user.email,
    displayName: params.user.displayName,
    vipTier: params.vipTier,
    subject: params.subject.trim().slice(0, 120),
    category: params.category,
    message: params.message.trim().slice(0, 1500),
    priority: params.prioritySupport ? 'priority' : 'standard',
    status: 'open',
    adminReply: '',
  };
  await setDoc(doc(db, 'vipSupport', id), {
    ...ticket,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { ...ticket, createdAt: new Date(), updatedAt: new Date() };
}

export async function fetchDeveloperVipOrders(developerOwnerUid: string): Promise<VipOrder[]> {
  if (!developerOwnerUid) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'vipOrders'), where('developerOwnerUid', '==', developerOwnerUid), limit(500))
    );
    const list = snap.docs.map((d) => d.data() as VipOrder);
    list.sort((a, b) => {
      const timeA = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
      const timeB = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
      return timeB - timeA;
    });
    return list;
  } catch {
    return [];
  }
}

export function subscribeToDeveloperVipOrders(
  developerOwnerUid: string,
  onUpdate: (orders: VipOrder[]) => void
): () => void {
  if (!developerOwnerUid) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'vipOrders'),
    where('developerOwnerUid', '==', developerOwnerUid),
    limit(500)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as VipOrder);
      list.sort((a, b) => {
        const timeA = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
        const timeB = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
        return timeB - timeA;
      });
      onUpdate(list);
    },
    (err) => {
      console.warn('Failed to subscribe to developer orders:', err);
      onUpdate([]);
    }
  );
}

export async function adminFetchAllVipOrders(): Promise<VipOrder[]> {
  try {
    const snap = await getDocs(query(collection(db, 'vipOrders'), limit(500)));
    return snap.docs.map((d) => d.data() as VipOrder);
  } catch {
    return [];
  }
}

export interface SellerVipStatusResult {
  isVipSeller: boolean;
  isSeller: boolean;
  hasActiveVipMarket: boolean;
  tier: VipTier | null;
}

/**
 * Enforces: VIP Seller = active Seller who is ALSO subscribed to VIP Market.
 * Checks live private docs when caller is owner/admin, and falls back to
 * server-verified publicProfiles + developers standing for third-party buyers.
 */
export async function checkSellerVipStatus(ownerUid: string): Promise<SellerVipStatusResult> {
  if (!ownerUid) {
    return { isVipSeller: false, isSeller: false, hasActiveVipMarket: false, tier: null };
  }
  const currentUid = auth.currentUser?.uid;
  const currentIsAdmin = isAdminAccount({ email: auth.currentUser?.email });

  try {
    // Owner or Admin can inspect full authoritative records directly
    if (currentUid === ownerUid || currentIsAdmin) {
      const [memSnap, settingsSnap, subSnap, userSnap, devsSnap] = await Promise.all([
        getDoc(doc(db, 'vipMemberships', ownerUid)).catch(() => null),
        getDoc(doc(db, 'vipSettings', 'global')).catch(() => null),
        getDoc(doc(db, 'sellerSubscriptions', ownerUid)).catch(() => null),
        getDoc(doc(db, 'users', ownerUid)).catch(() => null),
        getDocs(query(collection(db, 'developers'), where('ownerUid', '==', ownerUid), limit(3))).catch(() => null),
      ]);

      const userData = userSnap?.exists() ? (userSnap.data() as UserPrivate) : null;
      const isOwnerAdmin = isAdminAccount(userData);
      const subData = subSnap?.exists() ? (subSnap.data() as SellerSubscription) : null;
      const hasSub = Boolean(
        subData &&
          (subData.status === 'active' || subData.status === 'cancelled') &&
          subData.expiresAtMs > Date.now()
      );
      const hasStudio = Boolean(
        devsSnap && devsSnap.docs.some((d) => (d.data() as DeveloperProfile).status !== 'suspended')
      );
      const isSeller = isOwnerAdmin || hasSub || hasStudio || userData?.role === 'developer';

      const mem = memSnap?.exists() ? (memSnap.data() as VipMembership) : null;
      const settings = settingsSnap?.exists() ? (settingsSnap.data() as VipEligibilitySettings) : null;
      const qualified = isVipSellerQualified({
        isSeller,
        vipMembership: mem,
        vipSettings: settings,
        isAdmin: isOwnerAdmin,
      });

      // Keep publicProfile VIP Seller badge synced when signed in as owner/admin
      if (isSeller && qualified.isVipSeller && mem) {
        await updateDoc(doc(db, 'publicProfiles', ownerUid), {
          vipSellerActive: true,
          vipSellerTier: qualified.tier || 'silver',
          vipSellerExpiresAtMs: mem.expiresAtMs || 0,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      return {
        isVipSeller: qualified.isVipSeller,
        isSeller,
        hasActiveVipMarket: qualified.hasActiveVipMarket,
        tier: qualified.tier,
      };
    }

    // Third-party buyer lookup uses publicly readable developers + publicProfiles
    const [pubSnap, devsSnap] = await Promise.all([
      getDoc(doc(db, 'publicProfiles', ownerUid)).catch(() => null),
      getDocs(query(collection(db, 'developers'), where('ownerUid', '==', ownerUid), limit(3))).catch(() => null),
    ]);
    const pubData = pubSnap?.exists()
      ? (pubSnap.data() as {
          isDeveloper?: boolean;
          vipSellerActive?: boolean;
          vipSellerTier?: VipTier | 'none';
          vipSellerExpiresAtMs?: number;
        })
      : null;
    const hasStudio = Boolean(
      devsSnap && devsSnap.docs.some((d) => (d.data() as DeveloperProfile).status !== 'suspended')
    );
    const isSeller = Boolean(hasStudio || pubData?.isDeveloper);
    const notExpired =
      !pubData?.vipSellerExpiresAtMs || Number(pubData.vipSellerExpiresAtMs) > Date.now();
    const hasActiveVipMarket = Boolean(pubData?.vipSellerActive && notExpired);
    const tier =
      hasActiveVipMarket && pubData?.vipSellerTier && pubData.vipSellerTier !== 'none'
        ? pubData.vipSellerTier
        : null;

    return {
      isVipSeller: isSeller && hasActiveVipMarket,
      isSeller,
      hasActiveVipMarket,
      tier,
    };
  } catch {
    return { isVipSeller: false, isSeller: false, hasActiveVipMarket: false, tier: null };
  }
}

export async function checkSellerHasActiveVip(ownerUid: string): Promise<boolean> {
  const res = await checkSellerVipStatus(ownerUid);
  return res.isVipSeller;
}

// ================== ADMIN VIP CONTROL CENTER SERVICES ==================

export async function adminFetchAllVipData(): Promise<{
  plans: VipPlan[];
  settings: VipEligibilitySettings;
  memberships: VipMembership[];
  payments: VipMembershipPayment[];
  events: VipMembershipEvent[];
  offers: VipOffer[];
  campaigns: VipCampaign[];
  orders: VipOrder[];
  redemptions: VipRedemption[];
  supportTickets: VipSupportTicket[];
}> {
  try {
    const [pSnap, sSnap, mSnap, paySnap, eSnap, oSnap, cSnap, ordSnap, redSnap, supSnap] = await Promise.all([
      getDocs(query(collection(db, 'vipPlans'), limit(30))),
      getDoc(doc(db, 'vipSettings', 'global')),
      getDocs(query(collection(db, 'vipMemberships'), limit(150))),
      getDocs(query(collection(db, 'vipPayments'), orderBy('createdAt', 'desc'), limit(100))).catch(() =>
        getDocs(query(collection(db, 'vipPayments'), limit(100)))
      ),
      getDocs(query(collection(db, 'vipMembershipEvents'), orderBy('createdAt', 'desc'), limit(100))).catch(() =>
        getDocs(query(collection(db, 'vipMembershipEvents'), limit(100)))
      ),
      getDocs(query(collection(db, 'vipOffers'), limit(80))),
      getDocs(query(collection(db, 'vipCampaigns'), limit(40))),
      getDocs(query(collection(db, 'vipOrders'), limit(100))),
      getDocs(query(collection(db, 'vipRedemptions'), limit(100))),
      getDocs(query(collection(db, 'vipSupport'), limit(80))),
    ]);

    return {
      plans: pSnap.empty ? createDefaultVipPlans() : pSnap.docs.map((d) => d.data() as VipPlan),
      settings: sSnap.exists()
        ? {
            ...createDefaultVipSettings(),
            ...(sSnap.data() as Partial<VipEligibilitySettings>),
            eligibleCountries: Array.isArray((sSnap.data() as Partial<VipEligibilitySettings>).eligibleCountries)
              ? ((sSnap.data() as Partial<VipEligibilitySettings>).eligibleCountries as string[])
              : [],
          }
        : createDefaultVipSettings(),
      memberships: mSnap.docs.map((d) => d.data() as VipMembership),
      payments: paySnap.docs.map((d) => d.data() as VipMembershipPayment),
      events: eSnap.docs.map((d) => d.data() as VipMembershipEvent),
      offers: oSnap.empty ? createDefaultVipOffers() : oSnap.docs.map((d) => d.data() as VipOffer),
      campaigns: cSnap.empty ? createDefaultVipCampaigns() : cSnap.docs.map((d) => d.data() as VipCampaign),
      orders: ordSnap.docs.map((d) => d.data() as VipOrder),
      redemptions: redSnap.docs.map((d) => d.data() as VipRedemption),
      supportTickets: supSnap.docs.map((d) => d.data() as VipSupportTicket),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'vipMemberships');
  }
}

export async function adminSaveVipPlan(admin: UserPrivate, plan: VipPlan): Promise<void> {
  try {
    const clean = {
      ...plan,
      updatedAt: serverTimestamp(),
      createdAt: plan.createdAt || serverTimestamp(),
    };
    await setDoc(doc(db, 'vipPlans', plan.id), clean);
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'vip_plan_saved',
      targetType: 'vipPlan',
      targetId: plan.id,
      details: `Saved ${plan.name} (${plan.tier}, discount ${plan.productDiscountPct}%, status=${plan.status})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `vipPlans/${plan.id}`);
  }
}

export async function adminSaveVipSettings(admin: UserPrivate, settings: VipEligibilitySettings): Promise<void> {
  try {
    await setDoc(doc(db, 'vipSettings', 'global'), {
      ...settings,
      id: 'global',
      updatedBy: admin.uid,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'vip_settings_updated',
      targetType: 'vipSettings',
      targetId: 'global',
      details: `Updated VIP eligibility, grace=${settings.defaultGracePeriodDays}d, vipSellerFee=${settings.vipSellerCommissionRate}%`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'vipSettings/global');
  }
}

export async function adminSaveVipOffer(admin: UserPrivate, offer: VipOffer): Promise<void> {
  try {
    await setDoc(doc(db, 'vipOffers', offer.id), {
      ...offer,
      createdAt: offer.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'vip_offer_saved',
      targetType: 'vipOffer',
      targetId: offer.id,
      details: `Saved ${offer.offerType} "${offer.title}" (${offer.status})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `vipOffers/${offer.id}`);
  }
}

export async function adminDeleteVipOffer(admin: UserPrivate, offerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'vipOffers', offerId));
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'vip_offer_deleted',
      targetType: 'vipOffer',
      targetId: offerId,
      details: `Deleted VIP offer ${offerId}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `vipOffers/${offerId}`);
  }
}

export async function adminSaveVipCampaign(admin: UserPrivate, camp: VipCampaign): Promise<void> {
  try {
    await setDoc(doc(db, 'vipCampaigns', camp.id), {
      ...camp,
      createdAt: camp.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'vip_campaign_saved',
      targetType: 'vipCampaign',
      targetId: camp.id,
      details: `Saved VIP campaign "${camp.title}" (${camp.status})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `vipCampaigns/${camp.id}`);
  }
}

export async function adminUpdateAppVipConfig(
  admin: UserPrivate,
  app: AppEntry,
  config: {
    pricingType?: 'free' | 'paid' | 'token';
    priceUsd?: number;
    tokenPrice?: number;
    vipAccessTypes: VipProductAccessType[];
    vipPriceUsd?: number;
    vipDiscountPct?: number;
    vipTiers: VipTier[];
    vipTokenPrice?: number;
    earlyAccessStartAt?: string;
    earlyAccessTiers?: VipTier[];
    publicReleaseAt?: string;
    purchaseLimitPerUser?: number;
    vipCollection?: string;
    isVipBundle?: boolean;
    bundledAppIds?: string[];
  }
): Promise<void> {
  try {
    const rawPrice = Number(config.priceUsd ?? app.priceUsd ?? 0);
    const hasPositivePrice = Number.isFinite(rawPrice) && rawPrice > 0;
    const rawTokens = Number(config.tokenPrice ?? app.tokenPrice ?? 0);
    const hasPositiveTokens = Number.isFinite(rawTokens) && rawTokens > 0;
    const requestedType = config.pricingType ?? app.pricingType ?? 'free';
    const normalizedType =
      requestedType === 'token' && hasPositiveTokens
        ? 'token'
        : hasPositivePrice && requestedType !== 'free'
          ? 'paid'
          : 'free';
    const normalizedPriceUsd =
      normalizedType === 'paid'
        ? Math.max(0.000001, Math.min(999, Number(rawPrice.toFixed(6))))
        : 0;
    const normalizedTokenPrice =
      normalizedType === 'token'
        ? Math.max(1, Math.min(100000, Math.round(rawTokens)))
        : 0;

    await updateDoc(doc(db, 'apps', app.id), {
      pricingType: normalizedType,
      priceUsd: normalizedPriceUsd,
      tokenPrice: normalizedTokenPrice,
      vipAccessTypes: config.vipAccessTypes,
      vipPriceUsd: config.vipPriceUsd ?? 0,
      vipDiscountPct: config.vipDiscountPct ?? 0,
      vipTiers: config.vipTiers,
      vipTokenPrice: config.vipTokenPrice ?? 0,
      earlyAccessStartAt: config.earlyAccessStartAt || '',
      earlyAccessTiers: config.earlyAccessTiers || [],
      publicReleaseAt: config.publicReleaseAt || '',
      purchaseLimitPerUser: config.purchaseLimitPerUser ?? 0,
      vipCollection: config.vipCollection || '',
      isVipBundle: Boolean(config.isVipBundle),
      bundledAppIds: config.bundledAppIds || [],
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'vip_product_configured',
      targetType: 'app',
      targetId: app.id,
      details: `Configured VIP rules (${config.vipAccessTypes.join(', ')}) on ${app.title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `apps/${app.id}`);
  }
}

export async function adminManageMembership(params: {
  admin: UserPrivate;
  targetMembership: VipMembership;
  action: 'suspend' | 'restore' | 'extend_30d' | 'set_tier';
  tier?: VipTier;
  reason?: string;
}): Promise<void> {
  const { admin, targetMembership, action, tier, reason } = params;
  const nowMs = Date.now();
  const ref = doc(db, 'vipMemberships', targetMembership.uid);

  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  let eventType: VipMembershipEvent['eventType'] = 'activated';
  let summary = '';
  let nextStatus: VipMembershipStatus = targetMembership.status;

  if (action === 'suspend') {
    updates.status = 'suspended';
    updates.suspendedReason = reason || 'Suspended by administrator.';
    nextStatus = 'suspended';
    eventType = 'suspended';
    summary = `Suspended by admin: ${updates.suspendedReason}`;
  } else if (action === 'restore') {
    updates.status = 'active';
    updates.suspendedReason = '';
    if (targetMembership.expiresAtMs <= nowMs) {
      updates.expiresAtMs = nowMs + 30 * 86400_000;
      updates.graceEndsAtMs = nowMs + 33 * 86400_000;
    }
    nextStatus = 'active';
    eventType = 'restored';
    summary = 'Membership restored by administrator.';
  } else if (action === 'extend_30d') {
    const base = Math.max(nowMs, targetMembership.expiresAtMs);
    updates.expiresAtMs = base + 30 * 86400_000;
    updates.graceEndsAtMs = base + 33 * 86400_000;
    updates.status = 'active';
    nextStatus = 'active';
    eventType = 'renewed';
    summary = 'Extended membership by 30 days (Admin action).';
  } else if (action === 'set_tier' && tier) {
    updates.tier = tier;
    updates.planName = TIER_LABEL[tier];
    eventType = 'upgraded';
    summary = `Admin adjusted tier to ${TIER_LABEL[tier]}.`;
  }

  await updateDoc(ref, updates);

  const nextMembershipState: VipMembership = {
    ...targetMembership,
    status: nextStatus,
    tier: tier || targetMembership.tier,
    expiresAtMs:
      typeof updates.expiresAtMs === 'number' ? updates.expiresAtMs : targetMembership.expiresAtMs,
  };
  await syncPublicVipSellerBadge({
    uid: targetMembership.uid,
    membership: nextMembershipState,
  });

  await recordVipEvent({
    uid: targetMembership.uid,
    eventType,
    tier: tier || targetMembership.tier,
    status: nextStatus,
    summary,
    actorUid: admin.uid,
  });

  if (action === 'suspend' || action === 'restore') {
    await createNotification({
      recipientUid: targetMembership.uid,
      type: 'vip_suspension',
      title: action === 'suspend' ? 'VIP Membership Suspended' : 'VIP Membership Restored',
      message:
        action === 'suspend'
          ? `Your VIP access has been suspended: ${reason || 'Contact VIP support for details.'}`
          : 'Your VIP Membership privileges have been restored.',
    });
  }

  await writeAuditLog({
    actorUid: admin.uid,
    actorLabel: admin.email,
    action: `admin_vip_${action}`,
    targetType: 'vipMembership',
    targetId: targetMembership.uid,
    details: summary,
  });
}

export async function adminUpdateSupportTicket(
  admin: UserPrivate,
  ticket: VipSupportTicket,
  status: VipSupportTicket['status'],
  adminReply: string
): Promise<void> {
  await updateDoc(doc(db, 'vipSupport', ticket.id), {
    status,
    adminReply: adminReply.trim().slice(0, 1000),
    updatedAt: serverTimestamp(),
  });
  await writeAuditLog({
    actorUid: admin.uid,
    actorLabel: admin.email,
    action: 'vip_support_updated',
    targetType: 'vipSupport',
    targetId: ticket.id,
    details: `Marked ticket "${ticket.subject}" as ${status}`,
  });
}

export function isSellerAccount(user: UserPrivate | null, developers: DeveloperProfile[]): boolean {
  if (!user) return false;
  if (user.role === 'developer') return true;
  return developers.some((d) => d.ownerUid === user.uid && d.status === 'active');
}
