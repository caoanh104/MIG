/**
 * writeCapability / readCapability: Mục 18 Hồ sơ năng lực & Chứng nhận (erp_capability_docs, không có khối rules).
 * Dùng tài khoản dịch vụ mig-chat (đã có roles/datastore.user và firebaseauth.viewer), không cần cấp IAM mới.
 * Đọc, xét và ghi trong một giao dịch. Quyền xét ở capability.ts.
 */
import { randomBytes } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import type { Caller } from './attendanceWrite';
import { CAPABILITY_COLLECTION, capabilityWho, planCapabilityWrite, readCapabilityView, type CapabilityDoc } from './capability';
import { CHAT_SERVICE_ACCOUNT } from './chatFiles';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const OPTIONS = { region: 'asia-southeast1', serviceAccount: CHAT_SERVICE_ACCOUNT };

function db() {
  return getFirestore(DATABASE_ID);
}

async function liveCaller(request: CallableRequest): Promise<Caller> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true || (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true || user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản không còn hợp lệ.');
  }
  return { uid, email, emailVerified: token.email_verified === true, claims: token };
}

export const writeCapability = onCall(OPTIONS, async (request) => {
  const caller = await liveCaller(request);
  const store = db();
  const result = await store.runTransaction(async (tx) => {
    const read = async (path: string) => {
      const snap = await tx.get(store.doc(path));
      return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    };
    const newId = () => `cap-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const planned = await planCapabilityWrite(caller, request.data, read, new Date().toISOString(), newId);
    if (planned.ok) for (const w of planned.writes) tx.set(store.doc(w.path), w.data, { merge: w.merge });
    return planned;
  });
  if (!result.ok) throw new HttpsError(result.code, result.message);
  return { id: result.doc.id };
});

export const readCapability = onCall(OPTIONS, async (request) => {
  const caller = await liveCaller(request);
  const store = db();
  const read = async (path: string) => {
    const snap = await store.doc(path).get();
    return snap.exists ? (snap.data() as Record<string, unknown>) : null;
  };
  const w = await capabilityWho(caller, read, Date.now());
  if (!w.active) throw new HttpsError('permission-denied', 'Tài khoản không có quyền xem phân hệ này.');
  const snap = await store.collection(CAPABILITY_COLLECTION).limit(1000).get();
  return readCapabilityView(w, snap.docs.map((d) => d.data() as CapabilityDoc));
});
