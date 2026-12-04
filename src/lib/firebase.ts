import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const AUTONEX_WEB_APP_ID =
  import.meta.env?.VITE_FIREBASE_APP_ID || '1:381626307303:web:86a7630a71f66e8425c842';

const resolvedFirebaseConfig = {
  apiKey: firebaseConfig.apiKey,
  authDomain: firebaseConfig.authDomain,
  projectId: firebaseConfig.projectId,
  storageBucket: firebaseConfig.storageBucket,
  messagingSenderId: firebaseConfig.messagingSenderId,
  appId: AUTONEX_WEB_APP_ID || firebaseConfig.appId,
};

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let providerInstance: GoogleAuthProvider | null = null;
let firestoreInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

try {
  if (resolvedFirebaseConfig.apiKey && resolvedFirebaseConfig.projectId) {
    appInstance = getApps().length ? getApp() : initializeApp(resolvedFirebaseConfig);
    authInstance = getAuth(appInstance);
    providerInstance = new GoogleAuthProvider();
    providerInstance.setCustomParameters({ prompt: 'select_account' });

    const databaseId =
      typeof (firebaseConfig as { firestoreDatabaseId?: unknown }).firestoreDatabaseId === 'string' &&
      (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId?.trim()
        ? (firebaseConfig as { firestoreDatabaseId: string }).firestoreDatabaseId.trim()
        : undefined;

    firestoreInstance = databaseId
      ? getFirestore(appInstance, databaseId)
      : getFirestore(appInstance);

    if (resolvedFirebaseConfig.storageBucket) {
      const cleanBucket = resolvedFirebaseConfig.storageBucket.replace(/^gs:\/\//i, '').trim();
      storageInstance = getStorage(appInstance, `gs://${cleanBucket}`);
    }
  }
} catch (err) {
  console.warn('Firebase initialization skipped:', err);
}

export const firebaseApp = appInstance;
export const auth = authInstance;
export const googleAuthProvider = providerInstance;
export const db = firestoreInstance;
export const firestoreDb = firestoreInstance;
export const storage = storageInstance;
export const firebaseStorage = storageInstance;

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
  const currentUser = authInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testFirestoreConnection(): Promise<boolean> {
  if (!firestoreInstance) return false;
  try {
    await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
      return false;
    }
    return true;
  }
}

if (typeof window !== 'undefined' && firestoreInstance && !connectionTested) {
  connectionTested = true;
  void testFirestoreConnection();
}
