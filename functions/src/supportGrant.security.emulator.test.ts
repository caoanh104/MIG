/**
 * P0: only current, verified MIG employee profiles may use OPERATOR privilege
 * for support uploads. Real Auth + named MIG Firestore + Functions Emulator.
 * NEVER use a real Firebase project. Unique synthetic UIDs/tickets.
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DB = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== PROJECT) {
  throw new Error('Refuse non-demo GCLOUD_PROJECT');
}
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;

const app = initializeApp({ projectId: PROJECT }, 'support-boundary-qa');
const auth = getAuth(app);
const db = getFirestore(app, DB);
const ticketId = 'GY-9555';
const data = { ticketId, files: [{ leaf: 'supportcase01.png', contentType: 'image/png', size: 2048 }] };

interface Result {
  status: number;
  body: { result?: Record<string, unknown>; error?: { status?: string; message?: string } };
}

async function tokenFor(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const res = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: custom, returnSecureToken: true }) }
  );
  const body = await res.json() as { idToken?: string };
  assert.ok(res.ok && body.idToken, JSON.stringify(body));
  return body.idToken;
}
async function call(token: string): Promise<Result> {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/grantSupportUpload`;
  for (let i = 0; i < 12; i++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data }),
    });
    const raw = await res.text();
    const body = raw ? JSON.parse(raw) as Result['body'] : {};
    if (res.status === 404 && !body.error && i < 11) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      continue;
    }
    return { status: res.status, body };
  }
  throw new Error('grantSupportUpload not available in Functions Emulator');
}

async function person(
  uid: string,
  email: string,
  claims: Record<string, unknown>,
  profile?: { email?: string; role: string; dept: string; entity?: string; status?: string; kind?: string },
): Promise<string> {
  // Profile first, then user, reduces incidental accessSync trigger interference.
  if (profile) {
    await db.collection('erp_users').doc(uid).set({
      id: uid, email: profile.email || email, status: profile.status || 'ACTIVE',
      role: profile.role, accountKind: profile.kind || 'STAFF',
      departmentCode: profile.dept, entity: profile.entity || 'MIG',
    });
  }
  await auth.createUser({ uid, email, emailVerified: true });
  if (Object.keys(claims).length) await auth.setCustomUserClaims(uid, claims);
  // Chờ trigger syncErpUserAccess của hồ sơ chạy xong, để nó không ghi đè trạng thái Auth test sắp đổi.
  if (profile) await new Promise((r) => setTimeout(r, 1500));
  return tokenFor(uid);
}
async function deny(uid: string, t: string) {
  const result = await call(t);
  assert.equal(result.body.error?.status, 'PERMISSION_DENIED', uid + ' ' + JSON.stringify(result));
  const claims = (await auth.getUser(uid)).customClaims || {};
  assert.equal(claims.migUploadTicket, undefined, uid + ' must not receive support grant');
}
async function allow(uid: string, t: string) {
  const result = await call(t);
  assert.equal(result.status, 200, uid + ' ' + JSON.stringify(result));
  assert.equal(result.body.result?.ticketId, ticketId);
  assert.equal((await auth.getUser(uid)).customClaims?.migUploadTicket, ticketId);
}

async function main() {
  await db.collection('support_tickets').doc(ticketId).set({
    id: ticketId, reporterUid: 'supp-customer', assigneeUid: 'supp-assignee', status: 'CLOSED',
  });

  // The shared Auth project also hosts unrelated application admins.
  const foreignAdmin = await person('supp-foreign', 'supp-foreign@qa.invalid',
    { admin: true, role: 'SUPREME_ADMIN' });
  await deny('supp-foreign', foreignAdmin);
  const foreignSupport = await person('supp-foreign-support', 'supp-foreign-support@qa.invalid',
    { support: true, role: 'SUPPORT' });
  await deny('supp-foreign-support', foreignSupport);
  const allowlistedEmail = await person('supp-allowlist', 'admin@mig.com.vn', {});
  await deny('supp-allowlist', allowlistedEmail);

  const hr = await person('supp-stale-hr', 'supp-stale-hr@qa.invalid',
    { admin: true, role: 'SUPREME_ADMIN', support: true },
    { role: 'STAFF', dept: 'PHONG_HANH_CHINH_NHAN_SU' });
  await deny('supp-stale-hr', hr);

  const mismatch = await person('supp-mismatch', 'supp-mismatch@qa.invalid', {},
    { email: 'different@qa.invalid', role: 'SUPREME_ADMIN', dept: 'BAN_TONG_GIAM_DOC' });
  await deny('supp-mismatch', mismatch);

  // Independent QA: Auth email must match the operator's own current MIG profile.
  // The existing supp-mismatch negative control above must remain DENY.
  const customerRole = await person('supp-customer-operator', 'supp-customer-operator@qa.invalid', {},
    { role: 'SUPPORT', dept: 'PHONG_CSKH_BAO_HANH', kind: 'CUSTOMER' });
  await deny('supp-customer-operator', customerRole);

  const board = await person('supp-board', 'supp-board@qa.invalid', {},
    { role: 'SUPREME_ADMIN', dept: 'BAN_TONG_GIAM_DOC' });
  await allow('supp-board', board);

  const support = await person('supp-cskh', 'supp-cskh@qa.invalid', {},
    { role: 'STAFF', dept: 'PHONG_CSKH_BAO_HANH' });
  await allow('supp-cskh', support);

  // Legacy staff may be keyed by a separate profileId, but ONLY if the
  // server-controlled email index points to an ACTIVE profile whose email
  // exactly matches the verified Auth user's current email.
  const legacy = await person('supp-legacy-uid', 'supp-legacy@qa.invalid', {});
  await db.collection('erp_users').doc('supp-legacy-profile').set({
    id: 'supp-legacy-profile', email: 'supp-legacy@qa.invalid',
    status: 'ACTIVE', role: 'SUPPORT', accountKind: 'STAFF',
    departmentCode: 'PHONG_CSKH_BAO_HANH', entity: 'MIG',
  });
  await db.collection('erp_user_by_email').doc('supp-legacy@qa.invalid').set({
    profileId: 'supp-legacy-profile',
  });
  await allow('supp-legacy-uid', legacy);

  // Conflicting UID=customer record must take precedence over a secondary
  // email-index STAFF record; otherwise CUSTOMER can be promoted indirectly.
  const customerAliasEmail = 'supp-linked-customer@qa.invalid';
  const customerAlias = await person('supp-linked-customer', customerAliasEmail, {},
    { role: 'SUPPORT', dept: 'PHONG_CSKH_BAO_HANH', kind: 'CUSTOMER' });
  await db.collection('erp_users').doc('supp-linked-staff').set({
    id: 'supp-linked-staff', email: customerAliasEmail, accountKind: 'STAFF',
    status: 'ACTIVE', role: 'SUPPORT', departmentCode: 'PHONG_CSKH_BAO_HANH', entity: 'MIG',
  });
  await db.collection('erp_user_by_email').doc(customerAliasEmail).set({
    profileId: 'supp-linked-staff',
  });
  await deny('supp-linked-customer', customerAlias);

  // Closed tickets cannot be changed by normal reporters or assignees.
  const customer = await person('supp-customer', 'supp-customer@qa.invalid', {});
  await deny('supp-customer', customer);
  const assignee = await person('supp-assignee', 'supp-assignee@qa.invalid', {});
  await deny('supp-assignee', assignee);

  await db.collection('support_tickets').doc(ticketId).update({ status: 'NEW' });
  await allow('supp-customer', customer); // reporter without MIG staff profile
  await allow('supp-assignee', assignee);

  const disabled = await person('supp-disabled', 'supp-disabled@qa.invalid', {},
    { role: 'SUPPORT', dept: 'PHONG_CSKH_BAO_HANH' });
  await auth.updateUser('supp-disabled', { disabled: true });
  await deny('supp-disabled', disabled);

  const deverified = await person('supp-deverified', 'supp-deverified@qa.invalid', {},
    { role: 'SUPPORT', dept: 'PHONG_CSKH_BAO_HANH' });
  await auth.updateUser('supp-deverified', { emailVerified: false });
  await deny('supp-deverified', deverified);

  // Obtain a valid OLD ID token first, then lock the persisted profile;
  // accessSync may asynchronously disable Auth, but Rules/Function must deny
  // even while the old token remains syntactically valid.
  const locked = await person('supp-locked', 'supp-locked@qa.invalid', {},
    { role: 'SUPPORT', dept: 'PHONG_CSKH_BAO_HANH', status: 'ACTIVE' });
  await db.collection('erp_users').doc('supp-locked').update({ status: 'LOCKED' });
  await deny('supp-locked', locked);

  console.log('supportGrant.security.emulator.test.ts: all Auth/named-Firestore/Functions support-boundary checks passed');
}
main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
