/**
 * Grant tệp NCR trên Auth + Firestore có tên + Functions emulator.
 * Chỉ project demo-mig-rules. Không ghi production.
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

const app = initializeApp({ projectId: PROJECT }, 'ncr-file-grant');
const auth = getAuth(app);
const db = getFirestore(app, DB);
const ncrId = 'ncr-grant-p0';

interface Result {
  status: number;
  body: { result?: Record<string, unknown>; error?: { status?: string; message?: string } };
}

async function idToken(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: custom, returnSecureToken: true })
  });
  const data = (await res.json()) as { idToken?: string };
  assert.ok(res.ok && data.idToken, JSON.stringify(data));
  return data.idToken;
}

async function invoke(token: string, mode: 'read' | 'upload', recordId = ncrId, files?: Array<Record<string, unknown>>): Promise<Result> {
  const data = {
    ncrId: recordId,
    mode,
    files: files || (mode === 'upload' ? [{ leaf: 'ncrfile01', contentType: 'image/png', size: 2048 }] : [])
  };
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/grantNcrFile`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data })
    });
    const raw = await response.text();
    const body = raw ? (JSON.parse(raw) as Result['body']) : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return { status: response.status, body };
  }
  throw new Error('grantNcrFile unavailable in Functions Emulator');
}

async function person(
  uid: string,
  email: string,
  claims: Record<string, unknown>,
  profile?: { email?: string; role: string; dept: string; entity: string; kind?: string; status?: string }
) {
  if (profile) {
    await db.collection('erp_users').doc(uid).set({
      id: uid,
      email: profile.email || email,
      status: profile.status || 'ACTIVE',
      accountKind: profile.kind || 'STAFF',
      role: profile.role,
      departmentCode: profile.dept,
      entity: profile.entity
    });
  }
  await auth.createUser({ uid, email, emailVerified: true });
  if (Object.keys(claims).length > 0) await auth.setCustomUserClaims(uid, claims);
  return idToken(uid);
}

async function deny(uid: string, token: string, mode: 'read' | 'upload', status = 'PERMISSION_DENIED', recordId = ncrId) {
  const result = await invoke(token, mode, recordId);
  assert.equal(result.body.error?.status, status, uid + ' ' + mode + ': ' + JSON.stringify(result));
  const claims = (await auth.getUser(uid)).customClaims || {};
  assert.equal(claims.migNcrUp, undefined, uid + ' upload claim must remain absent');
  assert.equal(claims.migNcrRd, undefined, uid + ' read claim must remain absent');
}

async function main() {
  await db.collection('erp_ncr').doc(ncrId).set({
    id: ncrId,
    code: 'NCR-GRANT',
    entity: 'MSG',
    status: 'OPEN',
    title: 'Lỗi grant',
    defectFiles: []
  });

  const foreign = await person('ncr-foreign', 'ncr-foreign@qa.invalid', { admin: true, role: 'SUPREME_ADMIN' });
  await deny('ncr-foreign', foreign, 'read');
  await deny('ncr-foreign', foreign, 'upload');

  const customer = await person('ncr-customer', 'ncr-customer@qa.invalid', { admin: true }, {
    kind: 'CUSTOMER', role: 'STAFF', dept: 'PHONG_QA_QC', entity: 'MSG'
  });
  await deny('ncr-customer', customer, 'read');

  const other = await person('ncr-other-entity', 'ncr-other@qa.invalid', { role: 'STAFF' }, {
    role: 'STAFF', dept: 'PHONG_QA_QC', entity: 'MIG'
  });
  await deny('ncr-other-entity', other, 'upload');

  const qa = await person('ncr-qa', 'ncr-qa@qa.invalid', { role: 'STAFF', migUploadTicket: 'GY-0001' }, {
    role: 'STAFF', dept: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MSG'
  });
  let claims: Record<string, unknown> = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await invoke(qa, 'upload');
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.equal(result.body.result?.storagePrefix, `mig-ncr/MSG/${ncrId}/ncr-qa/`);
    claims = (await auth.getUser('ncr-qa')).customClaims || {};
    if (claims.migNcrUp === `MSG/${ncrId}`) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  assert.equal(claims.migNcrUp, `MSG/${ncrId}`);
  assert.equal(claims.migUploadTicket, 'GY-0001');

  const read = await invoke(qa, 'read');
  assert.equal(read.status, 200, JSON.stringify(read));
  claims = (await auth.getUser('ncr-qa')).customClaims || {};
  assert.equal(claims.migNcrRd, `MSG/${ncrId}`);
  assert.equal(claims.migNcrUp, `MSG/${ncrId}`);

  await db.collection('erp_ncr').doc(ncrId).update({ status: 'CLOSED' });
  const closedUpload = await invoke(qa, 'upload');
  assert.equal(closedUpload.body.error?.status, 'PERMISSION_DENIED', JSON.stringify(closedUpload));
  const closedRead = await invoke(qa, 'read');
  assert.equal(closedRead.status, 200, JSON.stringify(closedRead));

  await db.collection('erp_ncr').doc(ncrId).update({ status: 'PENDING_CLOSE' });
  const pending = await invoke(qa, 'upload');
  assert.equal(pending.body.error?.status, 'PERMISSION_DENIED', JSON.stringify(pending));

  const missing = await invoke(qa, 'upload', 'ncr-missing-1');
  assert.equal(missing.body.error?.status, 'NOT_FOUND', JSON.stringify(missing));

  await db.collection('erp_ncr').doc(ncrId).update({ status: 'OPEN' });
  const excel = await invoke(qa, 'upload', ncrId, [{
    leaf: 'sheet0001',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: 100
  }]);
  assert.equal(excel.body.error?.status, 'INVALID_ARGUMENT', JSON.stringify(excel));
  const huge = await invoke(qa, 'upload', ncrId, [{ leaf: 'ncrfile02', contentType: 'image/png', size: 10 * 1024 * 1024 + 1 }]);
  assert.equal(huge.body.error?.status, 'INVALID_ARGUMENT', JSON.stringify(huge));

  console.log('ncrFileGrant.emulator.test.ts: passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
