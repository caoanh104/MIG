/**
 * writeOrderFlow / readOrderFlow: chốt BOM, phiếu bàn giao nội bộ, phiếu chuyển giao thiết kế R&D, tiến độ mốc R&D
 * (collection erp_order_flow, không có khối rules nên trình duyệt không đọc/ghi trực tiếp).
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 * Đọc, xét và ghi trong một giao dịch. Quyền xét ở orderFlow.ts.
 */
import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { ORDER_FLOW_COLLECTION } from './orderFlow';
import { planOrderFlowWrite, readOrderFlowDocs } from './orderFlowWrite';
import type { Caller } from './attendanceWrite';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

function db() {
  return getFirestore(DATABASE_ID);
}

async function liveCaller(request: CallableRequest): Promise<Caller> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(uid);
  if (user.disabled || (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true || user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản không còn hợp lệ.');
  }
  return { uid, email, emailVerified: token.email_verified === true, claims: token };
}

export const writeOrderFlow = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const store = db();
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    };
    const query = async (collection: string, field: string, value: string) => {
      const snap = await tx.get(store.collection(collection).where(field, '==', value).limit(300));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
    };
    const now = new Date().toISOString();
    const newId = () => `ho-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const planned = await planOrderFlowWrite(caller, request.data, read, query, now, newId);
    if (!planned.ok) return planned;
    tx.set(store.collection(ORDER_FLOW_COLLECTION).doc(planned.id), planned.data);
    return planned;
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { id: result.id, doc: result.data };
});

export const readOrderFlow = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const store = db();
  const read = async (path: string) => {
    const snap = await store.doc(path).get();
    return snap.exists ? (snap.data() as Record<string, unknown>) : null;
  };
  const query = async (collection: string, field: string, value: string) => {
    const snap = await store.collection(collection).where(field, '==', value).limit(300).get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
  };
  const result = await readOrderFlowDocs(caller, request.data, read, query);
  if (!result.ok) throw new HttpsError('permission-denied', result.message || 'Không có quyền xem.');
  return { docs: result.docs };
});
