/**
 * writeWorkAssign: giao việc, cập nhật tiến độ, xác nhận / trả lại, phân lại (phân hệ 23, GY-0024).
 * Ghi erp_projects trong một giao dịch. Quyền xét ở workAssign.ts; rules cấm trình duyệt ghi việc có assigned = true.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 */
import { getAuth } from 'firebase-admin/auth';
import { FieldPath, getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';
import { EXTRA_DEPT_HEAD_FIELD } from './extraDepartments';
import { planWorkAssign, TASK_COLLECTION, type AssignNotice } from './workAssign';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

/**
 * Mã hồ sơ -> uid đăng nhập. Tài khoản cũ nối qua email có uid khác mã hồ sơ; thông báo và phòng chat xét theo uid đăng nhập.
 * Không tra được thì giữ nguyên mã.
 */
async function withAuthUids(store: FirebaseFirestore.Firestore, notices: AssignNotice[]): Promise<AssignNotice[]> {
  const ids = [...new Set(notices.flatMap((n) => n.uids))].slice(0, 100);
  if (!ids.length) return notices;
  try {
    const known = await getAuth().getUsers(ids.map((uid) => ({ uid })));
    const have = new Set(known.users.map((u) => u.uid));
    const map = new Map<string, string>();
    const missing = ids.filter((id) => !have.has(id));
    if (missing.length) {
      const snaps = await store.getAll(...missing.map((id) => store.collection('erp_users').doc(id)));
      const mails = new Map(snaps.map((d) => [String(d.get('email') || '').trim().toLowerCase(), d.id] as const).filter(([mail]) => mail.includes('@')));
      if (mails.size) {
        const found = await getAuth().getUsers([...mails.keys()].map((email) => ({ email })));
        for (const u of found.users) if (u.emailVerified && u.email) map.set(mails.get(u.email.toLowerCase()) || '', u.uid);
      }
    }
    return notices.map((n) => ({ ...n, uids: [...new Set(n.uids.map((id) => map.get(id) || id))] }));
  } catch (error) {
    logger.warn('writeWorkAssign: không tra được uid đăng nhập của người nhận', { detail: String((error as Error)?.message || '').slice(0, 200) });
    return notices;
  }
}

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
        profileOf: async (id) => {
          const mail = await getAuth().getUser(id).then((u) => (u.emailVerified ? (u.email || '').trim().toLowerCase() : ''), () => '');
          const snap = mail ? await tx.get(store.collection('erp_user_by_email').doc(mail)) : null;
          const profileId = snap?.exists ? snap.get('profileId') : '';
          return typeof profileId === 'string' ? profileId : '';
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
  return { saved: result.writes.length, skipped: result.skipped || [], notices: await withAuthUids(store, result.notices) };
});
