/**
 * Trigger syncDeptChatRooms / syncDeptChatRoomsOnEmployee ghi erp_users.extraDeptUntil (phòng kiêm nhiệm có quyền
 * thao tác) trên emulator, và không tự lặp khi chính nó ghi. Không đụng Firebase production.
 *   npm --prefix functions run build
 *   firebase emulators:exec --only auth,firestore,functions --project demo-mig-rules \
 *     "tsx functions/src/extraDepartments.emulator.test.ts"
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { endOfVnDayMs, NO_END_MS } from './extraDepartments';

const PROJECT = 'demo-mig-rules';
const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

const app = initializeApp({ projectId: PROJECT }, 'extra-departments');
const auth = getAuth(app);
const db = getFirestore(app, DATABASE_ID);

const vnDay = (offsetDays: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  .format(new Date(Date.now() + offsetDays * 86400000));
const TODAY = vnDay(0);
const YESTERDAY = vnDay(-1);
const LAST_WEEK = vnDay(-7);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function extra(id: string, field = 'extraDeptUntil'): Promise<Record<string, number> | undefined> {
  const snap = await db.collection('erp_users').doc(id).get();
  return snap.get(field) as Record<string, number> | undefined;
}

async function waitFor(label: string, ready: () => Promise<boolean>) {
  const started = Date.now();
  while (Date.now() - started < 30000) {
    if (await ready()) return;
    await sleep(400);
  }
  assert.fail(`Hết giờ chờ: ${label}`);
}

const extraIs = (id: string, want: Record<string, number> | undefined, field = 'extraDeptUntil') => async () =>
  JSON.stringify(await extra(id, field) ?? null) === JSON.stringify(want ?? null);
const headIs = (id: string, want: Record<string, number> | undefined) => extraIs(id, want, 'extraDeptHeadUntil');

const staff = (departmentCode: string, email: string, extra: Record<string, unknown> = {}) => ({
  fullName: email, email, departmentCode, status: 'ACTIVE', accountKind: 'STAFF', entity: 'MIG', role: 'STAFF', ...extra,
});
const sec = (id: string, extra: Record<string, unknown> = {}) => ({
  id, personName: 'x', hostEntity: 'MIG', hostUnit: 'KH-SX-KD', hostTitle: 'Kiêm nhiệm', kind: 'KIEM_NHIEM',
  hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'],
  effectiveFrom: LAST_WEEK, status: 'ACTIVE', confirmed: true, ...extra,
});

async function main() {
  for (const id of ['xd-tung', 'xd-nologin', 'xd-trang']) {
    await db.collection('erp_users').doc(id).delete();
  }
  for (const id of ['xd-e-tung', 'xd-e-nologin', 'xd-e-trang']) await db.collection('erp_employees').doc(id).delete();
  try {
    await auth.deleteUser('xd-tung');
  } catch {
    // Chưa có.
  }
  await auth.createUser({ uid: 'xd-tung', email: 'xd-tung@example.test', emailVerified: true });

  // 1. Tùng: phòng chính Sản xuất, kiêm nhiệm KH-SX-KD cùng pháp nhân: có quyền thêm Kinh doanh (Sản xuất là phòng chính)
  await db.collection('erp_users').doc('xd-tung').set(staff('KHOI_SAN_XUAT_MES', 'xd-tung@example.test'));
  await db.collection('erp_employees').doc('xd-e-tung').set({ fullName: 'Tùng', entity: 'MIG', profileId: 'xd-tung', secondments: [sec('s1')] });
  await waitFor('Tùng có quyền Kinh doanh', extraIs('xd-tung', { PHONG_KINH_DOANH: NO_END_MS }));

  // 2. Không tự lặp: thời điểm cập nhật của hồ sơ đứng yên sau khi máy chủ ghi
  const t1 = (await db.collection('erp_users').doc('xd-tung').get()).updateTime?.toMillis();
  await sleep(6000);
  const t2 = (await db.collection('erp_users').doc('xd-tung').get()).updateTime?.toMillis();
  assert.equal(t2, t1, 'trigger không ghi lại hồ sơ liên tục');

  // 3. Sửa trường khác của hồ sơ: giữ nguyên quyền
  await db.collection('erp_users').doc('xd-tung').update({ fullName: 'Hoàng Khánh Tùng' });
  await sleep(4000);
  assert.deepEqual(await extra('xd-tung'), { PHONG_KINH_DOANH: NO_END_MS });

  // 4. Ghi tay giá trị khác (như admin cố cấp): máy chủ ghi đè lại
  await db.collection('erp_users').doc('xd-tung').update({ extraDeptUntil: { PHONG_TAI_CHINH_KE_TOAN: NO_END_MS } });
  await waitFor('Giá trị ghi tay bị ghi đè', extraIs('xd-tung', { PHONG_KINH_DOANH: NO_END_MS }));

  // 5. Có ngày kết thúc hôm nay: hạn là hết ngày hôm nay giờ VN
  await db.collection('erp_employees').doc('xd-e-tung').update({ secondments: [sec('s1', { effectiveTo: TODAY })] });
  await waitFor('Hạn đến hết hôm nay', extraIs('xd-tung', { PHONG_KINH_DOANH: endOfVnDayMs(TODAY) }));

  // 6. Hết hạn (hôm qua): xóa trường
  await db.collection('erp_employees').doc('xd-e-tung').update({ secondments: [sec('s1', { effectiveTo: YESTERDAY })] });
  await waitFor('Hết hạn thì mất quyền', extraIs('xd-tung', undefined));

  // 7. Kiêm nhiệm sang pháp nhân khác / Ban TGĐ / chưa xác nhận: không cấp
  await db.collection('erp_employees').doc('xd-e-tung').update({ secondments: [
    sec('s2', { hostEntity: 'MVN' }),
    sec('s3', { hostUnit: 'Ban Giám đốc', hostDepartmentCodes: ['BAN_TONG_GIAM_DOC'] }),
    sec('s4', { hostUnit: 'QA', hostDepartmentCodes: ['PHONG_QA_QC'], confirmed: false }),
  ] });
  await sleep(5000);
  assert.equal(await extra('xd-tung'), undefined);

  // 8. Hồ sơ chưa có tài khoản đăng nhập vẫn được ghi (quyền theo hồ sơ, không theo uid)
  await db.collection('erp_users').doc('xd-nologin').set(staff('PHONG_KINH_DOANH', 'xd-nologin@example.test'));
  await db.collection('erp_employees').doc('xd-e-nologin').set({
    fullName: 'Chưa đăng nhập', entity: 'MIG', email: 'xd-nologin@example.test',
    secondments: [sec('s5', { hostUnit: 'QA', hostDepartmentCodes: ['PHONG_QA_QC'] })],
  });
  await waitFor('Hồ sơ chưa đăng nhập có quyền QA', extraIs('xd-nologin', { PHONG_QA_QC: NO_END_MS }));

  // 9. Khóa tài khoản: mất quyền kiêm nhiệm
  await db.collection('erp_users').doc('xd-nologin').update({ status: 'LOCKED' });
  await waitFor('Khóa thì mất quyền kiêm nhiệm', extraIs('xd-nologin', undefined));

  // 10. Trưởng phòng ở phòng kiêm nhiệm (hồ sơ entity ALL, kiêm nhiệm MVN): có quyền trưởng phòng ở phòng đó
  await db.collection('erp_users').doc('xd-trang').set(staff('PHONG_KINH_DOANH', 'xd-trang@example.test', { entity: 'ALL' }));
  await db.collection('erp_employees').doc('xd-e-trang').set({
    fullName: 'Trang', entity: 'MIG', profileId: 'xd-trang',
    secondments: [sec('s6', { hostEntity: 'MVN', hostUnit: 'Mua hàng – XNK', hostDepartmentCodes: ['PHONG_MUA_HANG_KHO'], hostTitle: 'Trưởng phòng' })],
  });
  await waitFor('Trang có quyền Mua hàng', extraIs('xd-trang', { PHONG_MUA_HANG_KHO: NO_END_MS }));
  await waitFor('Trang là trưởng phòng Mua hàng kiêm nhiệm', headIs('xd-trang', { PHONG_MUA_HANG_KHO: NO_END_MS }));
  const t3 = (await db.collection('erp_users').doc('xd-trang').get()).updateTime?.toMillis();
  await sleep(5000);
  assert.equal((await db.collection('erp_users').doc('xd-trang').get()).updateTime?.toMillis(), t3, 'không tự lặp');
  // Đổi chức danh thành nhân viên: mất quyền trưởng phòng, giữ quyền thành viên
  await db.collection('erp_employees').doc('xd-e-trang').update({
    secondments: [sec('s6', { hostEntity: 'MVN', hostUnit: 'Mua hàng – XNK', hostDepartmentCodes: ['PHONG_MUA_HANG_KHO'], hostTitle: 'Nhân viên' })],
  });
  await waitFor('Hết chức danh trưởng phòng', headIs('xd-trang', undefined));
  assert.deepEqual(await extra('xd-trang'), { PHONG_MUA_HANG_KHO: NO_END_MS });
  // Ghi tay quyền trưởng phòng: máy chủ gỡ lại
  await db.collection('erp_users').doc('xd-trang').update({ extraDeptHeadUntil: { PHONG_QA_QC: NO_END_MS } });
  await waitFor('Ghi tay quyền trưởng phòng bị gỡ', headIs('xd-trang', undefined));

  console.log('extraDepartments.emulator.test.ts: OK');
}

main().then(() => process.exit(0)).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
