import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ACHIEVEMENTS, clearPendingReferral, getReferralCode } from './rewards';
import { requestUnlockProof } from './api';
import type { AppPricingType, UnlockedAppRecord, UserRewardsSummary } from '../types/marketplace';

export async function ensureUserRewards(uid: string): Promise<UserRewardsSummary> {
  const ref = doc(db, 'users', uid, 'rewards', 'summary');
  const code = getReferralCode(uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserRewardsSummary;
      // Ensure referral lookup doc exists for older accounts
      const refDoc = doc(db, 'referrals', data.referralCode || code);
      const refSnap = await getDoc(refDoc).catch(() => null);
      if (refSnap && !refSnap.exists()) {
        await setDoc(refDoc, {
          code: data.referralCode || code,
          ownerUid: uid,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      return data;
    }

    const fresh: UserRewardsSummary = {
      uid,
      tokenBalance: 0,
      totalEarned: 0,
      totalSpent: 0,
      referralCode: code,
      referralCount: 0,
      referredByCode: '',
      claimedAchievements: [],
    };

    await setDoc(ref, {
      ...fresh,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'referrals', code), {
      code,
      ownerUid: uid,
      createdAt: serverTimestamp(),
    }).catch(() => {});

    return fresh;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/rewards/summary`);
  }
}

export async function fetchUnlockedApps(uid: string): Promise<UnlockedAppRecord[]> {
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'unlockedApps'));
    return snap.docs.map((d) => d.data() as UnlockedAppRecord);
  } catch {
    return [];
  }
}

export async function countUserReviews(appIds: string[], uid: string): Promise<number> {
  // Check up to 16 apps efficiently via parallel direct getDoc (zero collectionGroup index needed)
  const slice = appIds.slice(0, 16);
  const results = await Promise.all(
    slice.map((id) => getDoc(doc(db, 'apps', id, 'reviews', uid)).catch(() => null))
  );
  return results.filter((s) => s && s.exists()).length;
}

export async function claimAchievementTokens(params: {
  uid: string;
  achievementId: string;
  current: UserRewardsSummary;
}): Promise<UserRewardsSummary> {
  const def = ACHIEVEMENTS.find((a) => a.id === params.achievementId);
  if (!def) return params.current;
  if (params.current.claimedAchievements.includes(def.id)) {
    return params.current;
  }

  const nextClaimed = [...params.current.claimedAchievements, def.id];
  const ref = doc(db, 'users', params.uid, 'rewards', 'summary');
  try {
    await updateDoc(ref, {
      tokenBalance: params.current.tokenBalance + def.rewardTokens,
      totalEarned: params.current.totalEarned + def.rewardTokens,
      claimedAchievements: nextClaimed,
      updatedAt: serverTimestamp(),
    });
    return {
      ...params.current,
      tokenBalance: params.current.tokenBalance + def.rewardTokens,
      totalEarned: params.current.totalEarned + def.rewardTokens,
      claimedAchievements: nextClaimed,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}/rewards/summary`);
  }
}

export async function redeemReferralCode(params: {
  uid: string;
  code: string;
  current: UserRewardsSummary;
}): Promise<{ ok: boolean; message: string; updated?: UserRewardsSummary }> {
  const cleanCode = params.code.trim().toUpperCase();
  if (!/^VTX-[A-Z0-9]{4,12}$/.test(cleanCode)) {
    return { ok: false, message: 'Enter a valid Vortex referral code (e.g. VTX-ABCD12).' };
  }
  if (params.current.referredByCode) {
    return { ok: false, message: 'You have already redeemed a referral code.' };
  }
  if (cleanCode === params.current.referralCode) {
    return { ok: false, message: 'You cannot redeem your own referral code.' };
  }

  try {
    const refDoc = await getDoc(doc(db, 'referrals', cleanCode));
    if (!refDoc.exists()) {
      return { ok: false, message: 'Referral code not found. Double check and try again.' };
    }
    const ownerUid = String(refDoc.data().ownerUid || '');
    if (!ownerUid || ownerUid === params.uid) {
      return { ok: false, message: 'You cannot redeem your own referral code.' };
    }

    const bonus = 25;
    await updateDoc(doc(db, 'users', params.uid, 'rewards', 'summary'), {
      tokenBalance: params.current.tokenBalance + bonus,
      totalEarned: params.current.totalEarned + bonus,
      referredByCode: cleanCode,
      updatedAt: serverTimestamp(),
    });

    // Credit referrer invite counter + bonus (+1 referralCount so their achievement unlocks too)
    await updateDoc(doc(db, 'users', ownerUid, 'rewards', 'summary'), {
      referralCount: increment(1),
      tokenBalance: increment(30),
      totalEarned: increment(30),
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // If referrer doc is strictly locked in future rules, keep graceful
    });

    clearPendingReferral();

    return {
      ok: true,
      message: `Code applied! You earned +${bonus} Tokens and credited your friend.`,
      updated: {
        ...params.current,
        tokenBalance: params.current.tokenBalance + bonus,
        totalEarned: params.current.totalEarned + bonus,
        referredByCode: cleanCode,
      },
    };
  } catch (err) {
    console.error('Redeem referral failed:', err);
    return { ok: false, message: 'Could not redeem code right now. Please try again.' };
  }
}

export async function unlockAppWithTokens(params: {
  uid: string;
  appId: string;
  tokenCost: number;
  current: UserRewardsSummary;
}): Promise<{ ok: boolean; message: string; updated?: UserRewardsSummary; unlockProof?: string }> {
  const cost = Math.max(1, Math.round(params.tokenCost));

  try {
    const rewardsRef = doc(db, 'users', params.uid, 'rewards', 'summary');
    const unlockRef = doc(db, 'users', params.uid, 'unlockedApps', params.appId);

    const txResult = await runTransaction(db, async (tx) => {
      const [rewardsSnap, unlockSnap] = await Promise.all([tx.get(rewardsRef), tx.get(unlockRef)]);
      if (unlockSnap.exists()) {
        const existingRewards = rewardsSnap.exists()
          ? (rewardsSnap.data() as UserRewardsSummary)
          : params.current;
        return { alreadyUnlocked: true, nextRewards: existingRewards };
      }
      if (!rewardsSnap.exists()) {
        throw new Error('Rewards wallet not initialized.');
      }
      const liveRewards = rewardsSnap.data() as UserRewardsSummary;
      const liveBalance = Number(liveRewards.tokenBalance || 0);
      if (liveBalance < cost) {
        throw new Error(`INSUFFICIENT:${cost - liveBalance}`);
      }

      const nextBalance = liveBalance - cost;
      const nextSpent = Number(liveRewards.totalSpent || 0) + cost;

      tx.update(rewardsRef, {
        tokenBalance: nextBalance,
        totalSpent: nextSpent,
        updatedAt: serverTimestamp(),
      });

      const record: UnlockedAppRecord = {
        appId: params.appId,
        pricingType: 'token' as AppPricingType,
        tokenCost: cost,
        source: 'token',
      };

      tx.set(unlockRef, {
        ...record,
        unlockedAt: serverTimestamp(),
      });

      return {
        alreadyUnlocked: false,
        nextRewards: {
          ...liveRewards,
          tokenBalance: nextBalance,
          totalSpent: nextSpent,
        },
      };
    });

    const unlockProof = await requestUnlockProof(params.appId).catch(() => undefined);

    if (txResult.alreadyUnlocked) {
      return {
        ok: true,
        message: 'Already unlocked!',
        updated: txResult.nextRewards,
        unlockProof: unlockProof || undefined,
      };
    }

    return {
      ok: true,
      message: `Unlocked using ${cost} Tokens!`,
      updated: txResult.nextRewards,
      unlockProof: unlockProof || undefined,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    if (raw.startsWith('INSUFFICIENT:')) {
      const deficit = raw.split(':')[1] || String(cost);
      return {
        ok: false,
        message: `You need ${deficit} more tokens to unlock this product.`,
      };
    }
    console.error('Unlock app failed:', err);
    return { ok: false, message: 'Could not complete token unlock. Please retry.' };
  }
}
