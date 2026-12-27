import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createSellerCheckoutIntent, verifySellerCheckoutPayment } from './api';
import { createNotification, writeAuditLog } from './marketplaceService';
import type {
  SellerPlan,
  SellerSubscription,
  SellerSubscriptionStatus,
  UserPrivate,
} from '../types/marketplace';

export const SELLER_PLANS: SellerPlan[] = [
  {
    id: 'seller-monthly',
    name: 'Seller Monthly',
    billingMonths: 1,
    priceUsd: 9.99,
    currency: 'USD',
    description: 'Flexible monthly publisher license to open your studio and publish apps.',
    features: [
      'Full Developer Portal & Studio profile',
      'Upload & verify signed APK packages',
      'Publish Free, Paid (USD), or Token apps',
      'Download analytics & sales ledger',
    ],
  },
  {
    id: 'seller-quarterly',
    name: 'Seller Quarterly',
    billingMonths: 3,
    priceUsd: 24.99,
    currency: 'USD',
    badge: 'Save 17%',
    description: 'Ideal for active indie studios shipping regular updates.',
    features: [
      'Everything in Seller Monthly',
      '3 months uninterrupted publishing access',
      'Version changelog & release management',
      'Eligible for VIP Seller fee reductions',
    ],
  },
  {
    id: 'seller-annual',
    name: 'Seller Annual',
    billingMonths: 12,
    priceUsd: 79.99,
    currency: 'USD',
    badge: 'Best Value',
    description: 'Full-year commercial publisher license for established studios.',
    features: [
      'Everything in Seller Quarterly',
      '33% savings compared to monthly billing',
      'Priority review queue tag on submissions',
      'Full revenue & commission export history',
    ],
  },
];

export const SELLER_TERMS_TEXT = [
  '1. Seller Subscription grants access to the Vortex Premium Market Developer Portal and APK publishing tools for the paid billing period.',
  '2. All submitted Android packages must be owned or legally licensed by the publisher and pass SHA-256 integrity checks and administrator review.',
  '3. Standard Seller commission is 20% platform fee / 80% seller payout (reduced to 10% platform fee when paired with an active VIP Membership).',
  '4. Cancelling auto-renewal stops future charges while keeping Developer Portal access active until the current paid period expires.',
  '5. Vortex reserves the right to suspend accounts distributing unauthorized, malicious, or deceptive software.',
].join('\n\n');

export function isSellerSubscriptionActive(
  sub?: SellerSubscription | null,
  nowMs = Date.now()
): boolean {
  if (!sub) return false;
  if (sub.status === 'suspended' || sub.status === 'expired') return false;
  if (sub.status !== 'active' && sub.status !== 'cancelled') return false;
  return Number(sub.expiresAtMs || 0) > nowMs;
}

export function getSellerSubscriptionDaysLeft(
  sub?: SellerSubscription | null,
  nowMs = Date.now()
): number {
  if (!sub) return 0;
  const diff = Number(sub.expiresAtMs || 0) - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 86400_000);
}

export async function fetchSellerPlans(): Promise<SellerPlan[]> {
  try {
    const snap = await getDocs(query(collection(db, 'sellerPlans'), limit(20)));
    if (snap.empty) return SELLER_PLANS;
    const byId = new Map<string, SellerPlan>();
    for (const def of SELLER_PLANS) byId.set(def.id, { ...def, active: true });
    for (const d of snap.docs) {
      const data = d.data() as SellerPlan;
      if (data && data.id) {
        byId.set(data.id, {
          ...data,
          priceUsd: Math.max(0, Math.min(5000, Number(data.priceUsd ?? 0))),
          billingMonths: Math.max(1, Math.min(36, Math.round(Number(data.billingMonths ?? 1)))),
          features: Array.isArray(data.features) ? data.features : [],
          active: data.active !== false,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => a.billingMonths - b.billingMonths);
  } catch {
    return SELLER_PLANS;
  }
}

export async function adminSaveSellerPlan(admin: UserPrivate, plan: SellerPlan): Promise<void> {
  try {
    const cleanId = plan.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const cleanPrice = Number(Math.max(0, Math.min(5000, Number(plan.priceUsd) || 0)).toFixed(4));
    const cleanMonths = Math.max(1, Math.min(36, Math.round(Number(plan.billingMonths) || 1)));
    const cleanFeatures = (plan.features || [])
      .map((f) => String(f).trim())
      .filter(Boolean)
      .slice(0, 20);
    const payload: Record<string, unknown> = {
      id: cleanId,
      name: String(plan.name || 'Seller Plan').trim().slice(0, 80),
      billingMonths: cleanMonths,
      priceUsd: cleanPrice,
      currency: String(plan.currency || 'USD').trim().slice(0, 10) || 'USD',
      description: String(plan.description || 'Seller publisher subscription plan.').trim().slice(0, 500),
      features: cleanFeatures.length > 0 ? cleanFeatures : ['Developer Portal access'],
      active: plan.active !== false,
      createdAt: plan.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (plan.badge && plan.badge.trim()) {
      payload.badge = plan.badge.trim().slice(0, 40);
    }
    await setDoc(doc(db, 'sellerPlans', cleanId), payload);
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'seller_plan_saved',
      targetType: 'sellerPlan',
      targetId: cleanId,
      details: `Saved ${String(payload.name)} ($${cleanPrice.toFixed(2)} ${String(payload.currency)}, ${cleanMonths}mo, active=${String(payload.active)})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sellerPlans/${plan.id}`);
  }
}

export async function fetchSellerSubscription(uid: string): Promise<SellerSubscription | null> {
  try {
    const snap = await getDoc(doc(db, 'sellerSubscriptions', uid));
    if (!snap.exists()) return null;
    return snap.data() as SellerSubscription;
  } catch {
    return null;
  }
}

export async function completeSellerSubscriptionPurchase(params: {
  user: UserPrivate;
  planId: string;
  provider: string;
  termsAccepted: boolean;
  currentSubscription: SellerSubscription | null;
  simulateFailure?: boolean;
  paymentTxId?: string;
  paymentRef?: string;
  paymentMode?: 'live' | 'sandbox';
}): Promise<{ ok: boolean; message: string; subscription?: SellerSubscription }> {
  const {
    user,
    planId,
    provider,
    termsAccepted,
    currentSubscription,
    simulateFailure,
    paymentTxId,
    paymentRef,
    paymentMode,
  } = params;
  const idempotencyKey = `seller-${user.uid}-${planId}-${Date.now()}`;

  try {
    const intent = await createSellerCheckoutIntent({
      planId,
      provider,
      termsAccepted,
      idempotencyKey,
      currentExpiresAtMs:
        currentSubscription && currentSubscription.expiresAtMs > Date.now()
          ? currentSubscription.expiresAtMs
          : undefined,
    });

    const verified = await verifySellerCheckoutPayment({
      intentToken: intent.intentToken,
      simulateFailure,
      paymentTxId,
      paymentRef,
      paymentMode,
    });

    if (!verified.verified || verified.status === 'payment_failed' || !verified.verificationProof) {
      return {
        ok: false,
        message:
          verified.failureReason ||
          'Payment declined. Seller Subscription was NOT activated.',
      };
    }

    const nextSub: SellerSubscription = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      planId: verified.planId || intent.planId,
      planName: verified.planName || intent.planName,
      billingMonths: verified.billingMonths || intent.billingMonths,
      pricePaid: Number(verified.amount ?? intent.amount),
      currency: verified.currency || intent.currency,
      provider: verified.provider || provider,
      status: 'active',
      autoRenew: true,
      activatedAtMs: verified.activatedAtMs || intent.activatedAtMs,
      expiresAtMs: verified.expiresAtMs || intent.expiresAtMs,
      verificationProof: verified.verificationProof,
      lastPaymentId: verified.paymentId,
    };

    const ref = doc(db, 'sellerSubscriptions', user.uid);
    const existingSubSnap = currentSubscription
      ? { exists: () => true }
      : await getDoc(ref).catch(() => null);

    if (existingSubSnap?.exists()) {
      await updateDoc(ref, {
        ...nextSub,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...nextSub,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await createNotification({
      recipientUid: user.uid,
      type: 'account',
      title: 'Seller Subscription Active',
      message: `${nextSub.planName} is active until ${new Date(nextSub.expiresAtMs).toLocaleDateString()}. The Developer Portal is now unlocked.`,
    });

    await writeAuditLog({
      actorUid: user.uid,
      actorLabel: user.email,
      action: currentSubscription ? 'seller_subscription_renewed' : 'seller_subscription_activated',
      targetType: 'sellerSubscription',
      targetId: user.uid,
      details: `${nextSub.planName} ($${nextSub.pricePaid.toFixed(2)} ${nextSub.currency}) via ${nextSub.provider}`,
    });

    return {
      ok: true,
      message: `${nextSub.planName} is active! Developer Portal unlocked.`,
      subscription: { ...nextSub, createdAt: new Date(), updatedAt: new Date() },
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to activate Seller Subscription.',
    };
  }
}

export async function toggleSellerAutoRenewOrCancel(params: {
  subscription: SellerSubscription;
  action: 'cancel' | 'enable_autorenew' | 'disable_autorenew';
}): Promise<SellerSubscription> {
  const { subscription, action } = params;
  const updates =
    action === 'cancel'
      ? {
          autoRenew: false,
          status: 'cancelled' as SellerSubscriptionStatus,
          cancelledAtMs: Date.now(),
        }
      : { autoRenew: action === 'enable_autorenew' };

  await updateDoc(doc(db, 'sellerSubscriptions', subscription.uid), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
  return { ...subscription, ...updates };
}

// ================== ADMIN CONSOLE SELLER SUBSCRIPTION MANAGEMENT ==================

export async function adminFetchAllSellerSubscriptions(): Promise<SellerSubscription[]> {
  try {
    const snap = await getDocs(query(collection(db, 'sellerSubscriptions'), limit(150)));
    return snap.docs.map((d) => d.data() as SellerSubscription);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellerSubscriptions');
  }
}

export async function adminUpdateSellerSubscription(params: {
  admin: UserPrivate;
  sub: SellerSubscription;
  action: 'suspend' | 'restore' | 'extend_30d';
  reason?: string;
}): Promise<void> {
  const { admin, sub, action, reason } = params;
  const nowMs = Date.now();
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (action === 'suspend') {
    updates.status = 'suspended';
    updates.suspendedReason = (reason || 'Suspended by administrator.').slice(0, 300);
  } else if (action === 'restore') {
    updates.status = 'active';
    updates.suspendedReason = '';
    if (sub.expiresAtMs <= nowMs) {
      updates.expiresAtMs = nowMs + 30 * 86400_000;
    }
  } else if (action === 'extend_30d') {
    const base = Math.max(nowMs, sub.expiresAtMs);
    updates.expiresAtMs = base + 30 * 86400_000;
    updates.status = 'active';
  }

  await updateDoc(doc(db, 'sellerSubscriptions', sub.uid), updates);
  await writeAuditLog({
    actorUid: admin.uid,
    actorLabel: admin.email,
    action: `admin_seller_sub_${action}`,
    targetType: 'sellerSubscription',
    targetId: sub.uid,
    details: `${action} on seller subscription for ${sub.email}`,
  });
}
