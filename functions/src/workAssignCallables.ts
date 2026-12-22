/**
 * writeWorkAssign: giao việc, cập nhật tiến độ, xác nhận / trả lại, phân lại (phân hệ 23, GY-0024).
 * Ghi erp_projects trong một giao dịch. Quyền xét ở workAssign.ts; rules cấm trình duyệt ghi việc có assigned = true.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 */
import { getAuth } from 'firebase-admin/auth';
import { FieldPath, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { EXTRA_DEPT_HEAD_FIELD } from './extraDepartments';
import { planWorkAssign, TASK_COLLECTION } from './workAssign';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

export const writeWorkAssign = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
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
  const store = getFirestore(DATABASE_ID);
  const nowMs = Date.now();
  const result = await store.runTransaction(async (tx) => {
    const users = store.collection('erp_users');
    const planned = await planWorkAssign(
      { uid, email, emailVerified: token.email_verified === true, claims: token },
      request.data,
      {
        read: async (path) => {
          const snap = await tx.get(store.doc(path));
          return snap.exists ? (snap.data() as Record<string, unknown>) : null;
        },
        heads: async (dept) => {
          const main = await tx.get(users.where('departmentCode', '==', dept).where('role', '==', 'DEPT_HEAD').limit(30));
          const extra = await tx.get(users.where(new FieldPath(EXTRA_DEPT_HEAD_FIELD, dept), '>', nowMs).limit(30));
          return [...main.docs, ...extra.docs].map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
        },
      },
      nowMs,
    );
    if (planned.ok) for (const w of planned.writes) tx.set(store.collection(TASK_COLLECTION).doc(w.id), w.data);
    return planned;
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { saved: result.writes.length, notices: result.notices };
});
