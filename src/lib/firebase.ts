import { initializeApp, getApps, deleteApp } from 'firebase/app';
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
import { getFirestore, initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const isAdminConsoleRuntime =
  typeof window !== 'undefined' &&
  /^\/(?:vortex-ops-7d91c4e8b2f64a1f(?:\/.*)?|admin\.html)$/i.test(window.location.pathname);

const defaultApp = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const adminAppName = 'vortex_admin_isolated_app';
const existingAdminApp = getApps().find((a) => a.name === adminAppName);
const adminApp = existingAdminApp || initializeApp(firebaseConfig, adminAppName);

const activeApp = isAdminConsoleRuntime ? adminApp : defaultApp;

export const db = (() => {
  if (typeof window !== 'undefined') {
    try {
      return initializeFirestore(
        activeApp,
        {
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 15 },
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(activeApp, firebaseConfig.firestoreDatabaseId);
    }
  }
  return getFirestore(activeApp, firebaseConfig.firestoreDatabaseId);
})();
export const auth = getAuth(activeApp);
export const adminAuth = isAdminConsoleRuntime ? auth : getAuth(adminApp);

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

let activeAuthFlowCount = 0;
let authFlowWaiters: Array<() => void> = [];

export function beginAuthFlowGate(): () => void {
  activeAuthFlowCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeAuthFlowCount = Math.max(0, activeAuthFlowCount - 1);
    if (activeAuthFlowCount === 0) {
      const resolvers = authFlowWaiters;
      authFlowWaiters = [];
      resolvers.forEach((fn) => fn());
    }
  };
}

export function waitForAuthFlowGate(): Promise<void> {
  if (activeAuthFlowCount <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    authFlowWaiters.push(resolve);
  });
}

export const DEFAULT_ADMIN_EMAIL = 'youngblizz74@gmail.com';
export const DEFAULT_SUPPORT_EMAIL = 'vortexsupport@gmail.com';
const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveInitialAdminEmail(): string {
  const candidate = (
    (import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_ADMIN_EMAIL ||
    (typeof process !== 'undefined' ? process.env?.VITE_ADMIN_EMAIL || process.env?.ADMIN_EMAIL : undefined) ||
    ''
  )
    .trim()
    .toLowerCase();
  if (!EMAIL_FORMAT_REGEX.test(candidate) || candidate === DEFAULT_SUPPORT_EMAIL) {
    return DEFAULT_ADMIN_EMAIL;
  }
  return candidate;
}

export const INITIAL_ADMIN_EMAIL = resolveInitialAdminEmail();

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
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const probe = async () => {
    await getDocFromServer(doc(db, 'system', 'seed_v1'));
    return true;
  };
  try {
    return await probe();
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const isOffline =
      msg.includes('the client is offline') ||
      msg.includes('Could not reach Cloud Firestore backend') ||
      msg.includes('unavailable');
    if (isOffline) {
      // Retry once after a brief delay to absorb cold-start / iframe proxy latency
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        return await probe();
      } catch (retryErr) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          console.warn('Firestore unavailable: browser appears to be offline.');
        } else {
          console.warn('Firestore connectivity check delayed:', retryMsg);
        }
        return false;
      }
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
