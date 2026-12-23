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
import { db } from './firebase';
import { writeAuditLog } from './marketplaceService';
import { isAdminAccount } from './vipEngine';
import type { SellerSubscription, UserPrivate, VipMembership } from '../types/marketplace';

export interface AutoEndResult {
  vipEnded: number;
  sellerEnded: number;
  totalEnded: number;
  remindersSent: number;
  checkedAtMs: number;
}

const THREE_DAYS_MS = 3 * 86400_000;

async function sendDeduplicatedNotification(params: {
  id: string;
  recipientUid: string;
  type: 'vip_expiry_warning' | 'vip_expired' | 'account';
  title: string;
  message: string;
}): Promise<boolean> {
  const safeId = params.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  try {
    const ref = doc(db, 'notifications', safeId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return false;
    }
    await setDoc(ref, {
      id: safeId,
      recipientUid: params.recipientUid,
      type: params.type,
      title: params.title.slice(0, 100),
      message: params.message.slice(0, 500),
      read: false,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function runAutoEndExpiredSubscriptions(
  admin: UserPrivate
): Promise<AutoEndResult> {
  const nowMs = Date.now();
  let vipEnded = 0;
  let sellerEnded = 0;
  let remindersSent = 0;

  const [vipSnap, sellerSnap] = await Promise.all([
    getDocs(query(collection(db, 'vipMemberships'), limit(200))),
    getDocs(query(collection(db, 'sellerSubscriptions'), limit(200))),
  ]);

  for (const d of vipSnap.docs) {
    const m = d.data() as VipMembership;
    if (!m || d.id === admin.uid || isAdminAccount({ email: m.email })) {
      continue;
    }
    if (
      m.status !== 'active' &&
      m.status !== 'expiring_soon' &&
      m.status !== 'renewal_pending' &&
      m.status !== 'cancelled'
    ) {
      continue;
    }
    const deadlineMs = Math.max(Number(m.expiresAtMs || 0), Number(m.graceEndsAtMs || 0));
    if (deadlineMs <= 0) continue;

    const remainingMs = deadlineMs - nowMs;
    const cycleStamp = Math.floor(deadlineMs / 86400_000);

    if (remainingMs <= 0) {
      await updateDoc(doc(db, 'vipMemberships', d.id), {
        status: 'expired',
        autoRenew: false,
        updatedAt: serverTimestamp(),
      });
      vipEnded += 1;
      const sent = await sendDeduplicatedNotification({
        id: `vip_expired_${d.id}_${cycleStamp}`,
        recipientUid: d.id,
        type: 'vip_expired',
        title: 'VIP Membership Expired',
        message: `Your ${m.planName || 'VIP'} plan has ended. Renew anytime to restore VIP access, discounts, and early releases.`,
      });
      if (sent) remindersSent += 1;
    } else if (remainingMs <= THREE_DAYS_MS) {
      const daysLeft = Math.max(1, Math.ceil(remainingMs / 86400_000));
      const sent = await sendDeduplicatedNotification({
        id: `vip_warn3d_${d.id}_${cycleStamp}`,
        recipientUid: d.id,
        type: 'vip_expiry_warning',
        title: `VIP Plan Ends in ${daysLeft} Day${daysLeft === 1 ? '' : 's'}`,
        message: `Your ${m.planName || 'VIP'} membership expires on ${new Date(deadlineMs).toLocaleDateString()}. Renew now to keep uninterrupted access.`,
      });
      if (sent) remindersSent += 1;
    }
  }

  for (const d of sellerSnap.docs) {
    const s = d.data() as SellerSubscription;
    if (!s || d.id === admin.uid || isAdminAccount({ email: (s as unknown as { email?: string }).email })) {
      continue;
    }
    if (s.status !== 'active' && s.status !== 'cancelled') {
      continue;
    }
    const deadlineMs = Number(s.expiresAtMs || 0);
    if (deadlineMs <= 0) continue;

    const remainingMs = deadlineMs - nowMs;
    const cycleStamp = Math.floor(deadlineMs / 86400_000);

    if (remainingMs <= 0) {
      await updateDoc(doc(db, 'sellerSubscriptions', d.id), {
        status: 'expired',
        autoRenew: false,
        updatedAt: serverTimestamp(),
      });
      sellerEnded += 1;
      const sent = await sendDeduplicatedNotification({
        id: `seller_expired_${d.id}_${cycleStamp}`,
        recipientUid: d.id,
        type: 'account',
        title: 'Seller Subscription Expired',
        message: `Your Seller subscription has ended. Renew in the Developer Portal to keep publishing and managing listings.`,
      });
      if (sent) remindersSent += 1;
    } else if (remainingMs <= THREE_DAYS_MS) {
      const daysLeft = Math.max(1, Math.ceil(remainingMs / 86400_000));
      const sent = await sendDeduplicatedNotification({
        id: `seller_warn3d_${d.id}_${cycleStamp}`,
        recipientUid: d.id,
        type: 'account',
        title: `Seller Plan Ends in ${daysLeft} Day${daysLeft === 1 ? '' : 's'}`,
        message: `Your Seller subscription expires on ${new Date(deadlineMs).toLocaleDateString()}. Renew early to avoid losing publishing access.`,
      });
      if (sent) remindersSent += 1;
    }
  }

  const totalEnded = vipEnded + sellerEnded;
  if (totalEnded > 0 || remindersSent > 0) {
    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: 'auto_end_expired_subscriptions',
      targetType: 'platformSettings',
      targetId: 'global',
      details: `Auto-ended ${vipEnded} VIP and ${sellerEnded} Seller subscription(s); sent ${remindersSent} notification(s).`,
    }).catch(() => {});
  }

  return {
    vipEnded,
    sellerEnded,
    totalEnded,
    remindersSent,
    checkedAtMs: nowMs,
  };
}
