/**
 * Tạo tài khoản đăng nhập (Auth + email đã xác minh + claim + chỉ mục erp_user_by_email).
 * Dùng Admin SDK. Không chạy trên production trong quy trình này.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/provision-login.ts --email nhanvien@mig.com.vn --password '...' --profile-id usr-... --department PHONG_KINH_DOANH
 *
 * --customer chỉ tạo Auth (emailVerified) và không ghi erp_users / chỉ mục nhân sự.
 * Mật khẩu cũng có thể lấy từ biến PROVISION_PASSWORD để khỏi để trên lệnh.
 *
 * An toàn: project cho phép tự đăng ký email/mật khẩu và các email khách/nhân viên có trong
 * bundle công khai, nên một tài khoản CÓ SẴN nhưng CHƯA xác minh có thể do người khác tạo trước.
 * Script từ chối xác minh tài khoản đó. Chỉ khi đã kiểm tra, thêm --reset-existing: script XÓA
 * tài khoản chưa xác minh đó và tạo tài khoản mới (UID mới) với mật khẩu mới. Mọi phiên, token,
 * số điện thoại hay nhà cung cấp mà người tạo trước đã gắn đều mất theo UID cũ. Cổng khách phân
 * quyền theo email (viewerEmails), không theo UID, nên không mất dữ liệu.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function readDatabaseId(): string {
  if (process.env.FIRESTORE_DATABASE_ID) return process.env.FIRESTORE_DATABASE_ID;
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
    firestoreDatabaseId?: string;
  };
  if (!applet.firestoreDatabaseId) throw new Error('Thiếu FIRESTORE_DATABASE_ID.');
  return applet.firestoreDatabaseId;
}

function arg(name: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 ? (process.argv[index + 1] || '').trim() : '';
}

async function main() {
  const email = arg('--email').toLowerCase();
  const password = arg('--password') || process.env.PROVISION_PASSWORD || '';
  const profileId = arg('--profile-id');
  const department = arg('--department');
  const customerOnly = process.argv.includes('--customer');
  const resetExisting = process.argv.includes('--reset-existing');
  if (!email.includes('@')) throw new Error('Thiếu --email.');
  if (password.length < 8) throw new Error('Thiếu mật khẩu >= 8 ký tự (--password hoặc PROVISION_PASSWORD).');

  initializeApp({ credential: applicationDefault() });
  const auth = getAuth();
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    user = await auth.createUser({ email, password, emailVerified: true });
    console.log(`Đã tạo Auth user ${email} (${user.uid}).`);
  }
  if (!user.emailVerified) {
    if (!resetExisting) {
      throw new Error(
        `Auth user ${email} (${user.uid}) đã tồn tại nhưng chưa xác minh email, có thể do người khác tự đăng ký. ` +
          'Không xác minh tài khoản này. Kiểm tra lại, rồi chạy với --reset-existing để xóa và tạo lại tài khoản với mật khẩu mới.'
      );
    }
    // Không sửa tài khoản của người khác cho "sạch": xóa hẳn rồi tạo lại để mọi refresh token,
    // số điện thoại, nhà cung cấp đăng nhập đã liên kết với UID cũ đều vô hiệu.
    const oldUid = user.uid;
    await auth.deleteUser(oldUid);
    user = await auth.createUser({ email, password, emailVerified: true });
    console.log(`Đã xóa tài khoản chưa xác minh ${oldUid} và tạo lại ${email} (${user.uid}) đã xác minh.`);
  }
  if (!customerOnly) {
    const claims: Record<string, unknown> = { ...(user.customClaims || {}) };
    if (department) claims.departmentCode = department;
    await auth.setCustomUserClaims(user.uid, claims);
    const db = getFirestore(readDatabaseId());
    if (profileId) {
      await db.collection('erp_user_by_email').doc(email).set(
        { profileId, email, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      console.log(`Đã ghi erp_user_by_email/${email} -> ${profileId}.`);
    }
  }
  console.log(`Xong ${email}. Người dùng cần đăng nhập lại để nhận claim.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
