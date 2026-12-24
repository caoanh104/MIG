/**
 * confirmPortalSample: khách hàng tự xác nhận hàng mẫu trên cổng khách hàng. Logic ở portalSample.ts.
 * Ghi bằng admin SDK trong một giao dịch (khách không cần quyền ghi erp_order_acceptance).
 * Tài khoản nhân sự (có hồ sơ erp_users) không dùng hàm này: nhân sự ghi thay ở màn nội bộ, có lý do.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { normalizeEmail } from './portalProgress';
import { parsePortalSampleRequest, planPortalSampleConfirm } from './portalSample';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

function db() {
  return getFirestore(DATABASE_ID);
}

export const confirmPortalSample = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = normalizeEmail(token.email);

  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(uid);
  if (user.disabled || normalizeEmail(user.email) !== email || user.customClaims?.locked === true) {
    throw new HttpsError('permission-denied', 'Tài khoản không còn hợp lệ.');
  }

  const parsed = parsePortalSampleRequest(request.data);
  if (!parsed.ok) throw new HttpsError('invalid-argument', parsed.message);

  const store = db();
  const [staffByUid, staffByEmail] = await Promise.all([
    store.collection('erp_users').doc(uid).get(),
    email ? store.collection('erp_user_by_email').doc(email).get() : Promise.resolve(null)
  ]);
  if (staffByUid.exists || staffByEmail?.exists) {
    throw new HttpsError('permission-denied', 'Tài khoản nhân sự không xác nhận thay khách ở cổng. Dùng nút "Ghi thay khách" ở màn nội bộ và ghi lý do.');
  }

  const contractRef = store.collection('erp_contracts').doc(parsed.value.contractId);
  const acceptanceRef = store.collection('erp_order_acceptance').doc(parsed.value.sampleId);
  const result = await store.runTransaction(async (tx) => {
    const [contractSnap, acceptanceSnap] = await Promise.all([tx.get(contractRef), tx.get(acceptanceRef)]);
    const plan = planPortalSampleConfirm({
      request: parsed.value,
      contract: contractSnap.exists ? (contractSnap.data() as Record<string, unknown>) : null,
      acceptance: acceptanceSnap.exists ? (acceptanceSnap.data() as Record<string, unknown>) : null,
      email,
      emailVerified: token.email_verified === true && user.emailVerified === true,
      uid,
      name: user.displayName || '',
      now: new Date().toISOString()
    });
    if (!plan.ok) return plan;
    // mergeFields: thay cả trường customerConfirm (không trộn với bản của lượt mẫu trước).
    tx.set(acceptanceRef, plan.update, { mergeFields: Object.keys(plan.update) });
    return plan;
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { ok: true, sampleStatus: result.update.sampleStatus };
});
