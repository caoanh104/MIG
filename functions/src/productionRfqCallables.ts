/**
 * grantProductionRfqFile: cấp claim đọc hoặc tải tài liệu yêu cầu báo giá trên cơ hội.
 * Path: mig-rfq/{entity}/{leadId}/{uid}/{fileId} trên bucket mig-enterprise-support.
 *
 * Chưa triển khai trong thay đổi này:
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:grantProductionRfqFile --project leafy-summer-428518-c1
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { activeExtraDepartmentCodes } from './extraDepartments';
import {
  decideProductionRfqFileGrant,
  legalEntityOf,
  mergeProductionRfqReadGrant,
  mergeProductionRfqUploadGrant,
  productionRfqExistingCount,
  RFQ_LEAD_ID,
} from './productionRfqGrant';
import { resolvedStaffStatus } from './uploadGrant';
import { UPLOAD_GRANT_SERVICE_ACCOUNT, type GrantCode, type UploadFileIntent } from './uploadGrant';

const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';

function db() {
  return getFirestore(DATABASE_ID);
}

function asFiles(value: unknown): UploadFileIntent[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new HttpsError('invalid-argument', 'Danh sách tệp không hợp lệ.');
  return value.map((item) => {
    const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      leaf: typeof row.leaf === 'string' ? row.leaf : '',
      contentType: typeof row.contentType === 'string' ? row.contentType : '',
      size: typeof row.size === 'number' ? row.size : Number.NaN,
    };
  });
}

async function resolveActor(uid: string, email: string) {
  const read = async (id: string) => {
    const snap = await db().collection('erp_users').doc(id).get();
    if (!snap.exists) return null;
    const field = (name: string) => (typeof snap.get(name) === 'string' ? String(snap.get(name)) : '');
    return {
      profileId: id,
      email: field('email').trim().toLowerCase(),
      accountKind: field('accountKind'),
      status: field('status'),
      departmentCode: field('departmentCode'),
      entity: field('entity'),
      role: field('role'),
      extraDeptUntil: snap.get('extraDeptUntil') as unknown,
    };
  };
  const verified = email.trim().toLowerCase();
  const eligible = (profile: Awaited<ReturnType<typeof read>>) =>
    !!profile && profile.accountKind !== 'CUSTOMER' && verified.includes('@') && profile.email === verified;
  const uidDoc = await read(uid);
  if (uidDoc) return eligible(uidDoc) ? uidDoc : null;
  if (!verified.includes('@')) return null;
  const index = await db().collection('erp_user_by_email').doc(verified).get();
  const profileId = index.exists && typeof index.get('profileId') === 'string' ? String(index.get('profileId')) : '';
  if (!profileId || profileId === uid) return null;
  const linked = await read(profileId);
  return eligible(linked) ? linked : null;
}

async function readLead(leadId: string) {
  if (!RFQ_LEAD_ID.test(leadId)) {
    return { exists: false, entity: '', existingCount: 0 };
  }
  const snap = await db().collection('erp_leads').doc(leadId).get();
  if (!snap.exists) return { exists: false, entity: '', existingCount: 0 };
  const raw = typeof snap.get('entity') === 'string' ? String(snap.get('entity')) : '';
  const entity = legalEntityOf(raw);
  return {
    exists: true,
    entity,
    existingCount: productionRfqExistingCount(leadId, entity, snap.get('productionRfqFiles')),
  };
}

export const grantProductionRfqFile = onCall({
  region: REGION,
  serviceAccount: UPLOAD_GRANT_SERVICE_ACCOUNT,
}, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi đính kèm tệp.');
  }
  const uid = request.auth.uid;
  const token = request.auth.token as Record<string, unknown>;
  const email = String(token.email || '').trim().toLowerCase();
  const leadId = String(request.data?.leadId || '').trim();
  const mode = request.data?.mode === 'read' ? 'read' : 'upload';
  const files = asFiles(request.data?.files);
  const actor = await resolveActor(uid, email);
  const record = await readLead(leadId);

  const decide = (profile: typeof actor, lead: typeof record) => decideProductionRfqFileGrant({
    signedIn: true,
    emailVerified: token.email_verified === true,
    uid,
    lockedClaim: token.locked === true,
    adminClaim: token.admin === true,
    tokenRole: typeof token.role === 'string' ? token.role : '',
    profileStatus: profile ? resolvedStaffStatus(
      { exists: true, accountKind: profile.accountKind, status: profile.status },
      null
    ) : null,
    departmentCode: profile?.departmentCode || '',
    entity: profile?.entity || '',
    role: profile?.role || '',
    extraDepartmentCodes: activeExtraDepartmentCodes(profile?.extraDeptUntil, Date.now()),
    leadId,
    recordExists: lead.exists,
    recordEntity: lead.entity,
    existingCount: lead.existingCount,
    mode,
    files,
    nowMs: Date.now(),
  });
  const first = decide(actor, record);
  if (!first.ok) throw new HttpsError(first.code as GrantCode, first.message);

  const user = await getAuth().getUser(uid);
  if (user.disabled || user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true) {
    throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ cho MIG.');
  }
  const freshActor = await resolveActor(uid, email);
  if (!freshActor || !actor || freshActor.profileId !== actor.profileId) {
    throw new HttpsError('permission-denied', 'Không tìm thấy hồ sơ MIG phù hợp với email xác thực.');
  }
  const freshRecord = await readLead(leadId);
  const fresh = decide(freshActor, freshRecord);
  if (!fresh.ok) throw new HttpsError(fresh.code as GrantCode, fresh.message);

  const previous = user.customClaims as Record<string, unknown> | undefined;
  const next = mode === 'read'
    ? mergeProductionRfqReadGrant(previous, leadId, freshRecord.entity, fresh.expiresAt)
    : mergeProductionRfqUploadGrant(previous, leadId, freshRecord.entity, fresh.expiresAt);
  if (Buffer.byteLength(JSON.stringify(next)) >= 1000) {
    throw new HttpsError('failed-precondition', 'Không cấp thêm được quyền tệp vì token đã đầy. Hãy đăng nhập lại.');
  }
  await getAuth().setCustomUserClaims(uid, next);
  return {
    mode,
    leadId,
    entity: freshRecord.entity,
    expiresAt: fresh.expiresAt,
    storagePrefix: mode === 'upload' ? `mig-rfq/${freshRecord.entity}/${leadId}/${uid}/` : '',
  };
});
