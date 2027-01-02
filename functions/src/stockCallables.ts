/**
 * writeStock: mọi ghi vào erp_stock (danh mục vật tư, kho, phiếu kho, thẻ kho, tồn, khóa sổ).
 * Đọc, xét và ghi trong một giao dịch: không âm kho, không ghi đè khi hai người cùng thao tác.
 * Rules match /erp_stock chỉ cho đọc theo phòng. Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user
 * và firebaseauth.viewer), không cần cấp IAM mới. Quyền xét ở stock.ts.
 */
import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Query as FsQuery } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { STOCK_COLLECTION } from './stock';
import { planStockWrite } from './stockWrite';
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

export const writeStock = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT, timeoutSeconds: 120 }, async (request) => {
  const caller = await liveCaller(request);
  const store = db();
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    };
    const query = async (collection: string, equals: Record<string, string>, max: number) => {
      let q: FsQuery = store.collection(collection);
      for (const [field, value] of Object.entries(equals)) q = q.where(field, '==', value);
      const snap = await tx.get(q.limit(max));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
    };
    const now = new Date().toISOString();
    const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const planned = await planStockWrite(caller, request.data, read, query, now, newId);
    if (!planned.ok) return planned;
    // Chỉ ghi erp_stock và tờ trình đề nghị mua (apr-stk-) do máy chủ sở hữu.
    if (planned.writes.some((w) => w.collection && !(w.collection === 'erp_approvals' && w.id.startsWith('apr-stk-')))) {
      return { ok: false as const, code: 'internal' as const, message: 'Ghi sai collection.' };
    }
    for (const w of planned.writes) tx.set(store.collection(w.collection || STOCK_COLLECTION).doc(w.id), w.data);
    return { ok: true as const, id: planned.id, count: planned.writes.length, info: planned.info || '' };
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { id: result.id, count: result.count, info: result.info };
});
