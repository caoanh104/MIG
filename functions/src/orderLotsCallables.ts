/**
 * writeOrderLots: tạo/sửa erp_order_lots (lô nghiệm thu hàng loạt) thay cho ghi trực tiếp từ trình duyệt.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 * Quyền xét ở orderLotsWrite.ts (chuyển nguyên văn từ firestore.rules). Đọc, xét và ghi trong một giao dịch.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { LOT_COLLECTION, planOrderLotWrites, type LotWrite } from './orderLotsWrite';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { APPROVED_READ_MAX, ECN_COLLECTION, HANDOVER_KIND } from './selfDevProduct';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

function db() {
  return getFirestore(DATABASE_ID);
}

function toWrites(raw: unknown): LotWrite[] {
  const list = raw && typeof raw === 'object' ? (raw as { writes?: unknown }).writes : null;
  if (!Array.isArray(list)) return [];
  return list.map((item) => {
    const w = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: typeof w.id === 'string' ? w.id : '',
      data: (w.data && typeof w.data === 'object' && !Array.isArray(w.data) ? w.data : null) as Record<string, unknown>,
      merge: w.merge === true,
      ...(typeof w.ifMatch === 'string' ? { ifMatch: w.ifMatch } : {}),
    };
  });
}

export const writeOrderLots = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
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

  const writes = toWrites(request.data);
  const store = db();
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    };
    // Hợp đồng sản phẩm tự phát triển: sản phẩm phải đã duyệt phân phối (selfDevProduct.ts).
    const listApprovedHandovers = async () => {
      const snap = await tx.get(
        store.collection(ECN_COLLECTION).where('recordKind', '==', HANDOVER_KIND).where('status', '==', 'APPROVED').limit(APPROVED_READ_MAX)
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
    };
    const planned = await planOrderLotWrites(
      { uid, email, emailVerified: token.email_verified === true, claims: token },
      writes,
      read,
      listApprovedHandovers
    );
    if (!planned.ok) return planned;
    for (const item of planned.plan) {
      tx.set(store.collection(LOT_COLLECTION).doc(item.id), item.data, { merge: item.merge });
    }
    return { ok: true as const, saved: planned.plan.length };
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { saved: result.saved };
});
