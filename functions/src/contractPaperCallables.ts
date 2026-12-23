/**
 * decideContractPaper: duyệt / từ chối một đề nghị thanh toán hoặc biên bản nghiệm thu, chốt tờ trình và đổi trạng thái
 * trên hợp đồng trong một giao dịch. Quyền và cách tính ở contractPaperDecision.ts.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { APPROVAL_COLLECTION, paperRef, paperView, planPaperDecision } from './contractPaperDecision';
import { CONTRACT_COLLECTION, type Doc } from './orderFlow';
import { whoFor } from './orderFlowWrite';
import { persistedWho } from './receiptPosting';
import { DATABASE_ID, idOk, liveCaller } from './receiptPostingCallables';
import { refreshCurrentLink } from './signingSnapshotCallables';

export const decideContractPaper = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const input = (request.data && typeof request.data === 'object' ? request.data : {}) as Doc;
  if (!idOk(input.approvalId)) throw new HttpsError('invalid-argument', 'Thiếu mã tờ trình.');
  const approvalId = input.approvalId;

  const store = getFirestore(DATABASE_ID);
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Doc) : null;
    };
    const w = persistedWho(await whoFor(caller, read), caller.email);
    const approval = await read(`${APPROVAL_COLLECTION}/${approvalId}`);
    const contractId = paperRef(approval)?.contractId;
    const contract = idOk(contractId) ? await read(`${CONTRACT_COLLECTION}/${contractId}`) : null;
    const plan = planPaperDecision(w, input, approval, contract, new Date().toISOString());
    if (!plan.ok || !approval || !contract) return plan;
    if (plan.approval) tx.update(store.collection(APPROVAL_COLLECTION).doc(approvalId), plan.approval as FirebaseFirestore.UpdateData<Doc>);
    if (plan.contract) tx.update(store.collection(CONTRACT_COLLECTION).doc(String(contractId)), plan.contract as FirebaseFirestore.UpdateData<Doc>);
    return {
      ok: true as const,
      already: plan.already,
      contractId: String(contractId),
      approval: plan.approval,
      contract: paperView(approval, contract, plan)
    };
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  // Khách thấy trạng thái mới trên liên kết đã gửi. Quyết định đã lưu xong nên lỗi ở đây không làm hỏng việc duyệt.
  if ('contractId' in result) {
    await refreshCurrentLink(store, result.contractId).catch((error) => console.warn('Chưa làm mới được liên kết ký:', error));
  }
  return result;
});
