/**
 * refreshSigningSnapshot: đưa nội dung hợp đồng mới nhất vào liên kết ký hiện hành đã gửi khách.
 * Trình duyệt chỉ gửi mã hợp đồng; quyền và cách chép ở signingSnapshot.ts. Không trả mã liên kết về trình duyệt.
 * Dùng tài khoản dịch vụ mig-chat như postContractReceipt, không cần cấp IAM mới.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { CONTRACT_COLLECTION, isActive, type Doc } from './orderFlow';
import { whoFor } from './orderFlowWrite';
import { persistedWho } from './receiptPosting';
import {
  ACCEPTANCE_COLLECTION, canRefresh, currentToken, isCurrentLink, PROOF_COLLECTION, refreshedPayload, SECRET_COLLECTION, TOKEN_COLLECTION
} from './signingSnapshot';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

const idOk = (v: unknown): v is string =>
  typeof v === 'string' && v.length >= 1 && v.length <= 128 && !v.includes('/') && v !== '.' && v !== '..';

export const refreshSigningSnapshot = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const claims = request.auth.token as Record<string, unknown>;
  const email = String(claims.email || '').trim().toLowerCase();
  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(uid);
  if (user.disabled || (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true || user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản không còn hợp lệ.');
  }
  const contractId = (request.data as Doc | null)?.contractId;
  if (!idOk(contractId)) throw new HttpsError('invalid-argument', 'Thiếu mã hợp đồng.');
  const caller = { uid, email, emailVerified: claims.email_verified === true, claims };

  const store = getFirestore(DATABASE_ID);
  const contractRef = store.collection(CONTRACT_COLLECTION).doc(contractId);
  const readDoc = async (path: string) => {
    const snap = await store.doc(path).get();
    return snap.exists ? (snap.data() as Doc) : null;
  };
  const who = persistedWho(await whoFor(caller, readDoc), email);
  const first = await contractRef.get();
  if (!isActive(who) || (first.exists && !canRefresh(who, first.data() as Doc))) {
    throw new HttpsError('permission-denied', 'Tài khoản không có quyền với hợp đồng này.');
  }
  if (!first.exists) throw new HttpsError('not-found', 'Không tìm thấy hợp đồng.');

  return store.runTransaction(async (tx) => {
    const data = (snap: FirebaseFirestore.DocumentSnapshot) => (snap.exists ? (snap.data() as Doc) : null);
    const [contractSnap, secretSnap, proofSnap] = await tx.getAll(
      contractRef, store.collection(SECRET_COLLECTION).doc(contractId), store.collection(PROOF_COLLECTION).doc(contractId));
    const contract: Doc = { ...(data(contractSnap) || {}), id: contractId };
    const secret = data(secretSnap);
    const tokenId = currentToken(secret);
    if (!contractSnap.exists || !tokenId) return { updated: 0, skipped: 0 };
    if (!canRefresh(who, contract)) throw new HttpsError('permission-denied', 'Tài khoản không có quyền với hợp đồng này.');
    const tokenRef = store.collection(TOKEN_COLLECTION).doc(tokenId);
    const authorId = secret?.createdByUid;
    const token = data(await tx.get(tokenRef));
    const author = idOk(authorId) ? data(await tx.get(store.collection('erp_users').doc(authorId))) : null;
    if (!token || !isCurrentLink(token, secret, author, contract)) return { updated: 0, skipped: 1 };
    const ids = (Array.isArray(contract.acceptances) ? contract.acceptances as Doc[] : []).map((a) => a?.id).filter(idOk);
    const found = ids.length ? await tx.getAll(...ids.map((id) => store.collection(ACCEPTANCE_COLLECTION).doc(id))) : [];
    const acceptances = found.filter((d) => d.exists).map((d) => ({ ...(d.data() as Doc), id: d.id }));
    tx.update(tokenRef, { payload: refreshedPayload(token.payload, contract, { proof: data(proofSnap), acceptances }), updatedAt: new Date().toISOString() });
    return { updated: 1, skipped: 0 };
  });
});
