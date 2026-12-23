import { initializeApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  collection,
  onSnapshot,
  query,
  limit,
  where,
  writeBatch,
  serverTimestamp,
  runTransaction
} from 'firebase/firestore';
import { publicPayload } from '../../functions/src/publicPayload';
import { CHART_STALE_MESSAGE, chartRevisionStale } from '../accounting/chartRevision';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const firebaseApp = app;
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export function generateCryptoSignToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `st_${hex}`;
}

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

// High-concurrency deduplication & per-document write serialization
const lastSavedHashByPath = new Map<string, string>();
const inFlightWritesByPath = new Map<string, Promise<void>>();

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'password']);

/**
 * Làm sạch dữ liệu đầu vào chống XSS (kể cả thuộc tính không dấu nháy, thẻ iframe/svg/object/embed, data:text/html),
 * chống Prototype Pollution, chặn NaN/Infinity và giới hạn kích thước trường của Firestore Rules
 */
export function sanitizeErpPayload<T>(input: T, depth = 0): T {
  if (depth > 12 || input === null || input === undefined) {
    return input;
  }
  if (typeof input === 'string') {
    const isAllowedSignatureSvg = input.startsWith('data:image/svg+xml;utf8,');
    let cleaned = input
      .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
      .replace(/<\s*(iframe|object|embed|applet|meta|link|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      .replace(/<\s*(iframe|object|embed|applet|meta|link)\b[^>]*\/?>/gi, '')
      .replace(/javascript\s*:/gi, '')
      .replace(/vbscript\s*:/gi, '')
      .replace(/data\s*:\s*text\/html[^"'\s>]*/gi, '')
      .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

    if (!isAllowedSignatureSvg) {
      cleaned = cleaned
        .replace(/<\s*svg[^>]*>[\s\S]*?<\s*\/\s*svg\s*>/gi, '')
        .replace(/<\s*svg\b[^>]*\/?>/gi, '');
    }
    const maxLen = cleaned.startsWith('data:image/') ? 500_000 : 20_000;
    return (cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned) as unknown as T;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || Number.isNaN(input)) {
      throw new Error(`Giá trị số không hợp lệ (NaN hoặc vô cực): ${String(input)}`);
    }
    return input;
  }
  if (Array.isArray(input)) {
    const bounded = input.slice(0, 1000);
    return bounded.map((item) => sanitizeErpPayload(item, depth + 1)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key) || val === undefined) continue;
      const safeKey = key.slice(0, 100);
      out[safeKey] = sanitizeErpPayload(val, depth + 1);
    }
    return out as T;
  }
  return input;
}

/**
 * Tự động thử lại với Exponential Backoff + Jitter khi có hàng vạn người dùng ghi đồng thời
 */
async function withFirestoreRetry<T>(fn: () => Promise<T>, maxRetries = 4): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: unknown) {
      attempt++;
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      const isRetryable =
        msg.includes('aborted') ||
        msg.includes('unavailable') ||
        msg.includes('deadline-exceeded') ||
        msg.includes('resource-exhausted') ||
        msg.includes('failed-precondition');
      if (!isRetryable || attempt > maxRetries) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 120);
      const delayMs = Math.min(2000, Math.pow(2, attempt) * 100 + jitter);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function writeEmailIndex(profileId: string, rawEmail: unknown, updatedAt: unknown): Promise<void> {
  if (typeof rawEmail !== 'string') return;
  const email = rawEmail.trim().toLowerCase();
  if (!email) return;
  try {
    await setDoc(doc(db, 'erp_user_by_email', email), {
      profileId,
      email,
      updatedAt: typeof updatedAt === 'string' ? updatedAt : new Date().toISOString(),
    });
  } catch (error) {
    console.warn(
      'erp_user_by_email was not written. Only an admin custom claim or the Admin SDK may update this index.',
      error
    );
  }
}

export function sanitizeDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

/**
 * Lưu hoặc cập nhật tài liệu vào Firestore với { merge: true }, chống ghi trùng lặp và tuần tự hóa theo từng docId
 */
/** Nhật ký chỉ ghi được khi actorUid là người đang đăng nhập và createdAt là giờ máy chủ. */
export async function saveAuditLog(entry: { id: string } & Record<string, unknown>): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const docId = sanitizeDocId(entry.id);
  const sanitized = sanitizeErpPayload({ ...entry, id: docId, actorUid: user.uid });
  const cleanData = JSON.parse(JSON.stringify(sanitized)) as Record<string, unknown>;
  delete cleanData.createdAt;
  cleanData.createdAt = serverTimestamp();
  await setDoc(doc(db, 'erp_audit_logs', docId), cleanData);
}

export async function saveErpDocument<T extends { id: string }>(
  collectionName: string,
  data: T
): Promise<void> {
  const docId = sanitizeDocId(data.id);
  const path = `${collectionName}/${docId}`;

  const sanitized = sanitizeErpPayload({ ...data, id: docId });
  const payloadWithoutTimestamp = { ...(sanitized as Record<string, unknown>) };
  delete payloadWithoutTimestamp.updatedAt;
  const contentFingerprint = JSON.stringify(payloadWithoutTimestamp);

  const clearsCapabilityField =
    collectionName === 'erp_quotes' ||
    collectionName === 'erp_contracts' ||
    collectionName === 'erp_assets';
  if (!clearsCapabilityField && lastSavedHashByPath.get(path) === contentFingerprint) {
    return;
  }

  const prevPromise = inFlightWritesByPath.get(path) || Promise.resolve();
  const writePromise = prevPromise
    .catch(() => {})
    .then(async () => {
      try {
        const cleanData = JSON.parse(
          JSON.stringify({
            ...sanitized,
            id: docId,
            updatedAt: new Date().toISOString()
          })
        ) as Record<string, unknown>;
        if (collectionName === 'erp_quotes' || collectionName === 'erp_contracts') {
          cleanData.signToken = deleteField();
        }
        if (collectionName === 'erp_assets') {
          cleanData.verifyToken = deleteField();
        }
        // Phòng kiêm nhiệm chỉ máy chủ ghi (rules chặn). Ghi gộp không gửi trường này để giữ nguyên giá trị đang lưu.
        if (collectionName === 'erp_users') { delete cleanData.extraDeptUntil; delete cleanData.extraDeptHeadUntil; }
        await withFirestoreRetry(() =>
          setDoc(doc(db, collectionName, docId), cleanData, { merge: true })
        );
        if (collectionName === 'erp_users') {
          await writeEmailIndex(docId, cleanData.email, cleanData.updatedAt);
        }
        lastSavedHashByPath.set(path, contentFingerprint);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      } finally {
        if (inFlightWritesByPath.get(path) === writePromise) {
          inFlightWritesByPath.delete(path);
        }
      }
    });

  inFlightWritesByPath.set(path, writePromise);
  return writePromise;
}

/**
 * Ghi hệ thống tài khoản chỉ khi updatedAt trên máy chủ vẫn là bản client đã đọc.
 * Không đụng rules: so sánh trong transaction phía client.
 */
export async function saveChartCatalogueDocument(
  data: { id: string } & Record<string, unknown>,
  expectedUpdatedAt: string
): Promise<void> {
  const docId = sanitizeDocId(data.id);
  const path = `erp_finance_entries/${docId}`;
  const sanitized = sanitizeErpPayload({ ...data, id: docId });
  const cleanData = JSON.parse(JSON.stringify(sanitized)) as Record<string, unknown>;
  const ref = doc(db, 'erp_finance_entries', docId);
  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);
      const stored = snap.exists() ? String((snap.data() as { updatedAt?: unknown }).updatedAt || '') : '';
      if (chartRevisionStale(stored, expectedUpdatedAt)) {
        throw new Error(CHART_STALE_MESSAGE);
      }
      transaction.set(ref, cleanData, { merge: true });
    });
  } catch (error) {
    if (error instanceof Error && error.message === CHART_STALE_MESSAGE) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Cập nhật đúng danh sách trường chỉ định (dùng cho luồng Khách hàng Bên A ký số với affectedKeys().hasOnly)
 */
export async function updateErpDocumentFields(
  collectionName: string,
  rawDocId: string,
  fields: Record<string, unknown>
): Promise<void> {
  const docId = sanitizeDocId(rawDocId);
  const path = `${collectionName}/${docId}`;
  const sanitized = sanitizeErpPayload(fields);
  const cleanFields = JSON.parse(JSON.stringify(sanitized)) as { [x: string]: never };
  try {
    await withFirestoreRetry(() => updateDoc(doc(db, collectionName, docId), cleanFields));
    lastSavedHashByPath.delete(path);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface SigningCapabilityRecord<T = unknown> {
  id: string;
  token: string;
  docId: string;
  docType: string;
  status: 'ACTIVE' | 'REVOKED';
  payload: T;
  partyASignature?: unknown;
  updatedAt: string;
}

export interface SigningSecretRecord {
  id: string;
  docId: string;
  docType: string;
  token: string;
  status?: 'ACTIVE' | 'REVOKED';
  createdByUid?: string;
  updatedAt: string;
}

export async function submitPartyAProof(params: {
  docId: string;
  token: string;
  partyASignature: unknown;
  status: string;
}): Promise<void> {
  const docId = sanitizeDocId(params.docId);
  const signature = sanitizeErpPayload(params.partyASignature);
  await setDoc(doc(db, 'erp_party_a_proofs', docId), {
    token: params.token,
    docId,
    partyASignature: signature,
    status: params.status,
    updatedAt: new Date().toISOString(),
  });
}

export async function saveSigningCapabilityToken<T extends { id: string }>(params: {
  token: string;
  docId: string;
  docType: string;
  payload: T;
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const cleanToken = sanitizeDocId(params.token);
  const cleanDocId = sanitizeDocId(params.docId);
  if (cleanToken.length < 16) return false;

  // Báo giá, hợp đồng: chỉ gửi các trường khách được xem (functions/src/publicPayload.ts).
  const forCustomer = params.docType === 'quote' || params.docType === 'contract';
  const cleanPayload = forCustomer
    ? publicPayload(params.docType as 'quote' | 'contract', params.payload as unknown as Record<string, unknown>)
    : { ...(params.payload as Record<string, unknown>) };
  delete cleanPayload.signToken;
  delete cleanPayload.verifyToken;
  if (params.docType === 'asset') {
    for (const key of [
      'holderName',
      'holderPosition',
      'holderDept',
      'department',
      'location',
      'assignmentHistory',
      'value',
      'purchasePrice',
      'currentBookValue',
    ]) {
      delete cleanPayload[key];
    }
  }

  const nowIso = new Date().toISOString();
  const capRecord: SigningCapabilityRecord = {
    id: cleanToken,
    token: cleanToken,
    docId: cleanDocId,
    docType: params.docType,
    status: 'ACTIVE',
    payload: cleanPayload,
    updatedAt: nowIso
  };
  const secretRecord: SigningSecretRecord = {
    id: cleanDocId,
    docId: cleanDocId,
    docType: params.docType,
    token: cleanToken,
    status: 'ACTIVE',
    createdByUid: auth.currentUser.uid,
    updatedAt: nowIso
  };

  try {
    if (forCustomer) {
      // Thay hẳn payload: ghi gộp sẽ giữ lại trường cũ không còn trong danh sách.
      const record = JSON.parse(JSON.stringify(sanitizeErpPayload(capRecord))) as Record<string, unknown>;
      await setDoc(doc(db, 'erp_signing_tokens', cleanToken), record, { mergeFields: Object.keys(record) });
    } else await saveErpDocument('erp_signing_tokens', capRecord);
    await saveErpDocument('erp_signing_secrets', secretRecord);
    return true;
  } catch (err) {
    console.warn('Could not persist signing capability token:', err);
    return false;
  }
}

/** Chỉ cập nhật tem QR đã in của đúng tài sản. Không dùng mã tạm trên thẻ. */
export async function markAssetQrLiquidated(assetId: string): Promise<boolean> {
  const docId = sanitizeDocId(assetId);
  if (!auth.currentUser || !docId) return false;
  try {
    const secretSnap = await getDoc(doc(db, 'erp_signing_secrets', docId));
    if (!secretSnap.exists()) return false;
    const token = sanitizeDocId(String(secretSnap.get('token') || ''));
    if (secretSnap.get('docType') !== 'asset' || secretSnap.get('status') !== 'ACTIVE' || token.length < 16) return false;
    const ref = doc(db, 'erp_signing_tokens', token);
    const snap = await getDoc(ref);
    if (!snap.exists()) return false;
    const data = snap.data();
    if (data.docType !== 'asset' || data.docId !== docId || data.status !== 'ACTIVE' || !data.payload || typeof data.payload !== 'object') return false;
    await updateDoc(ref, {
      payload: { ...(data.payload as Record<string, unknown>), status: 'LIQUIDATED' },
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch (err) {
    console.warn('Could not refresh asset QR:', err);
    return false;
  }
}

export async function saveSigningSecretOnly(docId: string, docType: string, token: string): Promise<void> {
  const cleanDocId = sanitizeDocId(docId);
  const cleanToken = sanitizeDocId(token);
  if (cleanToken.length < 16) return;
  await saveErpDocument('erp_signing_secrets', {
    id: cleanDocId,
    docId: cleanDocId,
    docType,
    token: cleanToken,
    status: 'ACTIVE',
    createdByUid: auth.currentUser?.uid || '',
    updatedAt: new Date().toISOString()
  });
}

export async function fetchSigningCapabilityToken<T>(
  token: string
): Promise<SigningCapabilityRecord<T> | null> {
  if (!token || token.trim().length < 16) return null;
  const cleanToken = sanitizeDocId(token);
  return fetchErpDocumentById<SigningCapabilityRecord<T>>('erp_signing_tokens', cleanToken);
}

/**
 * Ghi hàng loạt (Batch Write) tối đa 400 bản ghi/lần
 */
export async function saveErpDocumentsBatch<T extends { id: string }>(
  collectionName: string,
  items: T[]
): Promise<void> {
  if (!items.length) return;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const chunk = items.slice(i, i + CHUNK_SIZE);
    const path = `${collectionName}/batch_${i}`;
    try {
      await withFirestoreRetry(async () => {
        const batch = writeBatch(db);
        const nowIso = new Date().toISOString();
        for (const item of chunk) {
          const docId = sanitizeDocId(item.id);
          const copy: Record<string, unknown> & { id: string } = {
            ...(item as unknown as Record<string, unknown>),
            id: docId
          };
          if (
            collectionName === 'erp_quotes' ||
            collectionName === 'erp_contracts' ||
            collectionName === 'erp_assets'
          ) {
            delete copy.signToken;
            delete copy.verifyToken;
          }
          const sanitized = sanitizeErpPayload(copy);
          const cleanData = JSON.parse(
            JSON.stringify({
              ...sanitized,
              id: docId,
              updatedAt: nowIso
            })
          ) as Record<string, unknown>;
          if (collectionName === 'erp_quotes' || collectionName === 'erp_contracts') {
            cleanData.signToken = deleteField();
          }
          if (collectionName === 'erp_assets') {
            cleanData.verifyToken = deleteField();
          }
          if (collectionName === 'erp_users') { delete cleanData.extraDeptUntil; delete cleanData.extraDeptHeadUntil; }
          batch.set(doc(db, collectionName, docId), cleanData, { merge: true });
        }
        await batch.commit();
        if (collectionName === 'erp_users') {
          for (const item of chunk) {
            const docId = sanitizeDocId(item.id);
            const email = (item as { email?: unknown }).email;
            await writeEmailIndex(docId, email, nowIso);
          }
        }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

/**
 * Ghi nhiều collection trong một batch. Ném lỗi nếu commit thất bại — caller không được cập nhật state trước đó.
 */
export async function commitErpWrites(
  records: { collectionName: string; data: { id: string } }[]
): Promise<void> {
  if (!records.length) return;
  const path = records.map((r) => `${r.collectionName}/${r.data.id}`).join(',');
  try {
    await withFirestoreRetry(async () => {
      const batch = writeBatch(db);
      const nowIso = new Date().toISOString();
      for (const record of records) {
        const docId = sanitizeDocId(record.data.id);
        const copy: Record<string, unknown> = {
          ...(record.data as unknown as Record<string, unknown>),
          id: docId
        };
        delete copy.signToken;
        delete copy.verifyToken;
        const sanitized = sanitizeErpPayload(copy);
        const cleanData = JSON.parse(
          JSON.stringify({
            ...sanitized,
            id: docId,
            updatedAt: nowIso
          })
        ) as Record<string, unknown>;
        if (record.collectionName === 'erp_quotes' || record.collectionName === 'erp_contracts') {
          cleanData.signToken = deleteField();
        }
        if (record.collectionName === 'erp_assets') {
          cleanData.verifyToken = deleteField();
        }
        batch.set(doc(db, record.collectionName, docId), cleanData, { merge: true });
      }
      await batch.commit();
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteErpDocument(collectionName: string, docId: string): Promise<void> {
  const cleanId = sanitizeDocId(docId);
  const path = `${collectionName}/${cleanId}`;
  try {
    await withFirestoreRetry(() => deleteDoc(doc(db, collectionName, cleanId)));
    lastSavedHashByPath.delete(path);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchErpDocumentById<T>(collectionName: string, docId: string): Promise<T | null> {
  const cleanId = sanitizeDocId(docId);
  const path = `${collectionName}/${cleanId}`;
  try {
    const snap = await withFirestoreRetry(() => getDoc(doc(db, collectionName, cleanId)));
    if (snap.exists()) {
      return snap.data() as T;
    }
    return null;
  } catch (error) {
    console.warn(`Không thể tải tài liệu ${path}:`, error);
    return null;
  }
}

/** Các giá trị trạng thái được firestore.rules coi là "đã xuất bản" (hàm cmsIsPublished) */
export const CMS_PUBLISHED_STATUSES = ['Đã xuất bản', 'PUBLISHED'] as const;

/**
 * Khách chưa đăng nhập chỉ được đọc bài đã xuất bản. Truy vấn phải tự lọc theo status,
 * nếu không rules sẽ từ chối toàn bộ truy vấn list.
 */
export function subscribePublishedCmsPosts<T>(onData: (items: T[]) => void, maxItems = 100): () => void {
  const q = query(
    collection(db, 'erp_cms_posts'),
    where('status', 'in', [...CMS_PUBLISHED_STATUSES]),
    limit(Math.min(maxItems, 500))
  );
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
      console.warn('Không tải được bài CMS đã xuất bản:', error instanceof Error ? error.message : String(error));
    }
  );
}

export function subscribeErpCollection<T>(
  collectionName: string,
  onData: (items: T[]) => void,
  maxItems = 500,
  onError?: (err: FirestoreErrorInfo) => void,
  equals: Array<{ field: string; value: string }> = [],
  anyOf: Array<{ field: string; values: string[] }> = []
): () => void {
  const q = query(
    collection(db, collectionName),
    ...equals.map((item) => where(item.field, '==', item.value)),
    ...anyOf.map((item) => where(item.field, 'in', item.values)),
    limit(Math.min(maxItems, 1000))
  );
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
        operationType: OperationType.LIST,
        path: collectionName
      };
      console.warn(`Firestore subscription warning on ${collectionName}:`, JSON.stringify(errInfo));
      if (onError) {
        onError(errInfo);
      }
    }
  );
}

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmailPassword(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function triggerPasswordResetEmail(email: string) {
  return sendPasswordResetEmail(auth, email.trim());
}

export async function signOutFirebase() {
  return firebaseSignOut(auth);
}

export { onAuthStateChanged };



// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
