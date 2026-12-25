import { initializeApp, getApps, getApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  browserPopupRedirectResolver,
  updateProfile,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const adminAppName = 'vortex_admin_isolated_app';
const existingAdminApp = getApps().find((a) => a.name === adminAppName);
const adminApp = existingAdminApp || initializeApp(firebaseConfig, adminAppName);
export const adminAuth = getAuth(adminApp);

export function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export const googleProvider = createGoogleProvider();

let googlePopupPromise: Promise<UserCredential | null> | null = null;

function isInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogleSmart(targetAuth = auth): Promise<{
  credential: UserCredential | null;
  redirected: boolean;
}> {
  const provider = createGoogleProvider();
  try {
    const credential = await signInWithPopup(targetAuth, provider);
    return { credential, redirected: false };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      !isInsideIframe() &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(targetAuth, provider);
      return { credential: null, redirected: true };
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult(targetAuth = auth): Promise<UserCredential | null> {
  try {
    return await getRedirectResult(targetAuth);
  } catch {
    return null;
  }
}

export const INITIAL_ADMIN_EMAIL =
  ((import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_ADMIN_EMAIL ||
    (typeof process !== 'undefined' ? process.env?.VITE_ADMIN_EMAIL || process.env?.ADMIN_EMAIL : undefined) ||
    'youngblizz74@gmail.com').trim().toLowerCase();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'system', 'seed_v1'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function provisionAuthUserWithEmailPassword(
  email: string,
  password: string,
  displayName: string
): Promise<{ uid: string; emailVerified: boolean }> {
  const secondaryAppName = `provision_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    if (displayName.trim()) {
      await updateProfile(cred.user, {
        displayName: displayName.trim().slice(0, 80),
      }).catch(() => {});
    }
    return {
      uid: cred.user.uid,
      emailVerified: cred.user.emailVerified,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('email-already-in-use')) {
      throw new Error(
        'Barua pepe (email) hii tayari ina akaunti kwenye mfumo (email already in use).'
      );
    }
    if (raw.includes('weak-password')) {
      throw new Error('Nenosiri (password) lazima liwe na angalau herufi au namba 6.');
    }
    if (raw.includes('invalid-email')) {
      throw new Error('Barua pepe (email) si sahihi.');
    }
    if (raw.includes('operation-not-allowed')) {
      throw new Error(
        'Email/Password sign-in haijawashwa kwenye Firebase Console (Authentication → Sign-in method → Email/Password).'
      );
    }
    throw err instanceof Error ? err : new Error(raw);
  } finally {
    await signOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}
