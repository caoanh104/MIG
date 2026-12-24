/**
 * Phân hệ 27: chạy đúng từng truy vấn mà màn hình phát ra (kèm orderBy, limit) với từng vai, trên rules thật.
 * GY-0026: hồ sơ SUPREME_ADMIN + phòng HC-NS nhưng token không có quyền quản trị bị từ chối truy vấn cả pháp nhân.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, setDoc, where, type Firestore } from 'firebase/firestore';
import { planOfficeWrites } from './functions/src/officeAdminWrite';
import { officeAccess, officeQueryPlans, tokenIsAdmin, type OfficeFilter } from './src/utils/officeAccess';
import { entitiesFor, newOffice, type OfficeActor } from './src/utils/officeAdmin';

const HCNS = 'PHONG_HANH_CHINH_NHAN_SU';
const BGD = 'BAN_TONG_GIAM_DOC';
const env = await initializeTestEnvironment({
  projectId: 'demo-mig-office-admin',
  firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
});
await env.clearFirestore();

interface Role { uid: string; dept: string; role?: string; entity?: string; claims?: Record<string, unknown>; linked?: boolean; noKind?: boolean }
const roles: Role[] = [
  { uid: 'gy26', dept: HCNS, role: 'SUPREME_ADMIN', entity: 'ALL' },
  { uid: 'admin', dept: HCNS, role: 'SUPREME_ADMIN', entity: 'ALL', claims: { admin: true } },
  { uid: 'admin-role', dept: BGD, role: 'SUPREME_ADMIN', entity: 'MIG', claims: { role: 'SUPREME_ADMIN' } },
  { uid: 'sa-kd', dept: 'PHONG_KINH_DOANH', role: 'SUPREME_ADMIN', entity: 'ALL' },
  { uid: 'hc-nv', dept: HCNS, entity: 'MIG' },
  { uid: 'hc-nv-mvn', dept: HCNS, entity: 'MVN' },
  { uid: 'hc-nv-all', dept: HCNS, entity: 'ALL' },
  { uid: 'hc-tp', dept: HCNS, role: 'DEPT_HEAD', entity: 'MIG' },
  { uid: 'bgd-nv', dept: BGD, entity: 'MIG' },
  { uid: 'bgd-all', dept: BGD, entity: 'ALL', noKind: true },
  { uid: 'kd-nv', dept: 'PHONG_KINH_DOANH', entity: 'MIG' },
  { uid: 'kd-tp', dept: 'PHONG_KINH_DOANH', role: 'DEPT_HEAD', entity: 'MIG' },
  { uid: 'kt-nv', dept: 'PHONG_TAI_CHINH_KE_TOAN', entity: 'MIG' },
  { uid: 'kt-tp', dept: 'PHONG_TAI_CHINH_KE_TOAN', role: 'DEPT_HEAD', entity: 'ALL' },
  { uid: 'hc-mail', dept: HCNS, entity: 'MIG', linked: true },
  { uid: 'kd-mail', dept: 'PHONG_KINH_DOANH', entity: 'MVN', linked: true },
];
const mail = (role: Role) => `${role.uid}@mig.com.vn`;
const profileOf = (role: Role) => ({
  id: role.linked ? `p-${role.uid}` : role.uid, email: mail(role), fullName: role.uid, status: 'ACTIVE', departmentCode: role.dept, role: role.role || 'STAFF',
  ...(role.entity ? { entity: role.entity } : {}), ...(role.noKind ? {} : { accountKind: 'STAFF' }),
});
const row = (id: string, over: Record<string, unknown>) => ({
  id, kind: 'MEETING', entity: 'MIG', ownerUid: 'other', title: id, status: 'SCHEDULED', departmentCode: 'PHONG_KINH_DOANH',
  participantUids: ['other'], confidential: false, totalVnd: 0, createdAt: '2026-12-15T01:00:00.000Z', updatedAt: '2026-12-15T01:00:00.000Z', ...over,
});
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  for (const role of roles) {
    await setDoc(doc(db, 'erp_users', role.linked ? `p-${role.uid}` : role.uid), profileOf(role));
    if (role.linked) await setDoc(doc(db, 'erp_user_by_email', mail(role)), { profileId: `p-${role.uid}` });
  }
  for (const entity of ['MIG', 'MVN', 'MSG']) {
    const put = (id: string, over: Record<string, unknown>) => setDoc(doc(db, 'erp_office_admin', `${id}-${entity}`), row(`${id}-${entity}`, { entity, ...over }));
    await put('open', {});
    await put('secret', { confidential: true });
    await put('car', { kind: 'VEHICLE', status: 'ACTIVE' });
    await put('room', { kind: 'ROOM', status: 'ACTIVE' });
    await put('limit', { kind: 'THRESHOLD', status: 'ACTIVE', limitVnd: 1 });
    await put('claim', { kind: 'TRIP_CLAIM', status: 'PENDING' });
    await put('paid', { kind: 'TRIP_CLAIM', status: 'CHUYEN_KE_TOAN' });
    // Hồ sơ cũ thiếu trường: không được làm hỏng cả danh sách.
    const old: Record<string, unknown> = row(`old-${entity}`, { entity });
    ['confidential', 'participantUids', 'departmentCode', 'totalVnd'].forEach((key) => delete old[key]);
    await setDoc(doc(db, 'erp_office_admin', `old-${entity}`), old);
  }
  for (const role of roles) await setDoc(doc(db, 'erp_office_admin', `mine-${role.uid}`), row(`mine-${role.uid}`, { ownerUid: role.uid, participantUids: [role.uid], confidential: true }));
});

const dbFor = (role: Role) => env.authenticatedContext(role.uid, { email: mail(role), email_verified: true, ...role.claims }).firestore() as unknown as Firestore;
const list = async (db: Firestore, filters: OfficeFilter[]): Promise<string[] | null> => {
  try {
    const snap = await getDocs(query(collection(db, 'erp_office_admin'), ...filters.map((f) => where(f.field, f.op, f.value)), orderBy('updatedAt', 'desc'), limit(40)));
    return snap.docs.map((d) => d.id);
  } catch (error) {
    assert.equal((error as { code?: string }).code, 'permission-denied', String(error));
    return null;
  }
};
const accessOf = (role: Role) => officeAccess(profileOf(role), tokenIsAdmin({ email_verified: true, ...role.claims }));

let queries = 0;
for (const role of roles) {
  const db = dbFor(role);
  for (const selected of ['ALL', 'MIG', 'MVN', 'MSG']) {
    for (const plan of officeQueryPlans(role.uid, entitiesFor(role.entity || 'MIG', selected), accessOf(role))) {
      const got = await list(db, plan.filters);
      assert.ok(got, `${role.uid} chọn ${selected}: ${plan.key} bị từ chối`);
      if (plan.key.startsWith('vehicles:')) assert.equal(got.length, 1);
      if (plan.key.startsWith('all:')) assert.equal(got.some((id) => id.startsWith('secret-')), accessOf(role).board, `${role.uid} ${plan.key} mật`);
      if (plan.fallback) assert.ok(await list(db, plan.fallback), `${role.uid}: ${plan.key} dự phòng bị từ chối`);
      queries += 1;
    }
  }
}
console.log(`  ${roles.length} vai, ${queries} truy vấn: không truy vấn nào bị từ chối`);

// Bản cũ tin role trên hồ sơ nên phát truy vấn cả pháp nhân: đúng truy vấn này bị từ chối, các truy vấn khác vẫn chạy.
{
  const role = roles[0];
  const old = officeQueryPlans(role.uid, ['MIG', 'MVN', 'MSG'], { manager: true, board: true, accountant: false, claimDepartment: '' });
  const denied: string[] = [];
  for (const plan of old) if (!(await list(dbFor(role), plan.filters))) denied.push(plan.key);
  assert.deepEqual(denied, ['all:MIG', 'all:MVN', 'all:MSG']);
  console.log(`  GY-0026 tái hiện: ${denied.join(', ')} bị từ chối`);
}

// Rules không nới: hồ sơ quản trị thiếu quyền trong token không đọc được họp mật.
await assert.rejects(getDoc(doc(dbFor(roles[0]), 'erp_office_admin', 'secret-MIG')));

// Thêm ba xe bằng đúng lõi xét quyền của writeOfficeAdmin.
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const read = async (path: string) => {
    const snap = await getDoc(doc(db, path));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  };
  const add = async (role: Role, title: string, plate: string) => {
    const actor: OfficeActor = { uid: role.uid, name: role.uid, departmentCode: role.dept, departmentName: '', entity: role.entity as OfficeActor['entity'] };
    const car = newOffice('VEHICLE', actor, '2026-12-22T01:00:00.000Z', { title, plate, status: 'ACTIVE' });
    return planOfficeWrites({ uid: role.uid, email: mail(role), emailVerified: true, claims: { ...role.claims } }, [{ id: car.id, data: car as unknown as Record<string, unknown>, merge: false }], read);
  };
  for (const uid of ['gy26', 'hc-nv', 'bgd-nv']) {
    const role = roles.find((item) => item.uid === uid) as Role;
    for (const title of ['BMW', 'Porsche (xe xanh)', 'Range Rover (xe sếp)']) assert.equal((await add(role, title, '30A-000.01')).ok, true, `${uid} thêm ${title}`);
  }
  assert.equal((await add(roles.find((item) => item.uid === 'kd-nv') as Role, 'BMW', '30A-000.01')).ok, false);
  assert.equal((await add(roles.find((item) => item.uid === 'sa-kd') as Role, 'BMW', '30A-000.01')).ok, false);
});

// Hồ sơ thiếu pháp nhân: rules từ chối mọi truy vấn theo pháp nhân, kể cả danh mục xe.
await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'erp_users', 'no-ent'), profileOf({ uid: 'no-ent', dept: HCNS })));
{
  const role: Role = { uid: 'no-ent', dept: HCNS };
  const denied: string[] = [];
  for (const plan of officeQueryPlans(role.uid, ['MIG'], accessOf(role))) if (!(await list(dbFor(role), plan.filters))) denied.push(plan.key);
  console.log(`  hồ sơ thiếu pháp nhân bị từ chối: ${denied.join(', ')}`);
}

await env.cleanup();
console.log('officeAdmin.rules.test.ts: all assertions passed');
