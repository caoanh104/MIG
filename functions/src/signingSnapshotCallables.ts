/**
 * refreshSigningSnapshot: đưa nội dung hợp đồng mới nhất vào các liên kết ký đã gửi khách.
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
import { canRefresh, isLive, isTrusted, refreshedPayload, SECRET_COLLECTION, TOKEN_COLLECTION } from './signingSnapshot';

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

  // Một giao dịch cho mỗi liên kết: bản chụp có thể lớn, và luôn chép từ hợp đồng tại đúng thời điểm ghi.
  const found = await store.collection(TOKEN_COLLECTION).where('docId', '==', contractId).select('docId', 'docType', 'status').get();
  let updated = 0;
  let skipped = 0;
  for (const { ref } of found.docs.filter((d) => isLive(d.data(), contractId))) {
    const done = await store.runTransaction(async (tx) => {
      const [tokenSnap, contractSnap, secretSnap] = await tx.getAll(ref, contractRef, store.collection(SECRET_COLLECTION).doc(contractId));
      const token = tokenSnap.data() as Doc | undefined;
      if (!contractSnap.exists || !isLive(token, contractId)) return null;
      const contract: Doc = { ...(contractSnap.data() as Doc), id: contractId };
      if (!canRefresh(who, contract)) return null;
      const secret = secretSnap.exists ? (secretSnap.data() as Doc) : null;
      const authorId = secret?.token === ref.id ? secret.createdByUid : '';
      const author = idOk(authorId) ? await tx.get(store.collection('erp_users').doc(authorId)) : null;
      if (!isTrusted(ref.id, token.payload, contract, secret, author?.exists ? (author.data() as Doc) : null)) return false;
      tx.update(ref, { payload: refreshedPayload(token.payload, contract), updatedAt: new Date().toISOString() });
      return true;
    });
    if (done === true) updated += 1;
    if (done === false) skipped += 1;
  }
  return { updated, skipped };
});
