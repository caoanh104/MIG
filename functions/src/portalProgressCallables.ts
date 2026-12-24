/**
 * getPortalOrderProgress: cổng khách hàng xem tiến độ đơn (mốc kế hoạch, nghiệm thu mẫu, lô, lô hàng), chỉ đọc.
 * Quyền xét ở portalProgress.ts (cùng điều kiện portalOwns của rules). Không ghi gì.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { normalizeEmail, portalMayView, PROGRESS_LIMITS, shapeProgress, validContractId } from './portalProgress';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

function db() {
  return getFirestore(DATABASE_ID);
}

export const getPortalOrderProgress = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const token = request.auth.token as Record<string, unknown>;
  const email = normalizeEmail(token.email);

  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(request.auth.uid);
  if (user.disabled || normalizeEmail(user.email) !== email || user.customClaims?.locked === true) {
    throw new HttpsError('permission-denied', 'Tài khoản không còn hợp lệ.');
  }

  const contractId = (request.data as { contractId?: unknown } | null)?.contractId;
  if (!validContractId(contractId)) throw new HttpsError('invalid-argument', 'Mã hợp đồng không hợp lệ.');

  const store = db();
  const contractSnap = await store.collection('erp_contracts').doc(contractId).get();
  const contract = contractSnap.exists ? (contractSnap.data() as Record<string, unknown>) : null;
  const decision = portalMayView(contract, email, token.email_verified === true && user.emailVerified === true);
  if (!decision.ok) throw new HttpsError(decision.code, decision.message);

  const byContract = (name: string, max: number) =>
    store.collection(name).where('contractId', '==', contractId).limit(max).get()
      .then((snap) => snap.docs.map((d) => d.data() as Record<string, unknown>));
  const [plans, acceptances, lots, shipments] = await Promise.all([
    byContract('erp_execution_plans', PROGRESS_LIMITS.plans * 2),
    byContract('erp_order_acceptance', 10),
    byContract('erp_order_lots', PROGRESS_LIMITS.lots),
    byContract('erp_order_shipments', PROGRESS_LIMITS.shipments)
  ]);
  return shapeProgress({ contractId, contract: contract!, plans, acceptances, lots, shipments });
});
