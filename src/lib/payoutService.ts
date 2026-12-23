import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { sendNotificationEmail } from './api';
import { createNotification, writeAuditLog } from './marketplaceService';
import type { SellerPayout, PayoutMethod, PayoutStatus, UserPrivate } from '../types/marketplace';

export const USD_TO_TZS_RATE = 2650;
export const PAYOUT_ESCROW_HOLD_MS = 24 * 60 * 60 * 1000;

export async function requestSellerPayout(params: {
  sellerUid: string;
  sellerName: string;
  sellerEmail: string;
  amountUsd: number;
  payoutMethod: PayoutMethod;
  phoneNumber?: string;
  accountNumber?: string;
  accountName?: string;
  bankName?: string;
}): Promise<SellerPayout> {
  const payoutId = `payout-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const cleanAmountUsd = Math.round(Number(params.amountUsd || 0) * 100) / 100;
  const amountTzs = Math.round(cleanAmountUsd * USD_TO_TZS_RATE);

  // Authoritative check against user's live Firestore document so stale state never misfires
  let isAutoEnabled = false;
  try {
    const userSnap = await getDoc(doc(db, 'users', params.sellerUid));
    if (userSnap.exists()) {
      isAutoEnabled = Boolean((userSnap.data() as UserPrivate).autoPayoutEnabled);
    }
  } catch {
    isAutoEnabled = false;
  }

  const autoRef = isAutoEnabled ? `AUTO-${payoutId.slice(-8).toUpperCase()}` : '';
  const payload: Record<string, unknown> = {
    id: payoutId,
    sellerUid: params.sellerUid,
    sellerName: params.sellerName.slice(0, 120),
    sellerEmail: params.sellerEmail.slice(0, 200),
    amountUsd: cleanAmountUsd,
    amountTzs,
    exchangeRate: USD_TO_TZS_RATE,
    payoutMethod: params.payoutMethod,
    phoneNumber: (params.phoneNumber || '').slice(0, 40),
    accountNumber: (params.accountNumber || '').slice(0, 60),
    accountName: (params.accountName || '').slice(0, 120),
    bankName: (params.bankName || '').slice(0, 80),
    status: isAutoEnabled ? 'completed' : 'pending',
    autoApproved: isAutoEnabled,
    transactionRef: autoRef,
    createdAt: serverTimestamp(),
    ...(isAutoEnabled ? { processedAt: serverTimestamp() } : {}),
  };

  try {
    await setDoc(doc(db, 'sellerPayouts', payoutId), payload);

    const dest = params.phoneNumber || params.accountNumber || params.payoutMethod.toUpperCase();
    await createNotification({
      recipientUid: params.sellerUid,
      type: 'payout_update',
      title: isAutoEnabled
        ? `Auto-Payout Disbursed: $${cleanAmountUsd.toFixed(2)}`
        : `Payout Request Submitted: $${cleanAmountUsd.toFixed(2)}`,
      message: isAutoEnabled
        ? `Auto-Payout approved ($${cleanAmountUsd.toFixed(2)} / ${amountTzs.toLocaleString()} TZS) to ${dest}. Ref: ${autoRef}.`
        : `Your withdrawal of $${cleanAmountUsd.toFixed(2)} (${amountTzs.toLocaleString()} TZS) to ${dest} is waiting for Admin approval.`,
    }).catch(() => {});

    if (params.sellerEmail && isAutoEnabled) {
      void sendNotificationEmail({
        recipientEmail: params.sellerEmail,
        subject: `Auto-Payout Completed ($${cleanAmountUsd.toFixed(2)}) — Vortex Market`,
        title: 'Your Seller Earnings Have Been Disbursed',
        message: `Your automatic payout of $${cleanAmountUsd.toFixed(2)} USD (${amountTzs.toLocaleString()} TZS) via ${params.payoutMethod.toUpperCase()} to ${dest} has been processed. Reference: ${autoRef}.`,
      }).catch(() => {});
    }

    await writeAuditLog({
      actorUid: params.sellerUid,
      actorLabel: params.sellerEmail,
      action: isAutoEnabled ? 'seller_payout_auto_approved' : 'seller_payout_requested',
      targetType: 'sellerPayout',
      targetId: payoutId,
      details: `${isAutoEnabled ? 'Auto-disbursed' : 'Requested'} $${cleanAmountUsd.toFixed(2)} (${amountTzs.toLocaleString()} TZS) via ${params.payoutMethod} -> ${dest}`,
    }).catch(() => {});

    return {
      ...(payload as unknown as SellerPayout),
      createdAt: new Date(),
      ...(isAutoEnabled ? { processedAt: new Date() } : {}),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sellerPayouts/${payoutId}`);
    throw err;
  }
}

export function subscribeToSellerPayouts(
  sellerUid: string,
  onUpdate: (payouts: SellerPayout[]) => void
): () => void {
  const q = query(
    collection(db, 'sellerPayouts'),
    where('sellerUid', '==', sellerUid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as SellerPayout);
      list.sort((a, b) => {
        const timeA = (a.createdAt as any)?.toMillis?.() || 0;
        const timeB = (b.createdAt as any)?.toMillis?.() || 0;
        return timeB - timeA;
      });
      onUpdate(list);
    },
    (err) => {
      console.warn('Failed to listen to seller payouts:', err);
      onUpdate([]);
    }
  );
}

export async function adminFetchAllPayouts(): Promise<SellerPayout[]> {
  try {
    const snap = await getDocs(collection(db, 'sellerPayouts'));
    const list = snap.docs.map((d) => d.data() as SellerPayout);
    list.sort((a, b) => {
      const timeA = (a.createdAt as any)?.toMillis?.() || 0;
      const timeB = (b.createdAt as any)?.toMillis?.() || 0;
      return timeB - timeA;
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellerPayouts');
    return [];
  }
}

export async function adminUpdatePayoutStatus(params: {
  admin: UserPrivate;
  payout: SellerPayout;
  status: PayoutStatus;
  notes?: { rejectionReason?: string; transactionRef?: string };
}): Promise<void> {
  const { admin, payout, status, notes } = params;
  const cleanRef = (notes?.transactionRef || '').trim().slice(0, 120);
  const cleanReject = (notes?.rejectionReason || '').trim().slice(0, 500);
  try {
    await updateDoc(doc(db, 'sellerPayouts', payout.id), {
      status,
      ...(cleanReject ? { rejectionReason: cleanReject } : {}),
      ...(cleanRef ? { transactionRef: cleanRef } : {}),
      processedAt: serverTimestamp(),
    });

    const dest = payout.phoneNumber || payout.accountNumber || payout.payoutMethod.toUpperCase();
    const statusLabel =
      status === 'completed'
        ? 'Approved & Disbursed'
        : status === 'processing'
          ? 'Processing Transfer'
          : status === 'rejected'
            ? 'Declined'
            : 'Pending Review';

    await createNotification({
      recipientUid: payout.sellerUid,
      type: 'payout_update',
      title: `Payout ${statusLabel}: $${payout.amountUsd.toFixed(2)}`,
      message:
        status === 'completed'
          ? `Your $${payout.amountUsd.toFixed(2)} (${payout.amountTzs.toLocaleString()} TZS) payout to ${dest} has been sent.${cleanRef ? ` Ref: ${cleanRef}` : ''}`
          : status === 'rejected'
            ? `Your $${payout.amountUsd.toFixed(2)} payout request was declined. Reason: ${cleanReject || 'Contact support for details.'}`
            : `Your $${payout.amountUsd.toFixed(2)} payout to ${dest} is now ${status}.`,
    }).catch(() => {});

    if (payout.sellerEmail && (status === 'completed' || status === 'rejected')) {
      void sendNotificationEmail({
        recipientEmail: payout.sellerEmail,
        subject: `Payout ${statusLabel} ($${payout.amountUsd.toFixed(2)}) — Vortex Market`,
        title: `Seller Payout Update: ${statusLabel}`,
        message:
          status === 'completed'
            ? `Admin approved and dispatched $${payout.amountUsd.toFixed(2)} (${payout.amountTzs.toLocaleString()} TZS) via ${payout.payoutMethod.toUpperCase()} to ${dest}.${cleanRef ? ` Transaction Ref: ${cleanRef}.` : ''}`
            : `Your payout request of $${payout.amountUsd.toFixed(2)} was declined. ${cleanReject || ''}`,
      }).catch(() => {});
    }

    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: `admin_payout_${status}`,
      targetType: 'sellerPayout',
      targetId: payout.id,
      details: `Marked ${payout.sellerName} payout ($${payout.amountUsd.toFixed(2)}) as ${status}${cleanRef ? ` ref=${cleanRef}` : ''}${cleanReject ? ` reason=${cleanReject}` : ''}`,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sellerPayouts/${payout.id}`);
    throw err;
  }
}

export async function adminToggleSellerAutoPayout(
  admin: UserPrivate,
  seller: UserPrivate,
  enabled: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', seller.uid), {
      autoPayoutEnabled: enabled,
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      recipientUid: seller.uid,
      type: 'payout_update',
      title: enabled ? 'Auto-Payout Enabled on Your Account' : 'Payout Mode Set to Admin Approval',
      message: enabled
        ? 'Admin has enabled Auto-Payout for your Seller account. Matured earnings can now be withdrawn automatically to your registered number.'
        : 'Your Seller payouts now require Admin verification before funds are disbursed.',
    }).catch(() => {});

    if (seller.email) {
      void sendNotificationEmail({
        recipientEmail: seller.email,
        subject: enabled
          ? 'Auto-Payout Enabled — Vortex Seller Portal'
          : 'Payout Mode Updated — Vortex Seller Portal',
        title: enabled ? 'Auto-Payout Activated' : 'Admin Approval Required for Payouts',
        message: enabled
          ? 'Administrator has allowed Auto-Payout on your Seller account. Eligible earnings after 24h escrow will disburse automatically.'
          : 'Administrator switched your Seller account to Admin Approval mode for payout reviews.',
      }).catch(() => {});
    }

    await writeAuditLog({
      actorUid: admin.uid,
      actorLabel: admin.email,
      action: enabled ? 'admin_enable_auto_payout' : 'admin_disable_auto_payout',
      targetType: 'user',
      targetId: seller.uid,
      details: `${enabled ? 'Allowed Auto-Payout' : 'Set Wait Admin Approval'} for seller ${seller.displayName || seller.email}`,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${seller.uid}`);
    throw err;
  }
}

