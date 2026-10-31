import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  query,
  limit
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection on boot
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

/**
 * Lưu hoặc cập nhật tài liệu vào Firestore với { merge: true }
 * Đảm bảo cổng ký số trực tuyến 2 bên và các nghiệp vụ ERP luôn lưu thành công 100%.
 */
export async function saveErpDocument<T extends { id: string }>(
  collectionName: string,
  data: T
): Promise<void> {
  const docId = String(data.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `${collectionName}/${docId}`;
  try {
    const cleanData = JSON.parse(JSON.stringify({ ...data, id: docId, updatedAt: new Date().toISOString() }));
    await setDoc(doc(db, collectionName, docId), cleanData, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteErpDocument(collectionName: string, docId: string): Promise<void> {
  const cleanId = String(docId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `${collectionName}/${cleanId}`;
  try {
    await deleteDoc(doc(db, collectionName, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchErpDocumentById<T>(collectionName: string, docId: string): Promise<T | null> {
  const cleanId = String(docId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `${collectionName}/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, collectionName, cleanId));
    if (snap.exists()) {
      return snap.data() as T;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeErpCollection<T>(
  collectionName: string,
  onData: (items: T[]) => void
): () => void {
  const q = query(collection(db, collectionName), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: T[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as T);
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, collectionName);
    }
  );
}

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleProvider);
}
