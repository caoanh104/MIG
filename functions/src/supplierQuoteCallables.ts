/**
 * grantSupplierQuoteFile: URL ký sẵn v4 (10 phút) để tải lên / mở tệp báo giá nhà cung cấp
 * squote/{entity}/{leadId}/{nonce}-{tên} trên bucket mig-enterprise-support.
 * Dùng chung tài khoản dịch vụ mig-chat (đã có quyền ghi bucket và ký URL, như grantLibraryFile).
 * Logic ở supplierQuoteFiles.ts.
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { CHAT_FILE_BUCKET, CHAT_SERVICE_ACCOUNT, dispositionFor, normalizeContentType } from './chatFiles';
import {
  decideSupplierQuoteGrant,
  MISSING_LEAD,
  toSupplierQuoteLead,
  type SupplierQuoteActor,
} from './supplierQuoteFiles';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

function db() {
  return getFirestore(DATABASE_ID);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Hồ sơ erp_users của người gọi: theo uid (email phải khớp) hoặc theo chỉ mục email (như grantLibraryFile). */
async function staffActor(uid: string, email: string): Promise<SupplierQuoteActor | null> {
  const toActor = (data: Record<string, unknown>): SupplierQuoteActor => ({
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
  return toActor(linked.data() as Record<string, unknown>);
}

export const grantSupplierQuoteFile = onCall({
  region: 'asia-southeast1',
  serviceAccount: CHAT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập để mở hoặc tải tệp báo giá.');
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const data = (request.data && typeof request.data === 'object' ? request.data : {}) as Record<string, unknown>;
  const mode = data.mode === 'download' ? 'download' : data.mode === 'upload' ? 'upload' : '';
  const leadId = text(data.leadId);

  // Auth dùng chung nhiều ứng dụng: kiểm tra trạng thái sống, không chỉ tin token.
  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ.');
  }

  const [actor, snap] = await Promise.all([
    staffActor(uid, email),
    /^[A-Za-z0-9_-]{1,128}$/.test(leadId) ? db().collection('erp_leads').doc(leadId).get() : Promise.resolve(null),
  ]);
  const lead = snap && snap.exists ? toSupplierQuoteLead(snap.data()) : MISSING_LEAD;
  const decision = decideSupplierQuoteGrant({
    uid,
    emailVerified: token.email_verified === true,
    lockedClaim: token.locked === true,
    actor,
    mode,
    leadId,
    nonce: text(data.nonce),
    name: typeof data.name === 'string' ? data.name : '',
    size: typeof data.size === 'number' ? data.size : Number.NaN,
    contentType: typeof data.contentType === 'string' ? data.contentType : '',
    path: text(data.path),
    lead,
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
  const [metadata] = await file.getMetadata().catch(() => [{ contentType: '' }] as Array<{ contentType?: string }>);
  const contentType = normalizeContentType(metadata?.contentType || '');
  const [url] = await file.getSignedUrl({
    version: 'v4',
    action: 'read',
    expires: decision.expiresAt,
    responseDisposition: dispositionFor(contentType, decision.name),
  });
  return { mode: 'download', url, path: decision.path, expiresAt: decision.expiresAt };
});
