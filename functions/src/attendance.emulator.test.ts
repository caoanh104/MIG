/**
 * writeAttendance trên Auth + Firestore có tên + Functions Emulator: nối dây callable (xác thực, giao dịch, ghi).
 * Các ca quyền chi tiết ở attendance.rules.test.ts (cùng lõi attendanceWrite.ts).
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

const app = initializeApp({ projectId: PROJECT }, 'att-write');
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

async function call(token: string | null, writes: unknown[]) {
  const url = `http://127.0.0.1:5001/${PROJECT}/${REGION}/writeAttendance`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ data: { writes } }),
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) as { result?: { saved?: number }; error?: { status?: string } } : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return body;
  }
  throw new Error('writeAttendance unavailable in Functions Emulator');
}

async function person(uid: string, email: string, departmentCode: string, role = 'STAFF') {
  await db.collection('erp_users').doc(uid).set({
    id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role, departmentCode, entity: 'MIG',
  });
  await auth.createUser({ uid, email, emailVerified: true });
  return idToken(uid);
}

function leave(id: string, owner: string) {
  return {
    id, kind: 'LEAVE', entity: 'MIG', personKey: owner, ownerUid: owner, profileId: owner, employeeName: 'Nhan su thu',
    departmentCode: 'PHONG_KINH_DOANH', leaveType: 'PHEP_NAM', from: '2026-12-14', to: '2026-12-14', days: 1, year: 2026,
    reason: 'Viec rieng', status: 'CHO_QUAN_LY', createdByUid: owner, updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

async function main() {
  const staff = await person('att-staff', 'att.staff@qa.invalid', 'PHONG_KINH_DOANH');
  const hr = await person('att-hr', 'att.hr@qa.invalid', 'PHONG_HANH_CHINH_NHAN_SU');

  const noAuth = await call(null, [{ id: 'lv-emu-0', data: leave('lv-emu-0', 'att-staff'), merge: false }]);
  assert.equal(noAuth.error?.status, 'UNAUTHENTICATED');

  const mine = await call(staff, [{ id: 'lv-emu-1', data: leave('lv-emu-1', 'att-staff'), merge: false }]);
  assert.equal(mine.result?.saved, 1, JSON.stringify(mine));
  assert.equal((await db.collection('erp_attendance').doc('lv-emu-1').get()).get('status'), 'CHO_QUAN_LY');

  const forOther = await call(staff, [{ id: 'lv-emu-2', data: leave('lv-emu-2', 'att-hr'), merge: false }]);
  assert.equal(forOther.error?.status, 'PERMISSION_DENIED');
  assert.equal((await db.collection('erp_attendance').doc('lv-emu-2').get()).exists, false);

  const sheet = {
    id: 'sh-emu-1', kind: 'SHEET', entity: 'MIG', personKey: 'att-staff', ownerUid: 'att-staff', profileId: 'att-staff',
    employeeName: 'Nhan su thu', departmentCode: 'PHONG_KINH_DOANH', yearMonth: '2026-12', days: `${'C'.repeat(20)}${'.'.repeat(11)}`,
    note: '', updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const bad = await call(staff, [{ id: sheet.id, data: sheet, merge: false }]);
  assert.equal(bad.error?.status, 'PERMISSION_DENIED');
  const good = await call(hr, [{ id: sheet.id, data: sheet, merge: false }, { id: 'sh-emu-2', data: { ...sheet, id: 'sh-emu-2' }, merge: false }]);
  assert.equal(good.result?.saved, 2, JSON.stringify(good));

  const stale = await call(hr, [{ id: sheet.id, data: { ...sheet, note: 'sua' }, merge: true, ifMatch: '2025-01-01T00:00:00.000Z' }]);
  assert.equal(stale.error?.status, 'ABORTED');
  assert.equal((await db.collection('erp_attendance').doc(sheet.id).get()).get('note'), '');

  const garbage = await call(hr, [{ id: 'a/b', data: sheet, merge: false }]);
  assert.equal(garbage.error?.status, 'INVALID_ARGUMENT');

  await auth.updateUser('att-staff', { disabled: true });
  const disabled = await call(staff, [{ id: 'lv-emu-3', data: leave('lv-emu-3', 'att-staff'), merge: false }]);
  assert.equal(disabled.error?.status, 'PERMISSION_DENIED');

  console.log('attendance.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
