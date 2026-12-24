/**
 * confirmPartnerGoods: xác nhận đã nhận hàng đối tác cấp trên hợp đồng hợp tác làm sản phẩm.
 * Ghi contract.partnerReceipts[itemId] (người, giờ, số lượng, phiếu nhập kho nếu có) trong một giao dịch.
 * Rules chặn trình duyệt ghi partnerReceipts. Quyền xét ở partnerGoods.ts.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { CONTRACT_COLLECTION } from './orderFlow';
import { whoFor } from './orderFlowWrite';
import { planPartnerReceipt } from './partnerGoods';
import { STOCK_COLLECTION } from './stock';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

function db() {
  return getFirestore(DATABASE_ID);
}

const idOk = (v: unknown): v is string =>
  typeof v === 'string' && v.length >= 1 && v.length <= 128 && !v.includes('/') && v !== '.' && v !== '..';

export const confirmPartnerGoods = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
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
  const input = (request.data && typeof request.data === 'object' ? request.data : {}) as Record<string, unknown>;
  if (!idOk(input.contractId)) throw new HttpsError('invalid-argument', 'Thiếu mã hợp đồng.');
  const contractId = input.contractId;
  const voucherCode = typeof input.stockVoucherCode === 'string' ? input.stockVoucherCode.trim().slice(0, 40) : '';
  const caller = { uid, email, emailVerified: token.email_verified === true, claims: token };

  const store = db();
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    };
    const ref = store.collection(CONTRACT_COLLECTION).doc(contractId);
    const snap = await tx.get(ref);
    const contract: Record<string, unknown> | null = snap.exists ? { ...(snap.data() as Record<string, unknown>), id: contractId } : null;
    const w = await whoFor(caller, read);
    let vouchers: Record<string, unknown>[] = [];
    if (voucherCode && contract) {
      const q = store.collection(STOCK_COLLECTION)
        .where('kind', '==', 'VOUCHER')
        .where('code', '==', voucherCode)
        .where('entity', '==', contract.entity === undefined ? 'MIG' : contract.entity)
        .limit(2);
      const found = await tx.get(q);
      vouchers = found.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }));
    }
    const planned = planPartnerReceipt(
      w,
      contract,
      { itemId: input.itemId, qty: input.qty, unit: input.unit, note: input.note, stockVoucherCode: voucherCode },
      vouchers,
      new Date().toISOString()
    );
    if (!planned.ok) return planned;
    tx.update(ref, planned.fields as Record<string, FirebaseFirestore.FieldValue | Partial<unknown> | undefined>);
    return { ok: true as const };
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { ok: true };
});
