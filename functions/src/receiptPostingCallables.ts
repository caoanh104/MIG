/**
 * postContractReceipt: xác nhận tiền về của một phiếu thu và cộng vào hợp đồng, trong một giao dịch.
 * Trình duyệt chỉ gửi mã phiếu (và số hóa đơn). Quyền và cách tính ở receiptPosting.ts.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { CONTRACT_COLLECTION, type Doc } from './orderFlow';
import type { Caller } from './attendanceWrite';
import { whoFor } from './orderFlowWrite';
import {
  canPostReceipt, contractCodeVariants, legacyContract, PAYMENT_COLLECTION, persistedWho, planReceipt, receiptView, RECEIPT_POSTING_COLLECTION,
  sameCodeContracts
} from './receiptPosting';

export const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

export const idOk = (v: unknown): v is string =>
  typeof v === 'string' && v.length >= 1 && v.length <= 128 && !v.includes('/') && v !== '.' && v !== '..';

/** Người gọi còn hiệu lực. Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token. */
export async function liveCaller(request: CallableRequest): Promise<Caller> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const user = await getAuth().getUser(uid);
  if (user.disabled || (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true || user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản không còn hợp lệ.');
  }
  return { uid, email, emailVerified: token.email_verified === true, claims: token };
}

export const postContractReceipt = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const input = (request.data && typeof request.data === 'object' ? request.data : {}) as Doc;
  if (!idOk(input.paymentId)) throw new HttpsError('invalid-argument', 'Thiếu mã phiếu thu.');
  const paymentId = input.paymentId;

  const store = getFirestore(DATABASE_ID);
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Doc) : null;
    };
    const w = persistedWho(await whoFor(caller, read), caller.email);
    const paymentRef = store.collection(PAYMENT_COLLECTION).doc(paymentId);
    const markRef = store.collection(RECEIPT_POSTING_COLLECTION).doc(paymentId);
    const paymentSnap = await tx.get(paymentRef);
    const payment: Doc | null = paymentSnap.exists ? { ...(paymentSnap.data() as Doc), id: paymentId } : null;
    const mark = await tx.get(markRef);

    let contract: Doc | null = null;
    let contractIssue = '';
    // Đã cộng tiền thì xem đúng hợp đồng đã cộng; phiếu chờ có thể đã bị đổi số hợp đồng.
    const markedId = mark.exists ? mark.get('contractId') : '';
    const linkedId = idOk(markedId) ? markedId : payment?.contractId;
    if (payment && idOk(linkedId)) {
      const snap = await tx.get(store.collection(CONTRACT_COLLECTION).doc(linkedId));
      if (snap.exists) contract = { ...(snap.data() as Doc), id: snap.id };
    } else if (payment && !payment.contractId && typeof payment.contractCode === 'string' && payment.contractCode) {
      const found = await tx.get(store.collection(CONTRACT_COLLECTION).where('code', 'in', contractCodeVariants(payment.contractCode)));
      let sameCode: Doc[] = found.docs.map((d) => ({ ...(d.data() as Doc), id: d.id }));
      // Hợp đồng cũ lưu số thừa dấu cách thì truy vấn trên không thấy hợp đồng người xác nhận đang xem.
      // Khi đó đọc số và pháp nhân của mọi hợp đồng, so sau khi bỏ dấu cách thừa: hợp đồng khác viết số theo kiểu khác
      // cũng được tính, nên vẫn chỉ nhận khi có đúng một hợp đồng mang số này.
      // Đọc ngoài giao dịch: đọc trong giao dịch sẽ khóa cả sổ hợp đồng, chặn người khác ghi hợp đồng trong lúc xác nhận.
      // Đổi lại, hợp đồng trùng số vừa lập trong đúng khoảnh khắc này không được tính; hợp đồng đang xem vẫn đọc trong giao dịch.
      // Chỉ đọc cả sổ cho người được xác nhận tiền; người khác bị planReceipt từ chối ở dưới.
      if (canPostReceipt(w) && idOk(input.contractId) && !sameCode.some((item) => item.id === input.contractId)) {
        const every = await store.collection(CONTRACT_COLLECTION).select('code', 'entity').get();
        const listed: Doc[] = every.docs.map((d) => ({ ...(d.data() as Doc), id: d.id }));
        const twins = sameCodeContracts(listed, payment);
        const shown = twins.length === 1 && twins[0].id === input.contractId
          ? await tx.get(store.collection(CONTRACT_COLLECTION).doc(input.contractId))
          : null;
        sameCode = shown?.exists ? [{ ...(shown.data() as Doc), id: shown.id }] : twins;
      }
      const legacy = legacyContract(payment, sameCode, input.contractId);
      contract = legacy.contract;
      contractIssue = legacy.issue;
    }

    const plan = planReceipt(
      w,
      { action: input.action, contractIssue, seen: input.seen, invoiceNumber: input.invoiceNumber, invoiceDate: input.invoiceDate },
      payment,
      contract,
      mark.exists ? (mark.data() as Doc) : null,
      new Date().toISOString()
    );
    if (!plan.ok) return plan;
    if (plan.payment) tx.update(paymentRef, plan.payment as FirebaseFirestore.UpdateData<Doc>);
    if (plan.contract && contract) {
      tx.update(store.collection(CONTRACT_COLLECTION).doc(String(contract.id)), plan.contract as FirebaseFirestore.UpdateData<Doc>);
    }
    if (plan.posting) tx.create(markRef, plan.posting);
    return {
      ok: true as const,
      already: plan.already,
      warning: plan.warning || '',
      contractId: contract ? String(contract.id) : '',
      payment: receiptView(payment, plan.payment, 'payment'),
      contract: receiptView(contract, plan.contract, 'contract')
    };
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  // Khách thấy số đã thu và trạng thái đợt thanh toán mới trên liên kết đã gửi. Tiền đã ghi xong nên lỗi ở đây không làm hỏng việc xác nhận.
  // Làm cả khi phiếu đã cộng từ trước: lần gọi trước có thể đã ghi tiền rồi hỏng trước khi kịp làm mới liên kết.
  // Nạp lúc gọi: signingSnapshotCallables đã dùng hằng của tệp này, nạp ở đầu tệp sẽ thành vòng.
  if (result.contractId) {
    const { refreshCurrentLink } = await import('./signingSnapshotCallables');
    await refreshCurrentLink(store, result.contractId).catch((error) => console.warn('Chưa làm mới được liên kết ký:', error));
  }
  return result;
});
