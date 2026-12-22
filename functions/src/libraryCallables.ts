/**
 * grantLibraryFile: URL ký sẵn v4 (10 phút) để tải lên / mở tệp thư viện tài liệu chung
 * library/{entity}/{fileId}/v{rev}-{tên} trên bucket mig-enterprise-support.
 * Dùng chung tài khoản dịch vụ mig-chat (đã có quyền ghi bucket và ký URL). Logic ở libraryFiles.ts.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CAPABILITY_COLLECTION, capabilityOpensFile, capabilityWho, isCapabilityId, type CapabilityDoc } from './capability';
import { CHAT_FILE_BUCKET, CHAT_SERVICE_ACCOUNT, dispositionFor } from './chatFiles';
import {
  decideLibraryGrant,
  LIBRARY_COLLECTION,
  MISSING_RECORD,
  toLibraryRecord,
  type LibraryActor,
} from './libraryFiles';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

function db() {
  return getFirestore(DATABASE_ID);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Hồ sơ erp_users của người gọi: theo uid (email phải khớp) hoặc theo chỉ mục email. */
async function libraryActor(uid: string, email: string): Promise<LibraryActor | null> {
  const toActor = (data: Record<string, unknown>): LibraryActor => ({
    accountKind: text(data.accountKind),
    status: text(data.status),
    role: text(data.role),
    departmentCode: text(data.departmentCode),
    entity: text(data.entity) || 'MIG',
    passwordResetRequired: data.authPasswordResetRequired === true,
  });
  const uidSnap = await db().collection('erp_users').doc(uid).get();
  if (uidSnap.exists) {
    const data = uidSnap.data() as Record<string, unknown>;
    return text(data.email).toLowerCase() === email ? toActor(data) : null;
  }
  if (!email.includes('@')) return null;
  const index = await db().collection('erp_user_by_email').doc(email).get();
  const profileId = index.exists ? text(index.get('profileId')) : '';
  if (!profileId || profileId === uid) return null;
  const linked = await db().collection('erp_users').doc(profileId).get();
  if (!linked.exists) return null;
  // Như firestore.rules (linkedProfile): chỉ mục email do quản trị gán, hồ sơ có thể dùng email bí danh.
  return toActor(linked.data() as Record<string, unknown>);
}

export const grantLibraryFile = onCall({
  region: 'asia-southeast1',
  serviceAccount: CHAT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập để mở hoặc tải tệp.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const data = (request.data && typeof request.data === 'object' ? request.data : {}) as Record<string, unknown>;
  const mode = data.mode === 'download' ? 'download' : data.mode === 'upload' ? 'upload' : '';
  const fileId = text(data.fileId);

  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ.');
  }

  const [actor, snap] = await Promise.all([
    libraryActor(uid, email),
    /^lib-[a-z0-9-]{6,40}$/.test(fileId) ? db().collection(LIBRARY_COLLECTION).doc(fileId).get() : Promise.resolve(null),
  ]);
  const record = snap && snap.exists ? toLibraryRecord(snap.data()) : MISSING_RECORD;
  // Mở bản scan từ phân hệ 18: người kiêm nhiệm Văn phòng xem được hồ sơ thì mở được tệp gắn với hồ sơ đó.
  const capabilityId = text(data.capabilityId);
  let viaCapability = false;
  if (mode === 'download' && record.exists && isCapabilityId(capabilityId)) {
    const read = async (path: string) => {
      const found = await db().doc(path).get();
      return found.exists ? (found.data() as Record<string, unknown>) : null;
    };
    const [who, capability] = await Promise.all([
      capabilityWho({ uid, email, emailVerified: token.email_verified === true, claims: token }, read, Date.now()),
      read(`${CAPABILITY_COLLECTION}/${capabilityId}`),
    ]);
    viaCapability = capabilityOpensFile(who, capability as unknown as CapabilityDoc | null, fileId, text(data.path), record);
  }
  const decision = decideLibraryGrant({
    uid,
    emailVerified: token.email_verified === true,
    lockedClaim: token.locked === true,
    actor,
    mode,
    fileId,
    entity: text(data.entity),
    ownerDept: text(data.ownerDept),
    rev: typeof data.rev === 'number' ? data.rev : 0,
    name: typeof data.name === 'string' ? data.name : '',
    size: typeof data.size === 'number' ? data.size : Number.NaN,
    contentType: typeof data.contentType === 'string' ? data.contentType : '',
    path: text(data.path),
    viaCapability,
    record,
    nowMs: Date.now(),
  });
  if (!decision.ok) throw new HttpsError(decision.code, decision.message);

  const file = getStorage().bucket(CHAT_FILE_BUCKET).file(decision.path);
  if (decision.mode === 'upload') {
    // Client phải gửi đúng các header này khi PUT, nếu không chữ ký không khớp.
    const headers: Record<string, string> = {
      'x-goog-content-length-range': `${decision.size},${decision.size}`,
      'x-goog-if-generation-match': '0',
      'x-goog-meta-uploaderuid': uid,
    };
    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: decision.expiresAt,
      contentType: decision.contentType,
      extensionHeaders: headers,
    });
    return {
      mode: 'upload',
      url,
      method: 'PUT',
      headers: { ...headers, 'Content-Type': decision.contentType },
      path: decision.path,
      contentType: decision.contentType,
      expiresAt: decision.expiresAt,
    };
  }
  const [url] = await file.getSignedUrl({
    version: 'v4',
    action: 'read',
    expires: decision.expiresAt,
    responseDisposition: dispositionFor(decision.contentType, decision.name),
  });
  return { mode: 'download', url, path: decision.path, expiresAt: decision.expiresAt };
});
