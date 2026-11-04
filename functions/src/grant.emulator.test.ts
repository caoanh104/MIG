/**
 * Chạy trong emulator, không đụng Firebase production:
 *   npm --prefix functions run build
 *   firebase emulators:exec --only auth,firestore,functions --project demo-mig-rules \
 *     "tsx functions/src/grant.emulator.test.ts"
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;

const app = initializeApp({ projectId: PROJECT });
const auth = getAuth(app);
const db = getFirestore(app, DATABASE_ID);

interface CallResult {
  status: number;
  body: { result?: Record<string, unknown>; error?: { status?: string; message?: string } };
}

async function idToken(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const response = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    }
  );
  const payload = (await response.json()) as { idToken?: string; error?: { message?: string } };
  if (!response.ok || !payload.idToken) {
    throw new Error(`Không lấy được idToken cho ${uid}: ${JSON.stringify(payload)}`);
  }
  return payload.idToken;
}

async function callGrant(token: string, data: Record<string, unknown>): Promise<CallResult> {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/grantSupportUpload`;
  let last = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ data }),
      });
      const text = await response.text();
      const body = text ? JSON.parse(text) as CallResult['body'] : {};
      if (response.status === 404 && !body.error && attempt < 7) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      return { status: response.status, body };
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error(`Không gọi được hàm cấp quyền: ${last}`);
}

async function user(uid: string, email: string, claims: Record<string, unknown>, emailVerified = true) {
  try {
    await auth.deleteUser(uid);
  } catch {
    // Chưa có user.
  }
  await auth.createUser({ uid, email, emailVerified });
  if (Object.keys(claims).length) await auth.setCustomUserClaims(uid, claims);
}

async function ticket(id: string, reporterUid: string, assigneeUid = '', status = 'NEW') {
  await db.collection('support_tickets').doc(id).set({
    id,
    code: id,
    reporterUid,
    assigneeUid,
    status,
  });
}

async function profile(uid: string, status: string, role = 'STAFF') {
  await db.collection('erp_users').doc(uid).set({
    id: uid,
    email: `${uid}@qa.invalid`,
    status,
    role,
    accountKind: 'STAFF',
  });
}

function assertError(result: CallResult, status: string, message: RegExp) {
  assert.equal(result.body.error?.status, status, JSON.stringify(result.body));
  assert.match(result.body.error?.message || '', message);
}

async function main() {
  await user('reporter-1', 'reporter-1@qa.invalid', { role: 'STAFF', migStaff: true, passwordResetRequired: false });
  await profile('reporter-1', 'ACTIVE');
  await ticket('GY-1001', 'reporter-1');
  const reporterToken = await idToken('reporter-1');
  const granted = await callGrant(reporterToken, {
    ticketId: 'GY-1001',
    files: [{ leaf: 'file12345678', contentType: 'image/png', size: 32 }],
  });
  assert.equal(granted.status, 200, JSON.stringify(granted.body));
  assert.equal(granted.body.result?.ticketId, 'GY-1001');
  assert.equal(granted.body.result?.storagePrefix, 'mig-support/GY-1001/reporter-1/');
  const expiresAt = Number(granted.body.result?.expiresAt);
  assert.ok(expiresAt > Date.now());
  assert.ok(expiresAt < Date.now() + 11 * 60 * 1000);
  const after = (await auth.getUser('reporter-1')).customClaims || {};
  assert.equal(after.role, 'STAFF');
  assert.equal(after.migStaff, true);
  assert.equal(after.passwordResetRequired, false);
  assert.equal(after.migUploadTicket, 'GY-1001');
  assert.equal(after.migUploadExp, expiresAt);

  await user('stranger-1', 'stranger-1@qa.invalid', { role: 'STAFF' });
  await profile('stranger-1', 'ACTIVE');
  const stranger = await callGrant(await idToken('stranger-1'), { ticketId: 'GY-1001', files: [] });
  assertError(stranger, 'PERMISSION_DENIED', /không được/);
  assert.equal((await auth.getUser('stranger-1')).customClaims?.migUploadTicket, undefined);

  const missing = await callGrant(reporterToken, { ticketId: 'GY-1002', files: [] });
  assertError(missing, 'NOT_FOUND', /Không thấy phiếu/);

  const badId = await callGrant(reporterToken, { ticketId: 'NOPE', files: [] });
  assertError(badId, 'INVALID_ARGUMENT', /Mã phiếu/);

  const badFile = await callGrant(reporterToken, {
    ticketId: 'GY-1001',
    files: [{ leaf: 'file12345678', contentType: 'text/plain', size: 4 }],
  });
  assertError(badFile, 'INVALID_ARGUMENT', /ảnh/);

  await user('locked-1', 'locked-1@qa.invalid', {});
  const lockedToken = await idToken('locked-1');
  await profile('locked-1', 'LOCKED');
  await ticket('GY-1003', 'locked-1');
  const locked = await callGrant(lockedToken, { ticketId: 'GY-1003', files: [] });
  assertError(locked, 'PERMISSION_DENIED', /khóa hoặc chưa được kích hoạt/);

  await user('unverified-1', 'unverified-1@qa.invalid', { admin: true }, false);
  await profile('unverified-1', 'ACTIVE', 'SUPREME_ADMIN');
  await ticket('GY-1004', 'unverified-1');
  const unverified = await callGrant(await idToken('unverified-1'), { ticketId: 'GY-1004', files: [] });
  assertError(unverified, 'PERMISSION_DENIED', /xác minh/);
  assert.equal((await auth.getUser('unverified-1')).customClaims?.admin, true);
  assert.equal((await auth.getUser('unverified-1')).customClaims?.migUploadTicket, undefined);

  await user('assignee-1', 'assignee-1@qa.invalid', { role: 'STAFF' });
  await profile('assignee-1', 'ACTIVE');
  await ticket('GY-1005', 'reporter-1', 'assignee-1');
  const assigned = await callGrant(await idToken('assignee-1'), { ticketId: 'GY-1005', files: [] });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
  assert.equal((await auth.getUser('assignee-1')).customClaims?.migUploadTicket, 'GY-1005');

  await user('admin-1', 'admin-1@qa.invalid', { admin: true, role: 'SUPREME_ADMIN', migStaff: true });
  await profile('admin-1', 'ACTIVE', 'SUPREME_ADMIN');
  const adminCall = await callGrant(await idToken('admin-1'), { ticketId: 'GY-1001', files: [] });
  assert.equal(adminCall.status, 200, JSON.stringify(adminCall.body));
  const adminClaims = (await auth.getUser('admin-1')).customClaims || {};
  assert.equal(adminClaims.admin, true);
  assert.equal(adminClaims.role, 'SUPREME_ADMIN');
  assert.equal(adminClaims.migStaff, true);
  assert.equal(adminClaims.migUploadTicket, 'GY-1001');

  await user('customer-1', 'customer-1@qa.invalid', {});
  await ticket('GY-1006', 'customer-1');
  const noProfile = await callGrant(await idToken('customer-1'), { ticketId: 'GY-1006', files: [] });
  assert.equal(noProfile.status, 200, JSON.stringify(noProfile.body));

  await user('indexed-locked', 'indexed.locked@qa.invalid', {});
  const indexedLockedToken = await idToken('indexed-locked');
  await db.collection('erp_user_by_email').doc('indexed.locked@qa.invalid').set({
    profileId: 'usr-mvn-locked',
    email: 'indexed.locked@qa.invalid',
  });
  await db.collection('erp_users').doc('usr-mvn-locked').set({
    id: 'usr-mvn-locked',
    email: 'indexed.locked@qa.invalid',
    status: 'LOCKED',
    accountKind: 'STAFF',
    role: 'STAFF',
  });
  await ticket('GY-1007', 'indexed-locked');
  const indexedLocked = await callGrant(indexedLockedToken, { ticketId: 'GY-1007', files: [] });
  assertError(indexedLocked, 'PERMISSION_DENIED', /khóa hoặc chưa được kích hoạt/);

  await user('indexed-active', 'indexed.active@qa.invalid', {});
  await db.collection('erp_user_by_email').doc('indexed.active@qa.invalid').set({
    profileId: 'usr-mvn-active',
    email: 'indexed.active@qa.invalid',
  });
  await db.collection('erp_users').doc('usr-mvn-active').set({
    id: 'usr-mvn-active',
    email: 'indexed.active@qa.invalid',
    status: 'ACTIVE',
    accountKind: 'STAFF',
    role: 'STAFF',
  });
  await ticket('GY-1008', 'indexed-active');
  const indexedActive = await callGrant(await idToken('indexed-active'), { ticketId: 'GY-1008', files: [] });
  assert.equal(indexedActive.status, 200, JSON.stringify(indexedActive.body));
  assert.equal((await auth.getUser('indexed-active')).customClaims?.migUploadTicket, 'GY-1008');

  await user('closed-reporter', 'closed.reporter@qa.invalid', {});
  await profile('closed-reporter', 'ACTIVE');
  await ticket('GY-1009', 'closed-reporter', '', 'CLOSED');
  const closedReporter = await callGrant(await idToken('closed-reporter'), { ticketId: 'GY-1009', files: [] });
  assertError(closedReporter, 'PERMISSION_DENIED', /đã đóng/);

  const closedAdmin = await callGrant(await idToken('admin-1'), { ticketId: 'GY-1009', files: [] });
  assert.equal(closedAdmin.status, 200, JSON.stringify(closedAdmin.body));
  assert.equal((await auth.getUser('admin-1')).customClaims?.migUploadTicket, 'GY-1009');

  console.log('grant.emulator.test.ts: passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
