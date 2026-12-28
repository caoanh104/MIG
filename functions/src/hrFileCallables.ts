/**
 * grantHrFile: cấp claim đọc hoặc tải tệp hồ sơ nhân viên.
 * Path: mig-hr/{entity}/{employeeId}/{uid}/{fileId} trên bucket mig-enterprise-support.
 *
 * Chưa triển khai trong thay đổi này:
 *   npm --prefix functions ci && npm --prefix functions run build
 *   firebase deploy --only functions:mig:grantHrFile --project leafy-summer-428518-c1
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  decideHrFileGrant,
  hrGrantScope,
  mergeHrReadGrant,
  mergeHrUploadGrant,
  type HrFileGrantInput,
} from './hrFileGrant';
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

async function readEmployee(employeeId: string) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(employeeId)) {
    return { exists: false, entity: '', count: 0 };
  }
  const snap = await db().collection('erp_employees').doc(employeeId).get();
  if (!snap.exists) return { exists: false, entity: '', count: 0 };
  const entity = snap.get('entity');
  const files = await db().collection('erp_employee_files').where('employeeId', '==', employeeId).limit(40).get();
  return {
    exists: true,
    entity: typeof entity === 'string' ? entity : '',
    count: files.size,
  };
}

function inputFor(
  uid: string,
  emailVerified: boolean,
  lockedClaim: boolean,
  actor: Awaited<ReturnType<typeof resolveActor>>,
  employeeId: string,
  mode: 'upload' | 'read',
  record: { exists: boolean; entity: string; count: number },
  files: UploadFileIntent[],
  nowMs: number
): HrFileGrantInput {
  return {
    signedIn: true,
    emailVerified,
    uid,
    lockedClaim,
    profileStatus: actor ? actor.status : null,
    accountKind: actor?.accountKind || '',
    departmentCode: actor?.departmentCode || '',
    entity: actor?.entity || '',
    role: actor?.role || '',
    employeeId,
    mode,
    recordExists: record.exists,
    recordEntity: record.entity,
    existingCount: record.count,
    files,
    nowMs,
  };
}

export const grantHrFile = onCall(
  {
    region: REGION,
    serviceAccount: UPLOAD_GRANT_SERVICE_ACCOUNT,
  },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập trước khi mở hồ sơ.');
    const uid = request.auth.uid;
    const token = request.auth.token as Record<string, unknown>;
    const email = String(token.email || '').trim().toLowerCase();
    const employeeId = String(request.data?.employeeId || '').trim();
    const mode = request.data?.mode === 'read' ? 'read' : 'upload';
    const files = asFiles(request.data?.files);
    const actor = await resolveActor(uid, email);
    const record = await readEmployee(employeeId);
    const first = decideHrFileGrant(
      inputFor(uid, token.email_verified === true, token.locked === true, actor, employeeId, mode, record, files, Date.now())
    );
    if (!first.ok) throw new HttpsError(first.code as GrantCode, first.message);

    const user = await getAuth().getUser(uid);
    if (
      user.disabled ||
      user.emailVerified !== true ||
      (user.email || '').trim().toLowerCase() !== email ||
      user.customClaims?.locked === true ||
      user.customClaims?.passwordResetRequired === true
    ) {
      throw new HttpsError('permission-denied', 'Tài khoản Auth không còn hợp lệ cho MIG.');
    }
    const freshActor = await resolveActor(uid, email);
    if (!freshActor || !actor || freshActor.profileId !== actor.profileId) {
      throw new HttpsError('permission-denied', 'Không tìm thấy hồ sơ MIG phù hợp với email xác thực.');
    }
    const freshRecord = await readEmployee(employeeId);
    const fresh = decideHrFileGrant(
      inputFor(uid, true, false, freshActor, employeeId, mode, freshRecord, files, Date.now())
    );
    if (!fresh.ok) throw new HttpsError(fresh.code as GrantCode, fresh.message);

    const scope = hrGrantScope(freshRecord.entity, employeeId);
    const previous = (user.customClaims || {}) as Record<string, unknown>;
    const next =
      mode === 'read' ? mergeHrReadGrant(previous, scope, fresh.expiresAt) : mergeHrUploadGrant(previous, scope, fresh.expiresAt);
    if (Buffer.byteLength(JSON.stringify(next)) >= 1000) {
      throw new HttpsError('failed-precondition', 'Không cấp thêm được quyền tệp vì token đã đầy. Hãy đăng nhập lại.');
    }
    await getAuth().setCustomUserClaims(uid, next);
    return {
      mode,
      employeeId,
      entity: freshRecord.entity,
      expiresAt: fresh.expiresAt,
      storagePrefix: mode === 'upload' ? `mig-hr/${freshRecord.entity}/${employeeId}/${uid}/` : '',
    };
  }
);
