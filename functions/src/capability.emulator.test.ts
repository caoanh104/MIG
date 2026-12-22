/**
 * writeCapability / readCapability trên Auth + Firestore có tên + Functions Emulator: xác thực, giao dịch, ghi hồ sơ + phiếu
 * + mức xem tệp, lọc người xem. Ca quyền chi tiết ở capability.test.ts.
 * Chỉ chạy với firebase emulators:exec --project demo-mig-rules.
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DB = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== PROJECT) throw new Error('Refusing non-demo GCLOUD_PROJECT');

const app = initializeApp({ projectId: PROJECT }, 'capability');
const auth = getAuth(app);
const db = getFirestore(app, DB);

type Row = Record<string, unknown>;
type Body = { result?: Row; error?: { status?: string; message?: string } };

async function idToken(uid: string): Promise<string> {
  const custom = await auth.createCustomToken(uid);
  const res = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const data = await res.json() as { idToken?: string };
  assert.ok(res.ok && data.idToken, JSON.stringify(data));
  return data.idToken;
}

async function call(name: string, token: string | null, data: unknown): Promise<Body> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await fetch(`http://127.0.0.1:5001/${PROJECT}/asia-southeast1/${name}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }),
    });
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) as Body : {};
    if (response.status === 404 && !body.error && attempt < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    return body;
  }
  throw new Error(`${name} unavailable in Functions Emulator`);
}

async function person(uid: string, departmentCode: string, extra: Row = {}) {
  const email = `${uid}@qa.invalid`;
  await db.collection('erp_users').doc(uid).set({ id: uid, email, fullName: uid, status: 'ACTIVE', accountKind: 'STAFF', role: 'STAFF', roleCode: 'STAFF', departmentCode, entity: 'MIG', ...extra });
  await auth.createUser({ uid, email, emailVerified: true });
  return idToken(uid);
}

const docsOf = (b: Body) => (b.result?.docs || []) as Row[];

async function main() {
  const vp = await person('cp-vp', 'PHONG_HANH_CHINH_NHAN_SU');
  const kd = await person('cp-kd', 'PHONG_KINH_DOANH', { role: 'DEPT_HEAD' });
  const tgd = await person('cp-tgd', 'BAN_TONG_GIAM_DOC');
  // Như hệ thống thật: Văn phòng có role SUPREME_ADMIN, entity ALL (hàm syncErpUserAccess không tự cấp claim admin).
  const vpQt = await person('cp-vpqt', 'PHONG_HANH_CHINH_NHAN_SU', { role: 'SUPREME_ADMIN', roleCode: 'SUPREME_ADMIN', entity: 'ALL' });
  const path = 'library/MIG/lib-cpemu0001/v1-iso.pdf';
  await db.collection('erp_library_files').doc('lib-cpemu0001').set({
    id: 'lib-cpemu0001', kind: 'LIBRARY_FILE', entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', folder: 'Hồ sơ năng lực', title: 'ISO', viewLevel: 'PHONG_BAN',
    deptCodes: [], viewerUids: [], createdByUid: 'cp-vp', uploadSource: 'CAPABILITY_FORM', status: 'ACTIVE', currentRev: 1, versions: [{ rev: 1, path, name: 'iso.pdf', size: 9, contentType: 'application/pdf' }],
  });
  const fields = { title: 'ISO 9001', category: 'ISO', certNumber: 'EMU-1', issuer: 'QUACERT', issuedOn: '2025-01-10', expiresOn: '2028-01-09', noExpiry: false, scope: '', file: { fileId: 'lib-cpemu0001', path } };
  const submit = { action: 'submit', entity: 'MIG', kind: 'NEW', fields, changeNote: '' };

  assert.equal((await call('writeCapability', null, submit)).error?.status, 'UNAUTHENTICATED');
  assert.equal((await call('readCapability', null, {})).error?.status, 'UNAUTHENTICATED');
  assert.equal((await call('writeCapability', kd, submit)).error?.status, 'PERMISSION_DENIED');

  const created = await call('writeCapability', vp, submit);
  const id = String(created.result?.id || '');
  assert.match(id, /^cap-/, JSON.stringify(created));
  const doc = () => db.collection('erp_capability_docs').doc(id).get();
  assert.equal((await doc()).get('draft.state'), 'PENDING');
  assert.equal((await db.collection('erp_approvals').doc(`apr-doc-${id}-1`).get()).get('status'), 'Chờ phê duyệt');
  assert.equal(docsOf(await call('readCapability', kd, {})).length, 0, 'KD không thấy bản nháp');
  assert.equal(docsOf(await call('readCapability', tgd, {})).length, 1);

  // Bản scan nháp: kiêm nhiệm Văn phòng mở được qua hồ sơ, không mở được nếu không nêu hồ sơ; KD không mở được.
  // Quyền kiêm nhiệm do máy chủ tính từ erp_employees (syncDeptChatRooms xóa giá trị ghi tay), nên tạo đúng nguồn rồi chờ.
  const kiem = await person('cp-kiem', 'PHONG_QA_QC');
  await db.collection('erp_employees').doc('cp-e-kiem').set({ fullName: 'cp-kiem', entity: 'MIG', profileId: 'cp-kiem', secondments: [{
    id: 's1', personName: 'cp-kiem', hostEntity: 'MIG', hostUnit: 'Văn phòng', hostTitle: 'Kiêm nhiệm', kind: 'KIEM_NHIEM',
    hostDepartmentCodes: ['PHONG_HANH_CHINH_NHAN_SU'], effectiveFrom: '2026-01-01', status: 'ACTIVE', confirmed: true,
  }] });
  for (let i = 0; !(await db.collection('erp_users').doc('cp-kiem').get()).get('extraDeptUntil.PHONG_HANH_CHINH_NHAN_SU'); i += 1) {
    assert.ok(i < 75, 'hết giờ chờ đồng bộ kiêm nhiệm');
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  const openAs = async (token: string, withDoc: boolean) => {
    const r = await call('grantLibraryFile', token, { mode: 'download', fileId: 'lib-cpemu0001', path, ...(withDoc ? { capabilityId: id } : {}) });
    return r.error?.status || 'OK';
  };
  assert.equal(await openAs(kiem, false), 'PERMISSION_DENIED');
  assert.equal(await openAs(kd, true), 'PERMISSION_DENIED');
  // Không có khóa ký thật thì bước ký URL báo INTERNAL; điều cần kiểm là đã qua bước xét quyền.
  assert.notEqual(await openAs(kiem, true), 'PERMISSION_DENIED');

  const decide = { action: 'decide', id, ifMatch: (await doc()).get('updatedAt'), decision: 'APPROVE', reason: '' };
  assert.equal((await call('writeCapability', vp, decide)).error?.status, 'PERMISSION_DENIED');
  assert.equal((await call('writeCapability', vpQt, decide)).error?.status, 'PERMISSION_DENIED', 'role SUPREME_ADMIN không claim thì không duyệt');
  const flags = (await call('readCapability', vpQt, {})).result;
  assert.deepEqual([flags?.canSubmit, flags?.canDecide, flags?.entities], [true, false, ['MIG', 'MVN', 'MSG']]);
  // Bấm duyệt hai lần cùng lúc: chỉ một lần được ghi.
  const twice = await Promise.all([call('writeCapability', tgd, decide), call('writeCapability', tgd, decide)]);
  assert.equal(twice.filter((r) => r.result).length, 1, JSON.stringify(twice));
  assert.equal((await doc()).get('current.certNumber'), 'EMU-1');
  assert.equal((await doc()).get('past').length, 0);
  assert.equal((await db.collection('erp_library_files').doc('lib-cpemu0001').get()).get('viewLevel'), 'NOI_BO');
  const kdDocs = docsOf(await call('readCapability', kd, {}));
  assert.equal(kdDocs.length, 1);
  assert.deepEqual([kdDocs[0].draft, kdDocs[0].history], [null, []]);

  // Khóa Auth: token cũ còn hạn cũng không dùng được.
  await auth.updateUser('cp-vp', { disabled: true });
  assert.equal((await call('writeCapability', vp, submit)).error?.status, 'PERMISSION_DENIED');
  assert.equal((await call('readCapability', vp, {})).error?.status, 'PERMISSION_DENIED');
  console.log('capability.emulator.test.ts: passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
