/**
 * writeWorkAssign: giao việc, cập nhật tiến độ, xác nhận / trả lại, phân lại (phân hệ 23, GY-0024).
 * Ghi erp_projects trong một giao dịch. Quyền xét ở workAssign.ts; rules cấm trình duyệt ghi việc có assigned = true.
 * grantAssignFile: cấp URL ký để tải lên / mở tệp kết quả của việc.
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 */
import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { FieldPath, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { CHAT_FILE_BUCKET, CHAT_SERVICE_ACCOUNT, dispositionFor } from './chatFiles';
import { EXTRA_DEPT_HEAD_FIELD } from './extraDepartments';
import { planWorkAssign, TASK_COLLECTION, type AssignNotice } from './workAssign';
import { planAssignFile } from './workAssignFileGrant';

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

/** Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token. */
async function liveCaller(request: CallableRequest<unknown>) {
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

/** Kích thước, loại tệp thật trên Storage; null nếu tệp chưa có. */
async function fileInfo(path: string): Promise<{ size: number; contentType: string } | null> {
  try {
    const [meta] = await getStorage().bucket(CHAT_FILE_BUCKET).file(path).getMetadata();
    return { size: Number(meta.size) || 0, contentType: String(meta.contentType || 'application/octet-stream') };
  } catch (error) {
    if (Number((error as { code?: unknown }).code) === 404) return null;
    throw error;
  }
}

/** grantAssignFile: URL ký sẵn v4 (10 phút) để tải lên / mở tệp của việc được giao. Quyền xét ở workAssignFileGrant.ts. */
export const grantAssignFile = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const store = getFirestore(DATABASE_ID);
  const read = async (path: string) => {
    const snap = await store.doc(path).get();
    return snap.exists ? (snap.data() as Record<string, unknown>) : null;
  };
  const d = await planAssignFile(caller, request.data, read, randomBytes(5).toString('hex'), Date.now());
  if (!d.ok) throw new HttpsError(d.code, d.message);
  const file = getStorage().bucket(CHAT_FILE_BUCKET).file(d.path);
  if (d.mode === 'download') {
    const [url] = await file.getSignedUrl({ version: 'v4', action: 'read', expires: d.expiresAt, responseDisposition: dispositionFor(d.contentType, d.name) });
    return { mode: d.mode, url, path: d.path, expiresAt: d.expiresAt };
  }
  // Trình duyệt phải gửi đúng các header này khi PUT, nếu không chữ ký không khớp.
  const headers: Record<string, string> = {
    'x-goog-content-length-range': `${d.size},${d.size}`,
    'x-goog-if-generation-match': '0',
    'x-goog-meta-uploaderuid': caller.uid,
  };
  const [url] = await file.getSignedUrl({ version: 'v4', action: 'write', expires: d.expiresAt, contentType: d.contentType, extensionHeaders: headers });
  return { mode: d.mode, url, method: 'PUT', headers: { ...headers, 'Content-Type': d.contentType }, path: d.path, contentType: d.contentType, expiresAt: d.expiresAt };
});

export const writeWorkAssign = onCall({ region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT }, async (request) => {
  const caller = await liveCaller(request);
  const store = getFirestore(DATABASE_ID);
  const nowMs = Date.now();
  const result = await store.runTransaction(async (tx) => {
    const users = store.collection('erp_users');
    const planned = await planWorkAssign(
      caller,
      request.data,
      {
        read: async (path) => {
          const snap = await tx.get(store.doc(path));
          return snap.exists ? (snap.data() as Record<string, unknown>) : null;
        },
        fileInfo,
        profileOf: async (id) => {
          const mail = await getAuth().getUser(id).then((u) => (u.emailVerified ? (u.email || '').trim().toLowerCase() : ''), () => '');
          const snap = mail ? await tx.get(store.collection('erp_user_by_email').doc(mail)) : null;
          const profileId = snap?.exists ? snap.get('profileId') : '';
          return typeof profileId === 'string' ? profileId : '';
        },
        heads: async (dept) => {
          const main = await tx.get(users.where('departmentCode', '==', dept).where('role', '==', 'DEPT_HEAD').limit(30));
          const extra = await tx.get(users.where(new FieldPath(EXTRA_DEPT_HEAD_FIELD, dept), '>', nowMs).limit(30));
          // Lãnh đạo phòng đang giữ quyền Admin tối cao: workAssign.ts (leadsDept) lọc tiếp theo chức danh.
          const admins = await tx.get(users.where('departmentCode', '==', dept).where('role', '==', 'SUPREME_ADMIN').limit(30));
          return [...new Map([...main.docs, ...admins.docs, ...extra.docs].map((d) => [d.id, d])).values()].map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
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
