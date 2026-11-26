/**
 * Gắn hồ sơ nhân sự MIG vào đúng UID Firebase Auth để dùng được dịch vụ quản lý tài khoản
 * (tạo tài khoản, đặt lại mật khẩu, bàn giao hàng loạt ở phân hệ 20).
 *
 * Dịch vụ `manageStaffAccount` chỉ nhận người gọi có:
 *   - custom claim `migStaff: true` và `app: 'mig'` (và `role: 'SUPREME_ADMIN'` với quản trị viên),
 *   - hồ sơ `erp_users/{uid}` với `id == uid`, cùng email.
 * Hồ sơ tạo từ trước (id kiểu `usr-...`) không thỏa, nên báo
 * "Không có liên kết UID nhân sự MIG hợp lệ."
 *
 * Script chép hồ sơ cũ sang `erp_users/{uid}`, trỏ `erp_user_by_email/{email}` về UID,
 * bổ sung claim, rồi xóa hồ sơ cũ. Thứ tự này để trigger `syncErpUserAccess`
 * không khóa nhầm tài khoản khi hồ sơ cũ bị xóa. Không đụng mật khẩu.
 *
 * Mặc định chỉ xem trước. Thêm --apply mới ghi.
 *   npx tsx scripts/link-staff-uid.ts --email caoanh104@gmail.com
 *   npx tsx scripts/link-staff-uid.ts --email caoanh104@gmail.com --apply
 *   npx tsx scripts/link-staff-uid.ts --all            # mọi hồ sơ nhân sự đang hoạt động đã có đăng nhập
 *   npx tsx scripts/link-staff-uid.ts --all --apply
 * Hồ sơ chưa có đăng nhập thì bỏ qua: nút "Bàn giao tài khoản" ở phân hệ 20 tự tạo đăng nhập cho họ.
 *
 * Cần Application Default Credentials (ví dụ chạy trong Google Cloud Shell của chủ project).
 * Sau khi chạy, người dùng đăng xuất và đăng nhập lại để nhận claim mới.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const emailArg = args.includes('--email') ? args[args.indexOf('--email') + 1] : '';
const apply = args.includes('--apply');
const all = args.includes('--all');
if (!emailArg && !all) {
  console.error('Thiếu --email hoặc --all');
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
  projectId: string;
  firestoreDatabaseId: string;
};
const projectId = process.env.GCLOUD_PROJECT || applet.projectId;
initializeApp(process.env.FIREBASE_AUTH_EMULATOR_HOST ? { projectId } : { credential: applicationDefault(), projectId });
const auth = getAuth();
const db = getFirestore(applet.firestoreDatabaseId);

async function linkOne(email: string): Promise<'OK' | 'PLAN' | 'DONE' | 'SKIPPED' | 'FAILED'> {
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (error) {
    if ((error as { code?: string }).code === 'auth/user-not-found') {
      console.log(`${email}: chưa có đăng nhập, bỏ qua.`);
      return 'SKIPPED';
    }
    throw error;
  }
  const claims = (user.customClaims || {}) as Record<string, unknown>;
  const uidRef = db.collection('erp_users').doc(user.uid);
  const uidSnap = await uidRef.get();
  const indexRef = db.collection('erp_user_by_email').doc(email);
  const indexSnap = await indexRef.get();

  let source = uidSnap.exists && uidSnap.get('id') === user.uid ? uidSnap : null;
  if (!source && indexSnap.exists) {
    const byIndex = await db.collection('erp_users').doc(String(indexSnap.get('profileId') || '_')).get();
    if (byIndex.exists) source = byIndex;
  }
  if (!source) {
    const byEmail = await db.collection('erp_users').where('email', '==', email).limit(10).get();
    source = byEmail.docs.find((d) => d.get('accountKind') !== 'CUSTOMER' && d.get('status') !== 'DELETED') || null;
  }
  if (!source) {
    console.error(`Không thấy hồ sơ nhân sự cho ${email}. Dừng.`);
    return 'FAILED';
  }
  const data = source.data() || {};
  if (data.accountKind === 'CUSTOMER') {
    console.error('Hồ sơ là khách hàng, không gắn. Dừng.');
    return 'FAILED';
  }
  // Project Auth dùng chung với ứng dụng khác: chỉ gắn khi có dấu hiệu tài khoản này đã là của MIG.
  // Chỉ hai dấu hiệu sở hữu đã được MIG xác lập: chỉ mục email do người vận hành ghi trỏ về hồ sơ này,
  // hoặc claim migStaff + app 'mig'. Claim role/admin/departmentCode có thể của ứng dụng khác.
  const indexPointsHere = indexSnap.exists && [source.id, user.uid].includes(String(indexSnap.get('profileId') || ''));
  const hasMigClaim = claims.migStaff === true && claims.app === 'mig';
  if (!indexPointsHere && !hasMigClaim) {
    console.log(`${email}: đăng nhập này chưa có dấu hiệu thuộc MIG (có thể của ứng dụng khác), bỏ qua.`);
    return 'SKIPPED';
  }
  const role = String(data.role || 'STAFF');
  const departmentCode = String(data.departmentCode || '');
  const nextClaims: Record<string, unknown> = {
    ...claims,
    migStaff: true,
    app: 'mig',
    role,
    ...(departmentCode ? { departmentCode } : {}),
    ...(role === 'SUPREME_ADMIN' ? { admin: true } : {})
  };

  const needsProfile = source.id !== user.uid || data.id !== user.uid;
  const needsIndex = !indexSnap.exists || indexSnap.get('profileId') !== user.uid;
  const needsClaims = JSON.stringify(Object.entries(claims).sort()) !== JSON.stringify(Object.entries(nextClaims).sort());

  console.log(`Tài khoản: ${email}  UID: ${user.uid}  emailVerified: ${user.emailVerified}`);
  console.log(`Hồ sơ đang dùng: erp_users/${source.id} (vai trò ${role}, phòng ${departmentCode || '-'})`);
  console.log(`- Chép hồ sơ sang erp_users/${user.uid}: ${needsProfile ? 'CẦN' : 'đã đúng'}`);
  console.log(`- Trỏ chỉ mục email về UID: ${needsIndex ? 'CẦN' : 'đã đúng'}`);
  console.log(`- Claim migStaff/app/role: ${needsClaims ? 'CẦN' : 'đã đúng'}`);
  if (!user.emailVerified) console.log('- Lưu ý: email chưa xác minh, dịch vụ sẽ vẫn từ chối.');

  if (!needsProfile && !needsIndex && !needsClaims) return 'OK';
  if (!apply) return 'PLAN';

  const now = new Date().toISOString();
  if (needsProfile) {
    await uidRef.set({ ...data, id: user.uid, email, roleCode: role, updatedAt: now }, { merge: true });
  }
  if (needsIndex) {
    await indexRef.set({ profileId: user.uid, email, updatedAt: now }, { merge: true });
  }
  if (needsClaims) {
    await auth.setCustomUserClaims(user.uid, nextClaims);
  }
  if (needsProfile && source.id !== user.uid) {
    await db.collection('erp_users').doc(source.id).delete();
  }
  return 'DONE';
}

async function main() {
  let emails: string[] = [];
  if (all) {
    const snap = await db.collection('erp_users').get();
    emails = [...new Set(snap.docs
      .filter((d) => d.get('accountKind') !== 'CUSTOMER' && (d.get('status') || 'ACTIVE') === 'ACTIVE')
      .map((d) => String(d.get('email') || '').trim().toLowerCase())
      .filter((e) => e.includes('@')))].sort();
  } else {
    emails = [emailArg.trim().toLowerCase()];
  }
  const count: Record<string, number> = {};
  for (const email of emails) {
    const result = await linkOne(email);
    count[result] = (count[result] || 0) + 1;
    console.log('');
  }
  console.log('Tổng kết:', JSON.stringify(count));
  console.log(apply
    ? 'Đã ghi xong. Người dùng đăng xuất rồi đăng nhập lại để nhận quyền mới.'
    : 'Chỉ xem trước. Chạy lại với --apply để ghi.');
}

await main();
process.exit(0);
