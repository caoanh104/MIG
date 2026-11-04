/**
 * Cấp quyền tải tệp phiếu hỗ trợ.
 * Đọc CSDL Firestore có tên (Storage rules không đọc được CSDL này), rồi ghi
 * claim migUploadTicket + migUploadExp trong 10 phút. Không đụng claim khác.
 *
 * Triển khai chỉ hàm này, codebase mig:
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:grantSupportUpload --project leafy-summer-428518-c1
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  decideSupportUploadGrant,
  mergeUploadGrant,
  type GrantCode,
  type UploadFileIntent,
} from './uploadGrant';

initializeApp();

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';

function db() {
  return getFirestore(DATABASE_ID);
}

function asFiles(value: unknown): UploadFileIntent[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new HttpsError('invalid-argument', 'Danh sách tệp không hợp lệ.');
  }
  return value.map((item) => {
    const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      leaf: typeof row.leaf === 'string' ? row.leaf : '',
      contentType: typeof row.contentType === 'string' ? row.contentType : '',
      size: typeof row.size === 'number' ? row.size : Number.NaN,
    };
  });
}

export const grantSupportUpload = onCall({ region: REGION }, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  }
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const ticketId = String(request.data?.ticketId || '').trim();
  const files = asFiles(request.data?.files);
  const ticketIdOk = /^GY-[0-9]{4,8}$/.test(ticketId);

  const ticketSnap = ticketIdOk ? await db().collection('support_tickets').doc(ticketId).get() : null;
  const profileSnap = await db().collection('erp_users').doc(uid).get();
  const profileStatus = profileSnap.exists
    ? (typeof profileSnap.get('status') === 'string' ? String(profileSnap.get('status')) : '')
    : null;
  const decision = decideSupportUploadGrant({
    signedIn: true,
    emailVerified: token.email_verified === true,
    email,
    uid,
    lockedClaim: token.locked === true,
    adminClaim: token.admin === true,
    supportClaim: token.support === true,
    tokenRole: typeof token.role === 'string' ? token.role : '',
    profileStatus,
    ticketExists: ticketSnap?.exists === true,
    ticketId,
    reporterUid: ticketSnap?.exists ? String(ticketSnap.get('reporterUid') || '') : '',
    assigneeUid: ticketSnap?.exists ? String(ticketSnap.get('assigneeUid') || '') : '',
    files,
    nowMs: Date.now(),
  });
  if (!decision.ok) {
    throw new HttpsError(decision.code as GrantCode, decision.message);
  }

  const user = await getAuth().getUser(uid);
  await getAuth().setCustomUserClaims(
    uid,
    mergeUploadGrant(user.customClaims as Record<string, unknown> | undefined, ticketId, decision.expiresAt)
  );
  return {
    ticketId,
    expiresAt: decision.expiresAt,
    storagePrefix: `mig-support/${ticketId}/${uid}/`,
  };
});
