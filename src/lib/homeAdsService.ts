import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { slugifyId } from './format';
import { createNotification } from './marketplaceService';
import type { HomeAd } from '../types/marketplace';

const COLLECTION = 'homeAds';

export async function fetchActiveHomeAds(): Promise<HomeAd[]> {
  try {
    const q = query(
      collection(db, COLLECTION),
      where('active', '==', true),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as HomeAd)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  } catch {
    return [];
  }
}

export function subscribeActiveHomeAds(
  onUpdate: (ads: HomeAd[]) => void
): () => void {
  try {
    const q = query(
      collection(db, COLLECTION),
      where('active', '==', true),
      limit(20)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as HomeAd)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        onUpdate(list);
      },
      (err) => {
        console.warn('Live home ads listener warning:', err.message);
      }
    );
  } catch {
    return () => {};
  }
}

export async function adminFetchAllHomeAds(): Promise<HomeAd[]> {
  try {
    const q = query(collection(db, COLLECTION), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as HomeAd)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COLLECTION);
    throw err;
  }
}

export async function adminSaveHomeAd(input: {
  id?: string;
  title: string;
  description: string;
  badge?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  order: number;
  active: boolean;
  existingCreatedAt?: unknown;
}): Promise<string> {
  const cleanTitle = input.title.trim().slice(0, 100);
  const cleanDesc = input.description.trim().slice(0, 400);
  if (cleanTitle.length < 2) {
    throw new Error('Title must be at least 2 characters.');
  }
  if (cleanDesc.length < 5) {
    throw new Error('Description must be at least 5 characters.');
  }

  const cleanBadge = (input.badge || '').trim().slice(0, 30);
  const cleanImageUrl = (input.imageUrl || '').trim().slice(0, 500);
  const cleanCtaLabel = (input.ctaLabel || '').trim().slice(0, 40);
  const cleanCtaUrl = (input.ctaUrl || '').trim().slice(0, 500);
  const cleanOrder = Math.max(0, Math.min(10000, Math.round(Number(input.order) || 0)));

  if (
    cleanImageUrl &&
    !/^(https?:\/\/|\/src\/assets\/|\/api\/assets\/)/.test(cleanImageUrl)
  ) {
    throw new Error('Image URL must start with https://, http://, or a valid asset path.');
  }
  if (cleanCtaUrl && !/^(https?:\/\/|\/(?!\/))/.test(cleanCtaUrl)) {
    throw new Error('Action link must start with https://, http://, or / (e.g. /vip).');
  }

  const adId =
    input.id && /^[a-zA-Z0-9_-]{1,128}$/.test(input.id)
      ? input.id
      : `${slugifyId(cleanTitle).slice(0, 40) || 'ad'}-${Date.now().toString(36)}`;

  const payload: Record<string, unknown> = {
    id: adId,
    title: cleanTitle,
    description: cleanDesc,
    order: cleanOrder,
    active: Boolean(input.active),
    updatedAt: serverTimestamp(),
  };
  if (cleanBadge) payload.badge = cleanBadge;
  if (cleanImageUrl) payload.imageUrl = cleanImageUrl;
  if (cleanCtaLabel) payload.ctaLabel = cleanCtaLabel;
  if (cleanCtaUrl) payload.ctaUrl = cleanCtaUrl;

  const ref = doc(db, COLLECTION, adId);
  try {
    if (input.id && input.existingCreatedAt) {
      await updateDoc(ref, {
        ...payload,
        badge: cleanBadge,
        imageUrl: cleanImageUrl,
        ctaLabel: cleanCtaLabel,
        ctaUrl: cleanCtaUrl,
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
      if (input.active) {
        await createNotification({
          recipientUid: 'broadcast',
          type: 'announcement',
          title: cleanTitle,
          message: cleanDesc,
        });
      }
    }
    return adId;
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `${COLLECTION}/${adId}`);
    throw err;
  }
}

export async function adminToggleHomeAdActive(ad: HomeAd, active: boolean): Promise<void> {
  const ref = doc(db, COLLECTION, ad.id);
  try {
    await updateDoc(ref, {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COLLECTION}/${ad.id}`);
    throw err;
  }
}

export async function adminDeleteHomeAd(adId: string): Promise<void> {
  const ref = doc(db, COLLECTION, adId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COLLECTION}/${adId}`);
    throw err;
  }
}
