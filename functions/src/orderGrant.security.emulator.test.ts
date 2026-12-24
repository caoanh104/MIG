/**
 * P0 order grant identity boundary (real Auth + named Firestore + Functions Emulator).
 * Runs only with firebase emulators:exec --project demo-mig-rules;
 * NEVER point at the shared Production Firebase project.
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DB = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const REGION = 'asia-southeast1';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';

if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== PROJECT) {
  throw new Error('Refusing non-demo GCLOUD_PROJECT');
}
const app = initializeApp({ projectId: PROJECT }, 'order-grant-security');
const auth = getAuth(app);
const db = getFirestore(app, DB);
const recordId = 'ship-order-grant-p0';

interface Result {
  status: number;
  body: { result?: Record<string, unknown>; error?: { status?: string; message?: string } };
}

async function idToken(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const data = await res.json() as { idToken?: string; error?: unknown };
  assert.ok(res.ok && data.idToken, JSON.stringify(data));
  return data.idToken;
}

async function invoke(token: string, mode: 'read' | 'upload'): Promise<Result> {
  const data = {
    collectionName: 'erp_order_shipments',
    recordId,
    mode,
    files: mode === 'upload' ? [{ leaf: 'order-grant-qa.pdf', contentType: 'application/pdf', size: 2048 }] : [],
  };
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/grantOrderUpload`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data }),
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) as Result['body'] : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return { status: response.status, body };
  }
  throw new Error('grantOrderUpload unavailable in Functions Emulator');
}

async function person(
  uid: string,
  email: string,
  claims: Record<string, unknown>,
  profile?: { email?: string; role: string; dept: string; entity: string; kind?: string; status?: string },
) {
  // Create persisted staff before Auth user to avoid an unrelated initial
  // accessSync trigger changing these synthetic Auth claims during the test.
  if (profile) {
    await db.collection('erp_users').doc(uid).set({
      id: uid,
      email: profile.email || email,
      status: profile.status || 'ACTIVE',
      accountKind: profile.kind || 'STAFF',
      role: profile.role,
      departmentCode: profile.dept,
      entity: profile.entity,
    });
  }
  await auth.createUser({ uid, email, emailVerified: true });
  if (Object.keys(claims).length > 0) await auth.setCustomUserClaims(uid, claims);
  return idToken(uid);
}

async function deny(uid: string, token: string, mode: 'read' | 'upload') {
  const result = await invoke(token, mode);
  assert.equal(result.body.error?.status, 'PERMISSION_DENIED',
    uid + ' ' + mode + ': ' + JSON.stringify(result));
  const claims = (await auth.getUser(uid)).customClaims || {};
  assert.equal(claims.migOrderReadRecord, undefined, uid + ' read claim must remain absent');
  assert.equal(claims.migUploadOrder, undefined, uid + ' upload claim must remain absent');
}

async function allow(uid: string, token: string, mode: 'read' | 'upload') {
  const grantKey = mode === 'read' ? 'migOrderReadRecord' : 'migUploadOrder';
  let claims: Record<string, unknown> = {};
  // Ghi hồ sơ erp_users kích hoạt syncErpUserAccess (và syncDeptChatRooms) chạy nền. Nếu trigger đó
  // chạy trễ, nó có thể ghi đè claim ngay sau khi grant vừa cấp. Chờ trigger xong rồi xin cấp lại,
  // tối đa 3 lần; quyền cấp vẫn phải thành công và claim phải đúng.
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await invoke(token, mode);
    assert.equal(result.status, 200, uid + ' ' + mode + ': ' + JSON.stringify(result));
    assert.equal(result.body.result?.recordId, recordId);
    claims = (await auth.getUser(uid)).customClaims || {};
    if (claims[grantKey] === recordId) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  if (mode === 'read') {
    assert.equal(claims.migOrderReadRecord, recordId);
    assert.equal(claims.migOrderReadEntity, 'MSG');
  } else {
    assert.equal(claims.migUploadOrder, recordId);
    assert.equal(claims.migUploadOrderEntity, 'MSG');
  }
}

async function main() {
  await db.collection('erp_order_shipments').doc(recordId).set({
    id: recordId, entity: 'MSG', updatedByUid: 'owner-qa',
  });

  // Unauthorized token from another application in shared Auth: no MIG profile.
  const foreign = await person('ord-foreign-admin', 'ord-foreign@qa.invalid', {
    admin: true, role: 'SUPREME_ADMIN',
  });
  await deny('ord-foreign-admin', foreign, 'read');
  await deny('ord-foreign-admin', foreign, 'upload');

  // Persisted HR staff remains ordinary regardless of stale project-wide flags.
  const hr = await person('ord-hr', 'ord-hr@qa.invalid', {
    admin: true, role: 'SUPREME_ADMIN',
  }, { role: 'STAFF', dept: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG' });
  await deny('ord-hr', hr, 'read');
  await deny('ord-hr', hr, 'upload');

  // UID profile email mismatch is not a verified MIG identity.
  const mismatch = await person('ord-mismatch', 'ord-mismatch@qa.invalid', {
    admin: true, role: 'SUPREME_ADMIN',
  }, {
    email: 'different-person@qa.invalid', role: 'SUPREME_ADMIN',
    dept: 'BAN_TONG_GIAM_DOC', entity: 'ALL',
  });
  await deny('ord-mismatch', mismatch, 'read');

  // CUSTOMER UID precedence forbids fallback to another indexed STAFF record.
  await db.collection('erp_user_by_email').doc('ord-customer@qa.invalid').set({
    email: 'ord-customer@qa.invalid', profileId: 'legacy-ord-customer',
  });
  await db.collection('erp_users').doc('legacy-ord-customer').set({
    email: 'ord-customer@qa.invalid', status: 'ACTIVE', accountKind: 'STAFF',
    role: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL',
  });
  const customer = await person('ord-customer', 'ord-customer@qa.invalid', {
    admin: true,
  }, { kind: 'CUSTOMER', role: 'STAFF', dept: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MSG' });
  await deny('ord-customer', customer, 'read');

  // Active persisted Board and Warehouse staff preserve normal business access.
  const board = await person('ord-board', 'ord-board@qa.invalid', {
    role: 'STAFF',
  }, { role: 'SUPREME_ADMIN', dept: 'BAN_TONG_GIAM_DOC', entity: 'MIG' });
  await allow('ord-board', board, 'read');

  const warehouse = await person('ord-warehouse', 'ord-warehouse@qa.invalid', {
    role: 'STAFF',
  }, { role: 'STAFF', dept: 'PHONG_MUA_HANG_KHO', entity: 'MSG' });
  await allow('ord-warehouse', warehouse, 'upload');

  // Verified email-index legacy profile (UID doc absent) remains accepted.
  await db.collection('erp_user_by_email').doc('ord-legacy@qa.invalid').set({
    email: 'ord-legacy@qa.invalid', profileId: 'ord-legacy-profile',
  });
  await db.collection('erp_users').doc('ord-legacy-profile').set({
    id: 'ord-legacy-profile', email: 'ord-legacy@qa.invalid',
    status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF',
    departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', entity: 'MSG',
  });
  const legacy = await person('ord-legacy', 'ord-legacy@qa.invalid', {});
  await allow('ord-legacy', legacy, 'read');

  // Fresh Auth email verification must override an old verified ID token.
  const deverify = await person('ord-deverify', 'ord-deverify@qa.invalid', {},
    { role: 'STAFF', dept: 'PHONG_MUA_HANG_KHO', entity: 'MSG' });
  await auth.updateUser('ord-deverify', { emailVerified: false });
  await deny('ord-deverify', deverify, 'upload');

  // Lưu đồ V10.03 bước IV: PO của khách / hợp đồng đã ký lưu theo hợp đồng (erp_contracts).
  // Hợp đồng cũ thiếu entity được coi là MIG như rules.
  const contractId = 'ct-order-grant-p0';
  await db.collection('erp_contracts').doc(contractId).set({ id: contractId, code: 'HD-P0' });
  const contractCall = async (token: string) => {
    const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/grantOrderUpload`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data: {
        collectionName: 'erp_contracts', recordId: contractId, mode: 'upload',
        files: [{ leaf: 'hopdongky01', contentType: 'application/pdf', size: 2048 }],
      } }),
    });
    return { status: response.status, body: JSON.parse(await response.text()) as Result['body'] };
  };
  const sales = await person('ord-sales', 'ord-sales@qa.invalid', { role: 'STAFF' },
    { role: 'STAFF', dept: 'PHONG_KINH_DOANH', entity: 'MIG' });
  let salesClaims: Record<string, unknown> = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await contractCall(sales);
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.equal(result.body.result?.storagePrefix, `mig-orders/MIG/${contractId}/ord-sales/`);
    salesClaims = (await auth.getUser('ord-sales')).customClaims || {};
    if (salesClaims.migUploadOrder === contractId) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  assert.equal(salesClaims.migUploadOrderCollection, 'erp_contracts');
  assert.equal(salesClaims.migUploadOrderEntity, 'MIG');
  const buyer = await person('ord-buyer-ct', 'ord-buyer-ct@qa.invalid', {},
    { role: 'STAFF', dept: 'PHONG_MUA_HANG_KHO', entity: 'MIG' });
  const buyerResult = await contractCall(buyer);
  assert.equal(buyerResult.body.error?.status, 'PERMISSION_DENIED', JSON.stringify(buyerResult));

  console.log('orderGrant.security.emulator.test.ts: passed (Auth + named Firestore + Functions Emulator)');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
