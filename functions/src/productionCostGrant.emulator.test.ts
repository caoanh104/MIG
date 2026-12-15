/**
 * Grant báo giá sản xuất trên Auth + Firestore có tên + Functions Emulator.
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

const app = initializeApp({ projectId: PROJECT }, 'pcost-grant');
const auth = getAuth(app);
const db = getFirestore(app, DB);
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const quoteId = 'pcost-emu-01';
const techId = 'pcost-emu-tech';
const oldId = 'pcost-emu-old';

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
  recordId: string,
  mode: 'read' | 'upload',
  files?: Array<{ leaf: string; contentType: string; size: number }>
): Promise<Result> {
  const data = {
    recordId,
    mode,
    files: files ?? (mode === 'upload' ? [{ leaf: 'bangtinh.xlsx', contentType: XLSX, size: 2048 }] : []),
  };
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/grantProductionCostFile`;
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
  throw new Error('grantProductionCostFile unavailable in Functions Emulator');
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
  // Hồ sơ bị khóa: lấy token trước khi ghi hồ sơ. Ghi trước thì syncErpUserAccess có thể đã
  // vô hiệu tài khoản lúc đăng nhập (USER_DISABLED), tùy tốc độ máy CI.
  if (status === 'ACTIVE') await write();
  await auth.createUser({ uid, email, emailVerified: true });
  if (Object.keys(claims).length > 0) await auth.setCustomUserClaims(uid, claims);
  const token = await idToken(uid);
  if (status !== 'ACTIVE') await write();
  return token;
}

async function deny(uid: string, token: string, recordId: string, mode: 'read' | 'upload', status: string) {
  const before = (await auth.getUser(uid)).customClaims || {};
  const result = await invoke(token, recordId, mode);
  assert.equal(result.body.error?.status, status, uid + ' ' + mode + ' ' + recordId + ': ' + JSON.stringify(result));
  const after = (await auth.getUser(uid)).customClaims || {};
  assert.equal(after.migPcostUp, before.migPcostUp, uid + ' denial must not change the upload claim');
  assert.equal(after.migPcostRd, before.migPcostRd, uid + ' denial must not change the read claim');
}

async function allow(
  uid: string,
  token: string,
  recordId: string,
  mode: 'read' | 'upload',
  entity: string,
  scope?: 'record' | 'own'
) {
  const grantKey = mode === 'read' ? 'migPcostRd' : 'migPcostUp';
  const entityKey = mode === 'read' ? 'migPcostRdEnt' : 'migPcostUpEnt';
  let claims: Record<string, unknown> = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await invoke(token, recordId, mode);
    assert.equal(result.status, 200, uid + ' ' + mode + ': ' + JSON.stringify(result));
    assert.equal(result.body.result?.recordId, recordId);
    assert.equal(result.body.result?.entity, entity);
    if (mode === 'upload') assert.equal(result.body.result?.storagePrefix, `mig-pcost/${entity}/${recordId}/${uid}/`);
    if (mode === 'read') assert.equal(result.body.result?.readScope, scope);
    claims = (await auth.getUser(uid)).customClaims || {};
    if (claims[grantKey] === recordId && claims[entityKey] === entity && (mode !== 'read' || claims.migPcostRdScope === scope)) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  assert.equal(claims[grantKey], recordId);
  assert.equal(claims[entityKey], entity);
  if (mode === 'read') assert.equal(claims.migPcostRdScope, scope);
  return claims;
}

async function main() {
  await db.collection('erp_ecn').doc(quoteId).set({
    id: quoteId,
    recordKind: 'PRODUCTION_COST',
    costSource: 'SAN_XUAT',
    entity: 'MIG',
    status: 'DRAFT',
    attachments: [{
      name: 'gia.xlsx',
      storagePath: `mig-pcost/MIG/${quoteId}/pcost-former/bangtinh.xlsx`,
      contentType: XLSX,
      size: 100,
      uploaderUid: 'pcost-former',
    }],
  });
  await db.collection('erp_ecn').doc(techId).set({
    id: techId,
    recordKind: 'PRODUCTION_COST',
    costSource: 'CONG_NGHE',
    entity: 'MIG',
    status: 'DRAFT',
  });
  await db.collection('erp_ecn').doc(oldId).set({
    id: oldId,
    recordKind: 'PRODUCTION_COST',
    entity: 'MIG',
    status: 'DRAFT',
  });

  const foreign = await person('pcost-foreign', 'pcost-foreign@qa.invalid', {
    admin: true, role: 'SUPREME_ADMIN',
  }, { role: 'STAFF', dept: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG' });
  await deny('pcost-foreign', foreign, quoteId, 'upload', 'PERMISSION_DENIED');
  await deny('pcost-foreign', foreign, quoteId, 'read', 'PERMISSION_DENIED');

  const sx = await person('pcost-sx', 'pcost-sx@qa.invalid', { migUploadOrder: 'plan-1' }, {
    role: 'STAFF', dept: 'KHOI_SAN_XUAT_MES', entity: 'MIG',
  });
  const uploaded = await allow('pcost-sx', sx, quoteId, 'upload', 'MIG');
  assert.equal(uploaded.migUploadOrder, 'plan-1');
  await allow('pcost-sx', sx, oldId, 'upload', 'MIG');
  await deny('pcost-sx', sx, techId, 'upload', 'PERMISSION_DENIED');

  const badType = await invoke(sx, quoteId, 'upload', [{ leaf: 'bangtinh.xlsx', contentType: 'text/plain', size: 20 }]);
  assert.equal(badType.body.error?.status, 'INVALID_ARGUMENT', JSON.stringify(badType));
  const tooBig = await invoke(sx, quoteId, 'upload', [{ leaf: 'bangtinh.xlsx', contentType: XLSX, size: 10485760 }]);
  assert.equal(tooBig.body.error?.status, 'INVALID_ARGUMENT', JSON.stringify(tooBig));

  const otherEntity = await person('pcost-mvn', 'pcost-mvn@qa.invalid', {}, {
    role: 'STAFF', dept: 'KHOI_SAN_XUAT_MES', entity: 'MVN',
  });
  await deny('pcost-mvn', otherEntity, quoteId, 'upload', 'PERMISSION_DENIED');
  await deny('pcost-mvn', otherEntity, quoteId, 'read', 'PERMISSION_DENIED');

  const sales = await person('pcost-kd', 'pcost-kd@qa.invalid', {}, {
    role: 'STAFF', dept: 'PHONG_KINH_DOANH', entity: 'MIG',
  });
  await deny('pcost-kd', sales, quoteId, 'upload', 'PERMISSION_DENIED');
  await allow('pcost-kd', sales, quoteId, 'read', 'MIG', 'record');

  const qa = await person('pcost-qa', 'pcost-qa@qa.invalid', {}, {
    role: 'STAFF', dept: 'PHONG_QA_QC', entity: 'MIG',
  });
  await deny('pcost-qa', qa, quoteId, 'read', 'PERMISSION_DENIED');

  const former = await person('pcost-former', 'pcost-former@qa.invalid', {}, {
    role: 'STAFF', dept: 'PHONG_QA_QC', entity: 'MVN',
  });
  await allow('pcost-former', former, quoteId, 'read', 'MIG', 'own');
  await deny('pcost-former', former, quoteId, 'upload', 'PERMISSION_DENIED');

  const locked = await person('pcost-locked', 'pcost-locked@qa.invalid', {}, {
    role: 'STAFF', dept: 'KHOI_SAN_XUAT_MES', entity: 'MIG', status: 'LOCKED',
  });
  await deny('pcost-locked', locked, quoteId, 'upload', 'PERMISSION_DENIED');

  console.log('productionCostGrant.emulator.test.ts: passed');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
