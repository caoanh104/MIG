/**
 * Trigger syncDeptChatRooms (erp_users) + syncDeptChatRoomsOnEmployee (erp_employees) trên emulator:
 * nhóm chat phòng ban có cả người kiêm nhiệm đã xác nhận. Không đụng Firebase production.
 *   npm --prefix functions run build
 *   firebase emulators:exec --only auth,firestore,functions --project demo-mig-rules \
 *     "tsx functions/src/chatDeptSync.emulator.test.ts"
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DATABASE_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';

process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

const app = initializeApp({ projectId: PROJECT }, 'chat-dept-sync');
const auth = getAuth(app);
const db = getFirestore(app, DATABASE_ID);

const vnDay = (offsetDays: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  .format(new Date(Date.now() + offsetDays * 86400000));
const TODAY = vnDay(0);
const YESTERDAY = vnDay(-1);
const LAST_WEEK = vnDay(-7);

async function resetUser(uid: string, email: string) {
  try {
    await auth.deleteUser(uid);
  } catch {
    // Chưa có.
  }
  await auth.createUser({ uid, email, emailVerified: true, disabled: false });
}

async function members(roomId: string): Promise<string[]> {
  const snap = await db.collection('chat_rooms').doc(roomId).get();
  const list = snap.exists ? snap.get('memberUids') : [];
  return Array.isArray(list) ? list : [];
}

async function waitFor(label: string, ready: () => Promise<boolean>) {
  const started = Date.now();
  while (Date.now() - started < 30000) {
    if (await ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  assert.fail(`Hết giờ chờ: ${label}`);
}

const has = (roomId: string, uid: string) => async () => (await members(roomId)).includes(uid);
const lacks = (roomId: string, uid: string) => async () => !(await members(roomId)).includes(uid);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const staff = (departmentCode: string, email: string, extra: Record<string, unknown> = {}) => ({
  fullName: email, email, departmentCode, status: 'ACTIVE', accountKind: 'STAFF', entity: 'MIG', role: 'STAFF', ...extra,
});
const sec = (id: string, extra: Record<string, unknown> = {}) => ({
  id, personName: 'x', hostEntity: 'MIG', hostUnit: 'Kinh doanh', hostTitle: 'Kiêm nhiệm', kind: 'KIEM_NHIEM',
  effectiveFrom: LAST_WEEK, status: 'ACTIVE', confirmed: true, ...extra,
});

async function main() {
  await Promise.all([
    resetUser('cs-ha', 'cs-ha@example.test'),
    resetUser('cs-tung', 'cs-tung@example.test'),
    resetUser('cs-new', 'cs-new@example.test'),
  ]);
  for (const id of ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH', 'dept_KHOI_SAN_XUAT_MES', 'dept_PHONG_QA_QC']) {
    await db.collection('chat_rooms').doc(id).delete();
  }
  for (const id of ['cs-e-ha', 'cs-e-tung', 'cs-e-new']) await db.collection('erp_employees').doc(id).delete();

  // 1. Phòng chính
  await db.collection('erp_users').doc('cs-ha').set(staff('BAN_TONG_GIAM_DOC', 'cs-ha@example.test'));
  await waitFor('Hà vào phòng chính Ban TGĐ', has('dept_BAN_TONG_GIAM_DOC', 'cs-ha'));

  // 2. Kiêm nhiệm đã xác nhận (nối theo profileId): vào thêm Kinh doanh
  await db.collection('erp_employees').doc('cs-e-ha').set({ fullName: 'Hà', entity: 'MIG', profileId: 'cs-ha', secondments: [sec('s-ha')] });
  await waitFor('Hà vào Kinh doanh nhờ kiêm nhiệm', has('dept_PHONG_KINH_DOANH', 'cs-ha'));
  assert.ok((await members('dept_BAN_TONG_GIAM_DOC')).includes('cs-ha'));

  // 3. Một mục tính vào nhiều phòng, nối theo email (không có profileId)
  await db.collection('erp_users').doc('cs-tung').set(staff('PHONG_QA_QC', 'cs-tung@example.test'));
  await db.collection('erp_employees').doc('cs-e-tung').set({
    fullName: 'Tùng', entity: 'MIG', email: 'cs-tung@example.test',
    secondments: [sec('s-tung', { hostEntity: 'MVN', hostUnit: 'KH-SX-KD', hostDepartmentCode: 'PHONG_KINH_DOANH', hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'] })],
  });
  await waitFor('Tùng vào Kinh doanh', has('dept_PHONG_KINH_DOANH', 'cs-tung'));
  await waitFor('Tùng vào Sản xuất', has('dept_KHOI_SAN_XUAT_MES', 'cs-tung'));
  await waitFor('Tùng vẫn ở phòng chính QA', has('dept_PHONG_QA_QC', 'cs-tung'));

  // 4. Chưa xác nhận: không vào; xác nhận rồi mới vào
  await db.collection('erp_users').doc('cs-new').set(staff('PHONG_QA_QC', 'cs-new@example.test'));
  await waitFor('Người mới ở QA', has('dept_PHONG_QA_QC', 'cs-new'));
  await db.collection('erp_employees').doc('cs-e-new').set({ fullName: 'Mới', entity: 'MIG', profileId: 'cs-new', secondments: [sec('s-new', { confirmed: false })] });
  await sleep(5000);
  assert.ok(!(await members('dept_PHONG_KINH_DOANH')).includes('cs-new'), 'mục chưa xác nhận không được vào nhóm chat');
  await db.collection('erp_employees').doc('cs-e-new').update({ secondments: [sec('s-new')] });
  await waitFor('Xác nhận xong thì vào Kinh doanh', has('dept_PHONG_KINH_DOANH', 'cs-new'));

  // 5. Hết hạn (ngày kết thúc là hôm qua): gỡ khỏi Kinh doanh, giữ phòng chính
  await db.collection('erp_employees').doc('cs-e-ha').update({ secondments: [sec('s-ha', { effectiveTo: YESTERDAY })] });
  await waitFor('Hà hết hạn kiêm nhiệm, ra khỏi Kinh doanh', lacks('dept_PHONG_KINH_DOANH', 'cs-ha'));
  assert.ok((await members('dept_BAN_TONG_GIAM_DOC')).includes('cs-ha'));
  // Ngày kết thúc là hôm nay: còn hiệu lực
  await db.collection('erp_employees').doc('cs-e-ha').update({ secondments: [sec('s-ha', { effectiveTo: TODAY })] });
  await waitFor('Ngày cuối vẫn còn hiệu lực', has('dept_PHONG_KINH_DOANH', 'cs-ha'));

  // 6. Xóa mục kiêm nhiệm: gỡ
  await db.collection('erp_employees').doc('cs-e-new').update({ secondments: [] });
  await waitFor('Xóa mục thì ra khỏi Kinh doanh', lacks('dept_PHONG_KINH_DOANH', 'cs-new'));
  assert.ok((await members('dept_PHONG_QA_QC')).includes('cs-new'));

  // 7. Đổi phòng chính sang Kinh doanh khi vẫn kiêm nhiệm Kinh doanh: không bị gỡ nhầm
  await db.collection('erp_users').doc('cs-ha').update({ departmentCode: 'PHONG_KINH_DOANH' });
  await waitFor('Hà ra khỏi Ban TGĐ', lacks('dept_BAN_TONG_GIAM_DOC', 'cs-ha'));
  assert.ok((await members('dept_PHONG_KINH_DOANH')).includes('cs-ha'));

  // 8. Tài khoản khóa: ra khỏi mọi phòng, kể cả phòng kiêm nhiệm
  await db.collection('erp_users').doc('cs-tung').update({ status: 'LOCKED' });
  await waitFor('Tùng bị khóa, ra khỏi Kinh doanh', lacks('dept_PHONG_KINH_DOANH', 'cs-tung'));
  await waitFor('Tùng bị khóa, ra khỏi Sản xuất', lacks('dept_KHOI_SAN_XUAT_MES', 'cs-tung'));
  await waitFor('Tùng bị khóa, ra khỏi QA', lacks('dept_PHONG_QA_QC', 'cs-tung'));

  console.log('chatDeptSync.emulator.test.ts: OK');
}

main().then(() => process.exit(0)).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
