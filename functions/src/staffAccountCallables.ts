/**
 * Quản lý tài khoản đăng nhập nhân sự MIG.
 * Auth của project dùng chung với ứng dụng khác: không listUsers, không sửa user không thuộc MIG.
 * Triển khai chỉ sau phê duyệt chủ dự án: functions:mig:manageStaffAccount,functions:mig:clearPasswordReset.
 * Cần tài khoản dịch vụ MIG riêng được chủ dự án phê duyệt trước; không tạo IAM trong PR này.
 */
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { randomInt, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
const STAFF_AUTH_SERVICE_ACCOUNT = 'mig-staff-auth@leafy-summer-428518-c1.iam.gserviceaccount.com';
import {
  buildAudit,
  callerIsMigAdmin,
  classifyAccount,
  generateTempPassword,
  isMigClaim,
  mutationGuard,
  passwordIssue,
  refusalForCreate,
  type CallerIdentity
} from './policy';


const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';

function db() {
  return getFirestore(DATABASE_ID);
}

function claimsOf(user: UserRecord): Record<string, unknown> {
  return (user.customClaims || {}) as Record<string, unknown>;
}

async function staffProfileByEmail(email: string) {
  const snap = await db().collection('erp_users').where('email', '==', email).limit(10).get();
  return snap.docs.find((item) => item.get('accountKind') !== 'CUSTOMER') || null;
}

async function liveStaff(uid: string, allowPending = false, allowLocked = false) {
  const user = await getAuth().getUser(uid);
  const profile = await db().collection('erp_users').doc(uid).get();
  const data = profile.exists ? profile.data() || {} : {};
  if (!isMigClaim(claimsOf(user)) || !user.emailVerified || !profile.exists ||
      data.accountKind === 'CUSTOMER' || String(data.email || '').toLowerCase() !== user.email?.toLowerCase() ||
      data.id !== uid || data.status === 'DELETED') {
    throw new HttpsError('permission-denied', 'Không có liên kết UID nhân sự MIG hợp lệ.');
  }
  if (!allowLocked && (user.disabled || (data.status || 'ACTIVE') !== 'ACTIVE')) {
    throw new HttpsError('permission-denied', 'Tài khoản đang bị khóa.');
  }
  if (!allowPending && (user.customClaims?.passwordResetRequired === true || data.authPasswordResetRequired === true)) {
    throw new HttpsError('permission-denied', 'Cần đổi mật khẩu tạm trước khi tiếp tục.');
  }
  return { user, profile, data };
}

async function loadCaller(uid: string, _token: Record<string, unknown>, _email: string): Promise<CallerIdentity> {
  const { user, data } = await liveStaff(uid);
  const claims = claimsOf(user);
  return {
    uid, email: user.email || '', adminClaim: claims.admin === true,
    tokenRole: String(claims.role || ''), migClaim: isMigClaim(claims),
    profileRole: String(data.role || ''), profileStatus: String(data.status || 'ACTIVE'),
    passwordResetRequired: claims.passwordResetRequired === true || data.authPasswordResetRequired === true,
  };
}

// Serialize Admin/Auth mutations and password completion; lock documents are Admin SDK only.
async function withAuthLock<T>(operation: () => Promise<T>): Promise<T> {
  const ref = db().collection('erp_auth_security').doc('_mutation_lock');
  const nonce = randomUUID();
  await db().runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists && Number(snap.get('until') || 0) > Date.now()) {
      throw new HttpsError('aborted', 'Một thao tác tài khoản đang chạy. Vui lòng thử lại.');
    }
    tx.set(ref, { nonce, until: Date.now() + 120000 });
  });
  try { return await operation(); }
  finally {
    await db().runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (snap.get('nonce') === nonce) tx.delete(ref);
    });
  }
}

async function requireNewPassword(uid: string, password: string) {
  const salt = randomBytes(16).toString('hex');
  await db().collection('erp_auth_security').doc(uid).set({
    required: true, salt, digest: scryptSync(password, salt, 32).toString('hex'),
    issuedAt: Date.now(), version: randomUUID(),
  });
}

async function countOtherActiveAdmins(targetUid: string): Promise<number> {
  const snap = await db().collection('erp_users').where('role', '==', 'SUPREME_ADMIN').limit(100).get();
  let count = 0;
  for (const row of snap.docs) {
    if (row.id === targetUid) continue;
    try {
      const bound = await liveStaff(row.id);
      if (bound.data.role === 'SUPREME_ADMIN' && bound.user.customClaims?.role === 'SUPREME_ADMIN') count += 1;
    } catch { /* Foreign, locked, pending or unbound profiles are not usable MIG admins. */ }
  }
  return count;
}

async function writeAudit(actorUid: string, targetUid: string, targetEmail: string, action: string) {
  const entry = buildAudit({ actorUid, targetUid, targetEmail, action });
  await db().collection('erp_audit_logs').add({
    ...entry,
    id: `aud-${Date.now()}`,
    targetCode: targetEmail,
    moduleCode: '20_QUAN_TRI_HE_THONG',
    actorEmail: '',
    createdAt: FieldValue.serverTimestamp()
  });
}

function migClaims(role: string, departmentCode: string, resetRequired: boolean) {
  return {
    migStaff: true,
    app: 'mig',
    role,
    departmentCode,
    passwordResetRequired: resetRequired
  };
}

async function requireMigUser(email: string): Promise<UserRecord> {
  let user: UserRecord;
  try { user = await getAuth().getUserByEmail(email); }
  catch (error) {
    if ((error as {code?:string}).code === 'auth/user-not-found') throw new HttpsError('not-found', 'Chưa có tài khoản MIG.');
    throw error;
  }
  return (await liveStaff(user.uid, true, true)).user;
}

export const manageStaffAccount = onCall({ region: REGION, serviceAccount: STAFF_AUTH_SERVICE_ACCOUNT }, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Cần đăng nhập quản trị MIG.');
  }
  const email = String(request.auth.token.email || '').trim().toLowerCase();
  const caller = await loadCaller(request.auth.uid, request.auth.token as Record<string, unknown>, email);
  if (!callerIsMigAdmin(caller)) {
    throw new HttpsError('permission-denied', 'Chỉ quản trị viên MIG mới được quản lý tài khoản đăng nhập.');
  }

  return withAuthLock(async () => {
  const currentCaller = await loadCaller(request.auth!.uid, {}, '');
  if (!callerIsMigAdmin(currentCaller)) throw new HttpsError('permission-denied', 'Quyền quản trị MIG đã thay đổi.');
  const action = String(request.data?.action || '');
  const targetEmail = String(request.data?.email || '').trim().toLowerCase();
  if (!targetEmail.includes('@')) {
    throw new HttpsError('invalid-argument', 'Thiếu email nhân sự.');
  }

  if (action === 'create') {
    let existing: UserRecord | null = null;
    try {
      existing = await getAuth().getUserByEmail(targetEmail);
    } catch (error) {
      if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    }
    const profile = existing ? await staffProfileByEmail(targetEmail) : await staffProfileByEmail(targetEmail);
    const kind = classifyAccount({
      authExists: !!existing,
      emailVerified: existing?.emailVerified === true,
      migClaim: existing ? isMigClaim(claimsOf(existing)) : false,
      hasStaffProfile: !!existing && profile?.id === existing.uid && profile.get('status') !== 'DELETED'
    });
    const refusal = refusalForCreate(kind);
    if (refusal) throw new HttpsError('already-exists', refusal);

    const supplied = String(request.data?.password || '');
    const password = supplied || generateTempPassword((max) => randomInt(max));
    const issue = passwordIssue(password);
    if (issue) throw new HttpsError('invalid-argument', issue);

    const role = String(request.data?.role || 'STAFF');
    const departmentCode = String(request.data?.departmentCode || 'PHONG_KINH_DOANH');
    if (!['STAFF', 'DEPT_HEAD', 'SUPREME_ADMIN'].includes(role) || departmentCode.length > 64 || !['MIG', 'MVN', 'MSG', 'ALL'].includes(String(request.data?.entity || 'MIG'))) throw new HttpsError('invalid-argument', 'Vai trò/pháp nhân không hợp lệ.');
    const requestedDuty = request.data?.financeDuty;
    const user = await getAuth().createUser({
      email: targetEmail,
      password,
      emailVerified: true,
      displayName: String(request.data?.fullName || '')
    });
    await getAuth().setCustomUserClaims(user.uid, migClaims(role, departmentCode, true));
    const now = new Date().toISOString();
    await db().collection('erp_users').doc(user.uid).set({
      id: user.uid,
      email: targetEmail,
      username: String(request.data?.username || targetEmail.split('@')[0]).toLowerCase(),
      fullName: String(request.data?.fullName || ''),
      title: String(request.data?.title || 'Chuyên viên MIG'),
      departmentCode,
      departmentName: String(request.data?.departmentName || ''),
      role,
      roleCode: role,
      entity: role === 'SUPREME_ADMIN' ? 'ALL' : String(request.data?.entity || 'MIG'),
      ...(departmentCode === 'PHONG_TAI_CHINH_KE_TOAN'
        ? { financeDuty: requestedDuty === 'KE_TOAN_TRUONG' ? 'KE_TOAN_TRUONG' : 'KE_TOAN_VIEN' }
        : {}),
      status: 'ACTIVE',
      authPasswordResetRequired: true,
      mustChangePassword: true,
      accountKind: 'STAFF',
      alternateEmails: Array.isArray(request.data?.alternateEmails) ? request.data.alternateEmails.filter((x:unknown)=>typeof x === 'string').slice(0,20) : [],
      notes: String(request.data?.notes || ''),
      lastLoginAt: 'Chưa đăng nhập',
      loginCount: 0,
      updatedAt: now
    });
    await db().collection('erp_user_by_email').doc(targetEmail).set({
      profileId: user.uid,
      email: targetEmail,
      updatedAt: now
    });
    await requireNewPassword(user.uid, password);
    await writeAudit(caller.uid, user.uid, targetEmail, 'Tạo tài khoản');
    return {
      message: 'Đã tạo tài khoản đăng nhập. Mật khẩu tạm chỉ hiện một lần.',
      temporaryPassword: password,
      uid: user.uid
    };
  }

  const user = await requireMigUser(targetEmail);
  const profile = await db().collection('erp_users').doc(user.uid).get();
  const targetIsActiveAdmin =
    user.customClaims?.role === 'SUPREME_ADMIN' ||
    profile?.get('role') === 'SUPREME_ADMIN';
  const guard = mutationGuard({
    action: action as 'disable' | 'enable' | 'delete' | 'resetPassword',
    actorUid: caller.uid,
    targetUid: user.uid,
    targetIsActiveAdmin: !!targetIsActiveAdmin && (profile?.get('status') || 'ACTIVE') === 'ACTIVE',
    otherActiveAdminCount: await countOtherActiveAdmins(user.uid)
  });
  if (guard) throw new HttpsError('failed-precondition', guard);

  if (action === 'disable') {
    await getAuth().updateUser(user.uid, { disabled: true });
    await getAuth().revokeRefreshTokens(user.uid);
    if (profile) {
      await profile.ref.set({ status: 'LOCKED', updatedAt: new Date().toISOString() }, { merge: true });
    }
    await writeAudit(caller.uid, user.uid, targetEmail, 'Tạm khóa');
    return { message: 'Đã tạm khóa tài khoản và thu hồi phiên đăng nhập.' };
  }

  if (action === 'enable') {
    await getAuth().updateUser(user.uid, { disabled: false });
    if (profile) {
      await profile.ref.set({ status: 'ACTIVE', updatedAt: new Date().toISOString() }, { merge: true });
    }
    await writeAudit(caller.uid, user.uid, targetEmail, 'Mở khóa');
    return { message: 'Đã mở khóa tài khoản.' };
  }

  if (action === 'resetPassword') {
    const supplied = String(request.data?.password || '');
    const password = supplied || generateTempPassword((max) => randomInt(max));
    const issue = passwordIssue(password);
    if (issue) throw new HttpsError('invalid-argument', issue);
    await profile.ref.set({ authPasswordResetRequired: true, mustChangePassword: true, updatedAt: new Date().toISOString() }, { merge: true });
    await requireNewPassword(user.uid, password);
    await getAuth().updateUser(user.uid, { password });
    await getAuth().revokeRefreshTokens(user.uid);
    await getAuth().setCustomUserClaims(user.uid, {
      ...claimsOf(user),
      ...migClaims(
        String(profile?.get('role') || user.customClaims?.role || 'STAFF'),
        String(profile?.get('departmentCode') || user.customClaims?.departmentCode || ''),
        true
      )
    });
    await writeAudit(caller.uid, user.uid, targetEmail, 'Đặt lại mật khẩu');
    return {
      message: 'Đã đặt mật khẩu tạm. Nhân sự phải đổi mật khẩu sau lần đăng nhập kế tiếp.',
      temporaryPassword: password
    };
  }

  if (action === 'delete') {
    await getAuth().revokeRefreshTokens(user.uid);
    await getAuth().deleteUser(user.uid);
    if (profile) {
      await profile.ref.set({
        status: 'DELETED',
        authDeleted: true,
        deletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
    }
    await writeAudit(caller.uid, user.uid, targetEmail, 'Xóa đăng nhập');
    return { message: 'Đã xóa đăng nhập. Hồ sơ nhân sự vẫn được giữ để kiểm toán.' };
  }

  throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.');
  });
});

export const clearPasswordReset = onCall({ region: REGION, serviceAccount: STAFF_AUTH_SERVICE_ACCOUNT }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const uid = request.auth.uid;
  const pending = await liveStaff(uid, true);
  if (pending.user.customClaims?.passwordResetRequired !== true && pending.data.authPasswordResetRequired !== true) throw new HttpsError('failed-precondition', 'Không có yêu cầu đổi mật khẩu.');
  return withAuthLock(async () => {
    const { user, profile } = await liveStaff(uid, true);
    const password = typeof request.data?.newPassword === 'string' ? request.data.newPassword : '';
    const issue = passwordIssue(password);
    if (issue || password.length > 128) throw new HttpsError('invalid-argument', issue || 'Mật khẩu quá dài.');
    const ref = db().collection('erp_auth_security').doc(uid);
    const meta = await ref.get();
    if (!meta.exists || meta.get('required') !== true || typeof meta.get('salt') !== 'string' ||
        typeof meta.get('digest') !== 'string') {
      throw new HttpsError('failed-precondition', 'Không có yêu cầu đổi mật khẩu do máy chủ cấp.');
    }
    const old = Buffer.from(String(meta.get('digest')), 'hex');
    const currentPassword = typeof request.data?.currentPassword === 'string' ? request.data.currentPassword : '';
    if (!currentPassword || currentPassword.length > 128) throw new HttpsError('permission-denied', 'Cần mật khẩu tạm hiện tại.');
    const proof = scryptSync(currentPassword, String(meta.get('salt')), 32);
    if (old.length !== proof.length || !timingSafeEqual(old, proof)) throw new HttpsError('permission-denied', 'Mật khẩu tạm hiện tại không đúng.');
    const candidate = scryptSync(password, String(meta.get('salt')), 32);
    if (old.length !== candidate.length || timingSafeEqual(old, candidate)) {
      throw new HttpsError('invalid-argument', 'Mật khẩu mới phải khác mật khẩu tạm.');
    }
    await getAuth().updateUser(uid, { password });
    await getAuth().revokeRefreshTokens(uid);
    await getAuth().setCustomUserClaims(uid, { ...claimsOf(user), passwordResetRequired: false });
    await profile.ref.set({ authPasswordResetRequired: false, mustChangePassword: false, updatedAt: new Date().toISOString() }, { merge: true });
    await ref.set({ required: false, completedAt: Date.now(), digest: FieldValue.delete(), salt: FieldValue.delete() }, { merge: true });
    await writeAudit(uid, uid, user.email || '', 'Hoàn tất đổi mật khẩu');
    return { message: 'Đã đổi mật khẩu. Đăng nhập lại bằng mật khẩu mới.' };
  });
});
