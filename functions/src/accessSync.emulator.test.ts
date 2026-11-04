/**
 * Trigger syncErpUserAccess trên emulator, không đụng Firebase production.
 * Chạy sau khi build, cùng auth + firestore + functions:
 *   firebase emulators:exec --only auth,firestore,functions --project demo-mig-rules \
 *     "tsx functions/src/accessSync.emulator.test.ts"
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

const app = initializeApp({ projectId: PROJECT });
const auth = getAuth(app);
const db = getFirestore(app, DATABASE_ID);

const KEEP = {
  admin: true,
  role: 'SUPREME_ADMIN',
  departmentCode: 'BAN_TONG_GIAM_DOC',
  migUploadTicket: 'GY-0042',
  migUploadExp: 99,
  migOrderReadEntity: 'MIG',
  migOrderReadRecord: 'plan-1',
  migOrderReadExp: 99,
  migStaff: true,
  passwordResetRequired: true,
  support: true,
};

async function resetUser(uid: string, email: string) {
  try {
    await auth.deleteUser(uid);
  } catch {
    // Chưa có.
  }
  await auth.createUser({ uid, email, emailVerified: true, disabled: false });
  await auth.setCustomUserClaims(uid, { ...KEEP });
}

async function writeProfile(id: string, data: Record<string, unknown>) {
  await db.collection('erp_users').doc(id).set(data);
}

async function waitFor(label: string, ready: () => Promise<boolean>) {
  const started = Date.now();
  let last = '';
  while (Date.now() - started < 20000) {
    try {
      if (await ready()) return;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  const sample = last ? ` (${last})` : '';
  throw new Error(`Hết thời gian chờ: ${label}${sample}`);
}

function claimsOf(user: UserRecord): Record<string, unknown> {
  return (user.customClaims || {}) as Record<string, unknown>;
}

async function main() {
  await resetUser('lock-uid', 'lock.uid@mig.com.vn');
  const beforeRevoke = (await auth.getUser('lock-uid')).tokensValidAfterTime;
  await writeProfile('lock-uid', {
    email: 'lock.uid@mig.com.vn',
    status: 'ACTIVE',
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
  });
  await new Promise((resolve) => setTimeout(resolve, 800));
  const still = await auth.getUser('lock-uid');
  assert.equal(still.disabled, false);
  assert.equal(claimsOf(still).admin, true);
  assert.equal(claimsOf(still).role, 'SUPREME_ADMIN');

  await writeProfile('lock-uid', {
    email: 'lock.uid@mig.com.vn',
    status: 'LOCKED',
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
  });
  await waitFor('khóa theo uid', async () => {
    const user = await auth.getUser('lock-uid');
    return user.disabled === true && claimsOf(user).locked === true && claimsOf(user).admin == null;
  });
  const locked = await auth.getUser('lock-uid');
  const lockedClaims = claimsOf(locked);
  assert.equal(lockedClaims.role, undefined);
  assert.equal(lockedClaims.departmentCode, undefined);
  assert.equal(lockedClaims.migUploadTicket, undefined);
  assert.equal(lockedClaims.migOrderReadRecord, undefined);
  assert.equal(lockedClaims.migStaff, true);
  assert.equal(lockedClaims.passwordResetRequired, true);
  assert.equal(lockedClaims.support, undefined);
  assert.notEqual(locked.tokensValidAfterTime, beforeRevoke);

  await writeProfile('lock-uid', {
    email: 'lock.uid@mig.com.vn',
    status: 'LOCKED',
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
    notes: 'ghi lại',
  });
  await waitFor('khóa lần hai vẫn idempotent', async () => {
    const user = await auth.getUser('lock-uid');
    return user.disabled === true && claimsOf(user).admin == null && claimsOf(user).locked === true;
  });

  await resetUser('mail-lock', 'mail.lock@mig.com.vn');
  await db.collection('erp_user_by_email').doc('mail.lock@mig.com.vn').set({
    profileId: 'usr-mail-lock',
    email: 'mail.lock@mig.com.vn',
  });
  await writeProfile('usr-mail-lock', {
    email: 'mail.lock@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await new Promise((resolve) => setTimeout(resolve, 600));
  await writeProfile('usr-mail-lock', {
    email: 'mail.lock@mig.com.vn',
    status: 'LOCKED',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await waitFor('khóa theo email', async () => (await auth.getUser('mail-lock')).disabled === true);

  await writeProfile('lock-uid', {
    email: 'lock.uid@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await waitFor('mở khóa', async () => {
    const user = await auth.getUser('lock-uid');
    return user.disabled === false && claimsOf(user).locked == null && claimsOf(user).admin == null;
  });
  const opened = claimsOf(await auth.getUser('lock-uid'));
  assert.equal(opened.admin, undefined);
  assert.equal(opened.migStaff, true);

  await resetUser('demote-role', 'demote.role@mig.com.vn');
  await writeProfile('demote-role', {
    email: 'demote.role@mig.com.vn',
    status: 'ACTIVE',
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await auth.setCustomUserClaims('demote-role', { ...KEEP });
  await writeProfile('demote-role', {
    email: 'demote.role@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
  });
  await waitFor('hạ role', async () => claimsOf(await auth.getUser('demote-role')).role == null);
  const demotedRole = await auth.getUser('demote-role');
  assert.equal(demotedRole.disabled, false);
  assert.equal(claimsOf(demotedRole).locked, undefined);
  assert.equal(claimsOf(demotedRole).admin, undefined);
  assert.equal(claimsOf(demotedRole).migUploadTicket, undefined);
  assert.equal(claimsOf(demotedRole).passwordResetRequired, true);

  await resetUser('demote-dept', 'demote.dept@mig.com.vn');
  await writeProfile('demote-dept', {
    email: 'demote.dept@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_QA_QC',
    entity: 'MIG',
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await auth.setCustomUserClaims('demote-dept', { ...KEEP });
  await writeProfile('demote-dept', {
    email: 'demote.dept@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await waitFor('đổi phòng', async () => claimsOf(await auth.getUser('demote-dept')).departmentCode == null);
  assert.equal((await auth.getUser('demote-dept')).disabled, false);

  await resetUser('demote-entity', 'demote.entity@mig.com.vn');
  await writeProfile('demote-entity', {
    email: 'demote.entity@mig.com.vn',
    status: 'ACTIVE',
    role: 'DEPT_HEAD',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'ALL',
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await auth.setCustomUserClaims('demote-entity', { ...KEEP });
  await writeProfile('demote-entity', {
    email: 'demote.entity@mig.com.vn',
    status: 'ACTIVE',
    role: 'DEPT_HEAD',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await waitFor('thu hẹp pháp nhân', async () => claimsOf(await auth.getUser('demote-entity')).admin == null);
  assert.equal(claimsOf(await auth.getUser('demote-entity')).migOrderReadEntity, undefined);
  assert.equal((await auth.getUser('demote-entity')).disabled, false);

  await resetUser('promote-uid', 'promote.uid@mig.com.vn');
  await writeProfile('promote-uid', {
    email: 'promote.uid@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await auth.setCustomUserClaims('promote-uid', { ...KEEP });
  await writeProfile('promote-uid', {
    email: 'promote.uid@mig.com.vn',
    status: 'ACTIVE',
    role: 'DEPT_HEAD',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
  });
  await waitFor('thăng Ban TGĐ gỡ claim lệch', async () => claimsOf(await auth.getUser('promote-uid')).role == null);
  const promoted = claimsOf(await auth.getUser('promote-uid'));
  assert.equal(promoted.admin, undefined);
  assert.equal(promoted.departmentCode, 'BAN_TONG_GIAM_DOC');
  assert.equal(promoted.support, undefined);
  assert.equal(promoted.passwordResetRequired, true);
  assert.equal((await auth.getUser('promote-uid')).disabled, false);

  await resetUser('gone-uid', 'gone.uid@mig.com.vn');
  await writeProfile('gone-uid', {
    email: 'gone.uid@mig.com.vn',
    status: 'ACTIVE',
    role: 'SUPREME_ADMIN',
    departmentCode: 'BAN_TONG_GIAM_DOC',
    entity: 'ALL',
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await db.collection('erp_users').doc('gone-uid').delete();
  await waitFor('xóa hồ sơ thì tắt Auth', async () => {
    const user = await auth.getUser('gone-uid');
    return user.disabled === true && claimsOf(user).locked === true && claimsOf(user).admin == null;
  });

  await resetUser('owned-uid', 'owned@mig.com.vn');
  await writeProfile('owned-uid', {
    email: 'owned@mig.com.vn',
    status: 'LOCKED',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await waitFor('khóa user thật', async () => (await auth.getUser('owned-uid')).disabled === true);
  await db.collection('erp_user_by_email').doc('owned@mig.com.vn').set({
    profileId: 'usr-dup',
    email: 'owned@mig.com.vn',
  });
  await writeProfile('usr-dup', {
    email: 'owned@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await writeProfile('usr-stale', {
    email: 'owned@mig.com.vn',
    status: 'LOCKED',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal((await auth.getUser('owned-uid')).disabled, true);

  await resetUser('grant-only', 'grant.only@mig.com.vn');
  await auth.setCustomUserClaims('grant-only', {
    migOrderReadEntity: 'MIG',
    migOrderReadRecord: 'plan-1',
    migOrderReadCollection: 'erp_order_shipments',
    migOrderReadExp: 99,
    migUploadTicket: 'GY-0099',
    migUploadExp: 99,
    migStaff: true,
    passwordResetRequired: true,
  });
  await writeProfile('grant-only', {
    email: 'grant.only@mig.com.vn',
    status: 'ACTIVE',
    role: 'DEPT_HEAD',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'ALL',
  });
  await new Promise((resolve) => setTimeout(resolve, 800));
  const grantBefore = (await auth.getUser('grant-only')).tokensValidAfterTime;
  assert.equal(claimsOf(await auth.getUser('grant-only')).migOrderReadRecord, 'plan-1');
  await writeProfile('grant-only', {
    email: 'grant.only@mig.com.vn',
    status: 'ACTIVE',
    role: 'STAFF',
    departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
    entity: 'MIG',
  });
  await waitFor('hạ quyền gỡ grant dù không có claim role', async () => {
    const claims = claimsOf(await auth.getUser('grant-only'));
    return claims.migOrderReadRecord == null && claims.migUploadTicket == null;
  });
  const grantUser = await auth.getUser('grant-only');
  assert.equal(grantUser.disabled, false);
  assert.equal(claimsOf(grantUser).migStaff, true);
  assert.equal(claimsOf(grantUser).passwordResetRequired, true);
  assert.notEqual(grantUser.tokensValidAfterTime, grantBefore);

  await writeProfile('usr-missing-auth', {
    email: 'nobody.auth@mig.com.vn',
    status: 'LOCKED',
    role: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    entity: 'MIG',
  });
  await new Promise((resolve) => setTimeout(resolve, 800));

  console.log('accessSync.emulator.test.ts: passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
