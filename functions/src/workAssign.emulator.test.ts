/**
 * writeWorkAssign trên Auth + Firestore có tên + Functions Emulator: nối dây callable (xác thực, tìm trưởng phòng, giao dịch).
 * Ca quyền chi tiết ở workAssign.test.ts. Chỉ chạy với firebase emulators:exec --project demo-mig-rules.
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== PROJECT) throw new Error('Refusing non-demo GCLOUD_PROJECT');

const app = initializeApp({ projectId: PROJECT }, 'work-assign');
const auth = getAuth(app);
const db = getFirestore(app, 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156');

async function person(uid: string, departmentCode: string, extra: Record<string, unknown> = {}): Promise<string> {
  const email = `${uid}@mig.com.vn`;
  await db.collection('erp_users').doc(uid).set({ id: uid, email, fullName: uid, title: '', status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode, entity: 'MIG', ...extra });
  await auth.createUser({ uid, email, emailVerified: true });
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: await auth.createCustomToken(uid), returnSecureToken: true }),
  });
  return ((await res.json()) as { idToken: string }).idToken;
}

async function call(token: string | null, data: Record<string, unknown>) {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(`http://127.0.0.1:5001/${PROJECT}/asia-southeast1/writeWorkAssign`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }),
    });
    const raw = await res.text();
    const body = (raw.startsWith('{') ? JSON.parse(raw) : {}) as { result?: { saved: number; notices: unknown[] }; error?: { status: string } };
    if (res.status === 404 && !body.error && attempt < 12) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return body;
  }
}

async function main() {
  const troly = await person('wae-troly', 'BAN_TONG_GIAM_DOC');
  const tp = await person('wae-tp', 'PHONG_CSKH_BAO_HANH', { role: 'DEPT_HEAD' });
  const nv = await person('wae-nv', 'PHONG_CSKH_BAO_HANH');
  await person('wae-kiem', 'PHONG_KINH_DOANH');
  // Quyền trưởng phòng kiêm nhiệm do máy chủ tính từ hồ sơ nhân sự (ghi tay sẽ bị trigger xóa).
  await db.collection('erp_employees').doc('wae-e-kiem').set({
    fullName: 'wae-kiem', entity: 'MIG', profileId: 'wae-kiem',
    secondments: [{
      id: 'wae-s1', personName: 'wae-kiem', hostEntity: 'MIG', hostUnit: 'Trung tâm Nghiên cứu PTSP', hostTitle: 'Trưởng Trung tâm', kind: 'KIEM_NHIEM',
      hostDepartmentCodes: ['TT_NC_PTSP'], effectiveFrom: '2026-01-01', status: 'ACTIVE', confirmed: true,
    }],
  });
  const linh = await person('wae-linh', 'PHONG_HANH_CHINH_NHAN_SU', { role: 'SUPREME_ADMIN', entity: 'ALL' });
  const form = { action: 'create', title: 'Việc thử', dueIso: '2099-01-01', sourceKind: 'OTHER', coordUids: [] };

  assert.equal((await call(null, { ...form, batchId: 'waebatch00', targetUids: ['wae-nv'] })).error?.status, 'UNAUTHENTICATED');
  assert.equal((await call(nv, { ...form, batchId: 'waebatch01', targetUids: ['wae-tp'] })).error?.status, 'PERMISSION_DENIED');
  // Ca thật: hồ sơ SUPREME_ADMIN, phòng Hành chính, pháp nhân ALL, token không có claim admin.
  assert.equal((await call(linh, { ...form, batchId: 'waebatch04', targetUids: ['wae-tp', 'wae-nv'] })).result?.saved, 2);
  // Tài khoản cũ nối qua email: thông báo gửi tới uid đăng nhập, không phải mã hồ sơ.
  await auth.createUser({ uid: 'wae-cu-uid', email: 'wae-cu@mig.com.vn', emailVerified: true });
  await db.collection('erp_users').doc('wae-cu-hoso').set({ id: 'wae-cu-hoso', email: 'wae-cu@mig.com.vn', fullName: 'Cũ', status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', departmentCode: 'PHONG_CSKH_BAO_HANH', entity: 'ALL' });
  const old = await call(linh, { ...form, batchId: 'waebatch05', targetUids: ['wae-cu-hoso'] });
  assert.deepEqual((old.result?.notices as Array<{ uids: string[] }>)[0].uids, ['wae-cu-uid']);
  const dept = await call(troly, { ...form, batchId: 'waebatch02', targetDept: 'PHONG_CSKH_BAO_HANH', targetEntity: 'MIG' });
  assert.equal(dept.result?.saved, 1, JSON.stringify(dept));
  assert.equal(dept.result?.notices.length, 1);
  const ref = db.collection('erp_projects').doc('viec-waebatch02-1');
  assert.equal((await ref.get()).get('assigneeUid'), 'wae-tp');
  assert.equal((await call(tp, { action: 'reassign', id: ref.id, toUid: 'wae-nv' })).result?.saved, 1);
  assert.equal((await call(nv, { action: 'complete', id: ref.id })).result?.saved, 1);
  assert.equal((await call(nv, { action: 'confirm', id: ref.id })).error?.status, 'PERMISSION_DENIED');
  assert.equal((await call(troly, { action: 'confirm', id: ref.id })).result?.saved, 1);
  assert.equal((await ref.get()).get('status'), 'DONE');
  // Trưởng Ban đang giữ quyền Admin tối cao (không còn vai trò DEPT_HEAD) vẫn nhận được việc giao cho phòng.
  await person('wae-khanh', 'KHOI_RD_CONG_NGHE', { role: 'SUPREME_ADMIN', title: 'Trưởng Ban Công nghệ' });
  const ban = await call(troly, { ...form, batchId: 'waebatch06', targetDept: 'KHOI_RD_CONG_NGHE', targetHeadUid: 'wae-khanh', targetEntity: 'MIG' });
  assert.equal(ban.result?.saved, 1, JSON.stringify(ban));
  assert.equal((await db.collection('erp_projects').doc('viec-waebatch06-1').get()).get('assigneeUid'), 'wae-khanh');
  // Trưởng phòng kiêm nhiệm (extraDeptHeadUntil) nhận việc giao cho phòng.
  for (let i = 0; i < 40 && !(await db.collection('erp_users').doc('wae-kiem').get()).get('extraDeptHeadUntil')?.TT_NC_PTSP; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await call(troly, { ...form, batchId: 'waebatch03', targetDept: 'TT_NC_PTSP', targetEntity: 'MIG' });
  assert.equal((await db.collection('erp_projects').doc('viec-waebatch03-1').get()).get('assigneeUid'), 'wae-kiem');
  console.log('workAssign.emulator: OK');
}

main().catch((error) => { console.error(error); process.exit(1); });
