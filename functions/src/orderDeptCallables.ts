/**
 * writeOrderDept / readOrderDept: việc của P. Văn phòng (pháp chế rà soát hợp đồng, lưu trữ hồ sơ đơn) và
 * P. Đầu tư (đề xuất đầu tư gắn với đơn) trong lưu đồ đơn hàng MIG. Lưu ở erp_order_flow (không có khối rules).
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 * Đọc, xét và ghi trong một giao dịch. Quyền xét ở orderDept.ts.
 */
import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { ORDER_FLOW_COLLECTION } from './orderFlow';
import { planOrderDeptWrite, readOrderDeptDocs } from './orderDeptWrite';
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

export const writeOrderDept = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const store = db();
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    };
    const now = new Date().toISOString();
    const newId = () => `inv-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const planned = await planOrderDeptWrite(caller, request.data, read, now, newId);
    if (!planned.ok) return planned;
    tx.set(store.collection(ORDER_FLOW_COLLECTION).doc(planned.id), planned.data);
    return planned;
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { id: result.id, doc: result.data };
});

export const readOrderDept = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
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
  const result = await readOrderDeptDocs(caller, request.data, read, query, new Date().toISOString());
  if (!result.ok) throw new HttpsError('permission-denied', result.message || 'Không có quyền xem.');
  return { docs: result.docs };
});
