/**
 * writeOfficeAdmin (Mục 27), writeOfficeRegister (Mục 26), writeHrOffice (Mục 25) và writeAssetOffice (Mục 17) trên Auth + Firestore có tên + Functions Emulator:
 * nối dây callable (xác thực, giao dịch, ghi). Ca quyền chi tiết ở firestore.rules.test.ts, officeRegister.rules.test.ts
 * và officeAssets.rules.test.ts.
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

const app = initializeApp({ projectId: PROJECT }, 'office-write');
const auth = getAuth(app);
const db = getFirestore(app, DB);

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

async function call(name: string, token: string | null, writes: unknown[], extra: Record<string, unknown> = {}) {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/${name}`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ data: { writes, ...extra } }),
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) as { result?: { saved?: number }; error?: { status?: string } } : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return body;
  }
  throw new Error(`${name} unavailable in Functions Emulator`);
}

async function person(uid: string, email: string, departmentCode: string, role = 'STAFF') {
  await db.collection('erp_users').doc(uid).set({
    id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role, roleCode: role, departmentCode, entity: 'MIG',
  });
  await auth.createUser({ uid, email, emailVerified: true });
  return idToken(uid);
}

const stamp = '2026-12-15T01:00:00.000Z';

function meeting(id: string, owner: string) {
  return {
    id, kind: 'MEETING', entity: 'MIG', ownerUid: owner, title: 'Hop giao ban', status: 'SCHEDULED',
    departmentCode: 'PHONG_KINH_DOANH', participantUids: [owner], totalVnd: 0, confidential: false, createdAt: stamp, updatedAt: stamp,
  };
}

function reg(id: string, uid: string, extra: Record<string, unknown>) {
  const counter = extra.kind === 'COUNTER';
  return {
    id, entity: 'MIG', year: '2026', summary: counter ? '' : 'Trich yeu thu', note: '', uids: counter ? [] : [uid],
    createdByUid: uid, createdByName: uid, createdAt: stamp, updatedAt: stamp, updatedBy: uid, ...extra,
  };
}

async function main() {
  const staff = await person('ow-staff', 'ow.staff@qa.invalid', 'PHONG_KINH_DOANH');
  const clerk = await person('ow-vt', 'ow.vt@qa.invalid', 'PHONG_HANH_CHINH_NHAN_SU');

  // Mục 27
  const noAuth = await call('writeOfficeAdmin', null, [{ id: 'ow-m0', data: meeting('ow-m0', 'ow-staff'), merge: false }]);
  assert.equal(noAuth.error?.status, 'UNAUTHENTICATED');
  const mine = await call('writeOfficeAdmin', staff, [{ id: 'ow-m1', data: meeting('ow-m1', 'ow-staff'), merge: false }]);
  assert.equal(mine.result?.saved, 1, JSON.stringify(mine));
  assert.equal((await db.collection('erp_office_admin').doc('ow-m1').get()).get('status'), 'SCHEDULED');
  const other = await call('writeOfficeAdmin', staff, [{ id: 'ow-m2', data: meeting('ow-m2', 'ow-vt'), merge: false }]);
  assert.equal(other.error?.status, 'PERMISSION_DENIED');
  assert.equal((await db.collection('erp_office_admin').doc('ow-m2').get()).exists, false);
  const stale = await call('writeOfficeAdmin', staff, [{ id: 'ow-m1', data: { title: 'Doi' }, merge: true, ifMatch: '2025-01-01T00:00:00.000Z' }]);
  assert.equal(stale.error?.status, 'ABORTED');

  // Mục 26: vào sổ đến cùng sổ số, nguyên khối
  const counter = reg('MIG-2026-IN', 'ow-vt', { kind: 'COUNTER', book: 'IN', seq: 1, prefix: 'CV-MIG', status: 'OPEN', lastId: 'ow-in-1' });
  const incoming = reg('ow-in-1', 'ow-vt', {
    kind: 'IN', status: 'W', seq: 1, regNo: '01/2026', receivedOn: '2026-12-15', docNo: '12/UB', sender: 'Co quan thu',
    docType: 'CV', urgency: 'THUONG', secrecy: 'THUONG', assigneeUid: '', assigneeName: '', dueOn: '',
  });
  const denied = await call('writeOfficeRegister', staff, [{ id: counter.id, data: counter, merge: false, ifMatch: '' }, { id: incoming.id, data: incoming, merge: false, ifMatch: '' }]);
  assert.equal(denied.error?.status, 'PERMISSION_DENIED');
  assert.equal((await db.collection('erp_office_registers').doc('MIG-2026-IN').get()).exists, false);
  const ok = await call('writeOfficeRegister', clerk, [{ id: counter.id, data: counter, merge: false, ifMatch: '' }, { id: incoming.id, data: incoming, merge: false, ifMatch: '' }]);
  assert.equal(ok.result?.saved, 2, JSON.stringify(ok));
  const again = await call('writeOfficeRegister', clerk, [{ id: counter.id, data: counter, merge: false, ifMatch: '' }]);
  assert.equal(again.error?.status, 'ABORTED');
  const garbage = await call('writeOfficeRegister', clerk, [{ id: 'a/b', data: incoming, merge: false }]);
  assert.equal(garbage.error?.status, 'INVALID_ARGUMENT');

  // Mục 25: yêu cầu tuyển của phòng mình
  const hrReq = (id: string, dept: string) => ({
    id, kind: 'REQ', entity: 'MIG', status: 'D', dept, owner: 'ow-staff', viewers: [],
    body: { title: 'Ky su thu', note: 'Mo ta', qty: 1, reason: 'Thieu nguoi' }, by: 'ow-staff', at: stamp, up: stamp,
  });
  const hrOk = await call('writeHrOffice', staff, [{ id: 'ow-req-1', data: hrReq('ow-req-1', 'PHONG_KINH_DOANH'), merge: false, ifMatch: '' }]);
  assert.equal(hrOk.result?.saved, 1, JSON.stringify(hrOk));
  const hrOther = await call('writeHrOffice', staff, [{ id: 'ow-req-2', data: hrReq('ow-req-2', 'PHONG_QA_QC'), merge: false }]);
  assert.equal(hrOther.error?.status, 'PERMISSION_DENIED');
  const hrDup = await call('writeHrOffice', staff, [{ id: 'ow-req-1', data: hrReq('ow-req-1', 'PHONG_KINH_DOANH'), merge: false, ifMatch: '' }]);
  assert.equal(hrDup.error?.status, 'ABORTED');

  // Mục 17: phiếu sửa của chính mình, bộ đếm mã của hành chính
  const repair = (id: string, owner: string) => ({
    id, kind: 'REPAIR', entity: 'MIG', ownerUid: owner, ownerName: owner, departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Phong thu',
    title: 'Hong den', status: 'OPEN', assetId: 'ast-1', reason: 'Den khong sang', createdAt: stamp, updatedAt: stamp,
  });
  const aoNoAuth = await call('writeAssetOffice', null, [{ id: 'ow-oar-0', data: repair('ow-oar-0', 'ow-staff'), merge: false }]);
  assert.equal(aoNoAuth.error?.status, 'UNAUTHENTICATED');
  const aoMine = await call('writeAssetOffice', staff, [{ id: 'ow-oar-1', data: repair('ow-oar-1', 'ow-staff'), merge: false, ifMatch: '' }]);
  assert.equal(aoMine.result?.saved, 1, JSON.stringify(aoMine));
  assert.equal((await db.collection('erp_asset_office').doc('ow-oar-1').get()).get('status'), 'OPEN');
  const aoOther = await call('writeAssetOffice', staff, [{ id: 'ow-oar-2', data: repair('ow-oar-2', 'ow-vt'), merge: false }]);
  assert.equal(aoOther.error?.status, 'PERMISSION_DENIED');
  const aoCheck = await call('writeAssetOffice', staff, [{ id: 'ow-oar-3', data: repair('ow-oar-3', 'ow-staff'), merge: false }], { check: true });
  assert.equal(aoCheck.result?.saved, 0, JSON.stringify(aoCheck));
  assert.equal((await db.collection('erp_asset_office').doc('ow-oar-3').get()).exists, false);
  const ctr = {
    id: 'ctr-MIG', kind: 'COUNTER', entity: 'MIG', ownerUid: 'office-codes', ownerName: 'Ma', departmentCode: '', departmentName: '',
    title: 'Bo dem ma', status: 'ACTIVE', rev: 3, createdAt: stamp, updatedAt: stamp,
  };
  const ctrStaff = await call('writeAssetOffice', staff, [{ id: 'ctr-MIG', data: ctr, merge: false, ifMatch: '' }]);
  assert.equal(ctrStaff.error?.status, 'PERMISSION_DENIED');
  const ctrOk = await call('writeAssetOffice', clerk, [{ id: 'ctr-MIG', data: ctr, merge: false, ifMatch: '' }]);
  assert.equal(ctrOk.result?.saved, 1, JSON.stringify(ctrOk));
  const bump = await call('writeAssetOffice', clerk, [{ id: 'ctr-MIG', data: { rev: 5, updatedAt: '2026-12-15T02:00:00.000Z' }, merge: true, ifMatch: stamp }]);
  assert.equal(bump.result?.saved, 1, JSON.stringify(bump));
  const staleBump = await call('writeAssetOffice', clerk, [{ id: 'ctr-MIG', data: { rev: 7, updatedAt: '2026-12-15T03:00:00.000Z' }, merge: true, ifMatch: stamp }]);
  assert.equal(staleBump.error?.status, 'ABORTED');
  assert.equal((await db.collection('erp_asset_office').doc('ctr-MIG').get()).get('rev'), 5);

  await auth.updateUser('ow-vt', { disabled: true });
  const disabled = await call('writeOfficeRegister', clerk, [{ id: 'ow-seal', data: reg('ow-seal', 'ow-vt', { kind: 'SEAL', status: 'G', keeperUid: 'ow-vt', summary: 'Dau' }), merge: false }]);
  assert.equal(disabled.error?.status, 'PERMISSION_DENIED');

  console.log('officeWrite.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
