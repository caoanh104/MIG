/**
 * refreshSigningSnapshot: đưa nội dung hợp đồng mới nhất vào liên kết ký hiện hành đã gửi khách.
 * Trình duyệt chỉ gửi mã hợp đồng; quyền và cách chép ở signingSnapshot.ts. Không trả mã liên kết về trình duyệt.
 * Dùng tài khoản dịch vụ mig-chat như postContractReceipt, không cần cấp IAM mới.
 */
import { FieldPath, getFirestore, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { CONTRACT_COLLECTION, isActive, type Doc } from './orderFlow';
import { whoFor } from './orderFlowWrite';
import { persistedWho } from './receiptPosting';
import { DATABASE_ID, idOk, liveCaller } from './receiptPostingCallables';
import {
  ACCEPTANCE_COLLECTION, canRefresh, currentToken, isCurrentLink, isNewerSignature, PROOF_COLLECTION, refreshedPayload, SECRET_COLLECTION,
  signatureToKeep, TOKEN_COLLECTION
} from './signingSnapshot';

const data = (snap: DocumentSnapshot) => (snap.exists ? (snap.data() as Doc) : null);

/**
 * Chép hợp đồng vào liên kết hiện hành. Người gọi phải đã được kiểm quyền: hàm khác vừa đổi hợp đồng thì gọi thẳng,
 * trình duyệt thì qua refreshSigningSnapshot (`allowed` xét lại trên bản hợp đồng đọc trong giao dịch).
 */
export async function refreshCurrentLink(store: Firestore, contractId: string, allowed: (contract: Doc) => boolean = () => true) {
  return store.runTransaction(async (tx) => {
    const at = (collection: string, id: string) => store.collection(collection).doc(id);
    const [contractSnap, secretSnap, proofSnap] = await tx.getAll(
      at(CONTRACT_COLLECTION, contractId), at(SECRET_COLLECTION, contractId), at(PROOF_COLLECTION, contractId));
    const contract: Doc = { ...(data(contractSnap) || {}), id: contractId };
    if (!contractSnap.exists) throw new HttpsError('not-found', 'Không tìm thấy hợp đồng.');
    if (!allowed(contract)) throw new HttpsError('permission-denied', 'Tài khoản không có quyền với hợp đồng này.');
    const secret = data(secretSnap);
    const tokenId = currentToken(secret);
    if (!tokenId) return { updated: 0, skipped: 0 };
    const token = data(await tx.get(at(TOKEN_COLLECTION, tokenId)));
    const authorId = secret?.createdByUid;
    const author = idOk(authorId) ? data(await tx.get(at('erp_users', authorId))) : null;
    if (!token || !isCurrentLink(token, secret, author, contract)) return { updated: 0, skipped: 1 };
    const ids = (Array.isArray(contract.acceptances) ? contract.acceptances as Doc[] : []).map((a) => a?.id).filter(idOk);
    const found = ids.length ? await tx.getAll(...ids.map((id) => at(ACCEPTANCE_COLLECTION, id))) : [];
    const acceptances = found.filter((d) => d.exists).map((d) => ({ ...(d.data() as Doc), id: d.id }));
    const payload = refreshedPayload(token.payload, contract, { proof: data(proofSnap), acceptances });
    tx.update(at(TOKEN_COLLECTION, tokenId), { payload, updatedAt: new Date().toISOString() });
    return { updated: 1, skipped: 0 };
  });
}

export const refreshSigningSnapshot = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const contractId = (request.data as Doc | null)?.contractId;
  if (!idOk(contractId)) throw new HttpsError('invalid-argument', 'Thiếu mã hợp đồng.');
  const store = getFirestore(DATABASE_ID);
  const who = persistedWho(await whoFor(caller, async (path) => data(await store.doc(path).get())), caller.email || '');
  if (!isActive(who)) throw new HttpsError('permission-denied', 'Tài khoản không có quyền với hợp đồng này.');
  return refreshCurrentLink(store, contractId, (contract) => canRefresh(who, contract));
});

/**
 * Khách vừa ký qua liên kết: cất chữ ký theo đúng chứng từ trên hợp đồng rồi làm mới liên kết, để mở lại vẫn thấy đã ký.
 * Mỗi lần ghi bằng chứng là một sự kiện mang nội dung của chính lần đó, nên ký nhiều chứng từ liền nhau không mất chữ ký nào.
 */
export const keepCustomerSignature = onDocumentWritten({
  document: `${PROOF_COLLECTION}/{docId}`,
  database: DATABASE_ID,
  region: 'asia-southeast1',
  serviceAccount: CHAT_SERVICE_ACCOUNT,
  retry: true
}, async (event) => {
  const contractId = String(event.params.docId || '');
  const proof = event.data?.after?.exists ? (event.data.after.data() as Doc) : null;
  if (!proof || !contractId) return;
  // Lỗi tạm thời thì hệ thống gọi lại. Quá một giờ vẫn lỗi thì dừng, không gọi lại mãi.
  if (Date.now() - Date.parse(event.time) > 3_600_000) {
    console.error('Chưa cất được chữ ký khách, đã quá hạn thử lại:', contractId);
    return;
  }
  const store = getFirestore(DATABASE_ID);
  const contractRef = store.collection(CONTRACT_COLLECTION).doc(contractId);
  const saved = await store.runTransaction(async (tx) => {
    const [contractSnap, secretSnap] = await tx.getAll(contractRef, store.collection(SECRET_COLLECTION).doc(contractId));
    const contract = data(contractSnap);
    const keep = signatureToKeep(proof, data(secretSnap), contract);
    if (keep && contract && isNewerSignature(contract, keep.key, event.time)) {
      tx.update(contractRef, new FieldPath('customerSignatures', keep.key), { ...keep.signature, keptAt: event.time });
    }
    return !!keep;
  });
  if (saved) await refreshCurrentLink(store, contractId);
  else console.warn('Không cất chữ ký khách: không khớp liên kết hiện hành hoặc chứng từ của hợp đồng.', contractId);
});
