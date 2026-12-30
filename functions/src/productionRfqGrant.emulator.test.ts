/**
 * Grant tài liệu yêu cầu báo giá trên Auth + Firestore có tên + Functions Emulator.
 * Chỉ chạy với firebase emulators:exec --project demo-mig-rules.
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

const app = initializeApp({ projectId: PROJECT }, 'rfq-grant');
const auth = getAuth(app);
const db = getFirestore(app, DB);
const leadId = 'lead-rfq-emu';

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
  const data = await res.json() as { idToken?: string };
  assert.ok(res.ok && data.idToken, JSON.stringify(data));
  return data.idToken;
}

async function invoke(
  token: string,
  id: string,
  mode: 'read' | 'upload',
  files?: Array<{ leaf: string; contentType: string; size: number }>
): Promise<Result> {
  const data = {
    leadId: id,
    mode,
    files: files ?? (mode === 'upload' ? [{ leaf: 'bangve001.png', contentType: 'image/png', size: 2048 }] : []),
  };
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/grantProductionRfqFile`;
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
  throw new Error('grantProductionRfqFile unavailable in Functions Emulator');
}

async function person(
  uid: string,
  email: string,
  claims: Record<string, unknown>,
  profile: { role: string; dept: string; entity: string; status?: string }
) {
  const status = profile.status || 'ACTIVE';
  const write = () => db.collection('erp_users').doc(uid).set({
    id: uid,
    email,
    status,
    accountKind: 'STAFF',
    role: profile.role,
    departmentCode: profile.dept,
    entity: profile.entity,
  });
  if (status === 'ACTIVE') await write();
  await auth.createUser({ uid, email, emailVerified: true });
  if (Object.keys(claims).length > 0) await auth.setCustomUserClaims(uid, claims);
  const token = await idToken(uid);
  if (status !== 'ACTIVE') await write();
  return token;
}

async function deny(uid: string, token: string, id: string, mode: 'read' | 'upload', status: string) {
  const before = (await auth.getUser(uid)).customClaims || {};
  const result = await invoke(token, id, mode);
  assert.equal(result.body.error?.status, status, uid + ' ' + mode + ' ' + id + ': ' + JSON.stringify(result));
  const after = (await auth.getUser(uid)).customClaims || {};
  assert.equal(after.migRfqUp, before.migRfqUp, uid + ' denial must not change the upload claim');
  assert.equal(after.migRfqRd, before.migRfqRd, uid + ' denial must not change the read claim');
}

async function allow(uid: string, token: string, id: string, mode: 'read' | 'upload', entity: string) {
  const grantKey = mode === 'read' ? 'migRfqRd' : 'migRfqUp';
  const entityKey = mode === 'read' ? 'migRfqRdEnt' : 'migRfqUpEnt';
  let claims: Record<string, unknown> = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await invoke(token, id, mode);
    assert.equal(result.status, 200, uid + ' ' + mode + ': ' + JSON.stringify(result));
    assert.equal(result.body.result?.leadId, id);
    assert.equal(result.body.result?.entity, entity);
    if (mode === 'upload') assert.equal(result.body.result?.storagePrefix, `mig-rfq/${entity}/${id}/${uid}/`);
    claims = (await auth.getUser(uid)).customClaims || {};
    if (claims[grantKey] === id && claims[entityKey] === entity) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  assert.equal(claims[grantKey], id);
  assert.equal(claims[entityKey], entity);
}

async function main() {
  await db.collection('erp_leads').doc(leadId).set({
    id: leadId,
    entity: 'MIG',
    companyName: 'Khach RFQ',
    productionRfqFiles: [{
      name: 'cu.png',
      storagePath: `mig-rfq/MIG/${leadId}/rfq-kd/bangve001.png`,
      contentType: 'image/png',
      size: 1200,
      uploaderUid: 'rfq-kd',
    }],
  });

  const sales = await person('rfq-kd', 'rfq-kd@qa.invalid', { migPcostUp: 'pcost-keep' }, {
    role: 'STAFF', dept: 'PHONG_KINH_DOANH', entity: 'MIG',
  });
  await allow('rfq-kd', sales, leadId, 'upload', 'MIG');
  await allow('rfq-kd', sales, leadId, 'read', 'MIG');
  const kept = (await auth.getUser('rfq-kd')).customClaims || {};
  assert.equal(kept.migPcostUp, 'pcost-keep', 'grant must keep unrelated claims');

  const sx = await person('rfq-sx', 'rfq-sx@qa.invalid', {}, {
    role: 'STAFF', dept: 'KHOI_SAN_XUAT_MES', entity: 'MIG',
  });
  await deny('rfq-sx', sx, leadId, 'upload', 'PERMISSION_DENIED');
  await allow('rfq-sx', sx, leadId, 'read', 'MIG');

  const qa = await person('rfq-qa', 'rfq-qa@qa.invalid', {}, {
    role: 'STAFF', dept: 'PHONG_QA_QC', entity: 'MIG',
  });
  await deny('rfq-qa', qa, leadId, 'upload', 'PERMISSION_DENIED');
  await deny('rfq-qa', qa, leadId, 'read', 'PERMISSION_DENIED');

  const foreign = await person('rfq-mvn', 'rfq-mvn@qa.invalid', {}, {
    role: 'STAFF', dept: 'PHONG_KINH_DOANH', entity: 'MVN',
  });
  await deny('rfq-mvn', foreign, leadId, 'upload', 'PERMISSION_DENIED');
  await deny('rfq-mvn', foreign, leadId, 'read', 'PERMISSION_DENIED');

  await deny('rfq-kd', sales, 'lead-missing', 'upload', 'NOT_FOUND');

  const locked = await person('rfq-locked', 'rfq-locked@qa.invalid', {}, {
    role: 'STAFF', dept: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'LOCKED',
  });
  await deny('rfq-locked', locked, leadId, 'upload', 'PERMISSION_DENIED');

  console.log('productionRfqGrant.emulator.test.ts: ok');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
