/**
 * Quản lý tài khoản đăng nhập nhân sự MIG.
 * Auth của project dùng chung với ứng dụng khác: không listUsers, không sửa user không thuộc MIG.
 * Triển khai: firebase deploy --only functions:manageStaffAccount,functions:clearPasswordReset
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { randomInt } from 'node:crypto';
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

initializeApp();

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

async function loadCaller(uid: string, token: Record<string, unknown>, email: string): Promise<CallerIdentity> {
  const profile = await db().collection('erp_users').doc(uid).get();
  const data = profile.exists ? profile.data() || {} : {};
  return {
    uid,
    email,
    adminClaim: token.admin === true,
    tokenRole: typeof token.role === 'string' ? token.role : '',
    migClaim: isMigClaim(token),
    profileRole: typeof data.role === 'string' ? data.role : undefined,
    profileStatus: typeof data.status === 'string' ? data.status : undefined
  };
}

async function countOtherActiveAdmins(targetUid: string): Promise<number> {
  const snap = await db().collection('erp_users').where('role', '==', 'SUPREME_ADMIN').limit(50).get();
  return snap.docs.filter((item) => {
    if (item.id === targetUid) return false;
    const status = item.get('status');
    return status == null || status === 'ACTIVE';
  }).length;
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
  try {
    user = await getAuth().getUserByEmail(email);
  } catch (error) {
    if ((error as { code?: string }).code === 'auth/user-not-found') {
      throw new HttpsError('not-found', 'Chưa có tài khoản đăng nhập MIG cho email này.');
    }
    throw error;
  }
  const profile = await staffProfileByEmail(email);
  const kind = classifyAccount({
    authExists: true,
    emailVerified: user.emailVerified,
    migClaim: isMigClaim(claimsOf(user)),
    hasStaffProfile: !!profile
  });
  if (kind !== 'mig') {
    throw new HttpsError('failed-precondition', refusalForCreate('foreign') || 'Không thuộc MIG.');
  }
  return user;
}

export const manageStaffAccount = onCall({ region: REGION }, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Cần đăng nhập quản trị MIG.');
  }
  const email = String(request.auth.token.email || '').trim().toLowerCase();
  const caller = await loadCaller(request.auth.uid, request.auth.token as Record<string, unknown>, email);
  if (!callerIsMigAdmin(caller)) {
    throw new HttpsError('permission-denied', 'Chỉ quản trị viên MIG mới được quản lý tài khoản đăng nhập.');
  }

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
      hasStaffProfile: !!profile && profile.get('status') !== 'DELETED'
    });
    const refusal = refusalForCreate(kind);
    if (refusal) throw new HttpsError('already-exists', refusal);

    const supplied = String(request.data?.password || '');
    const password = supplied || generateTempPassword((max) => randomInt(max));
    const issue = passwordIssue(password);
    if (issue) throw new HttpsError('invalid-argument', issue);

    const role = String(request.data?.role || 'STAFF');
    const departmentCode = String(request.data?.departmentCode || 'PHONG_KINH_DOANH');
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
      accountKind: 'STAFF',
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
    await writeAudit(caller.uid, user.uid, targetEmail, 'Tạo tài khoản');
    return {
      message: 'Đã tạo tài khoản đăng nhập. Mật khẩu tạm chỉ hiện một lần.',
      temporaryPassword: password,
      uid: user.uid
    };
  }

  const user = await requireMigUser(targetEmail);
  const profile = await staffProfileByEmail(targetEmail);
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

export const clearPasswordReset = onCall({ region: REGION }, async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập.');
  const user = await getAuth().getUser(request.auth.uid);
  if (!isMigClaim(claimsOf(user))) {
    throw new HttpsError('permission-denied', 'Chỉ tài khoản nhân sự MIG mới đổi được cờ mật khẩu.');
  }
  const next = { ...claimsOf(user) };
  next.passwordResetRequired = false;
  await getAuth().setCustomUserClaims(user.uid, next);
  return { message: 'Đã cập nhật mật khẩu.' };
});
