/**
 * Cấp custom claim Firebase Auth cho chủ hệ thống MIG.
 *
 * Vì firestore.rules không còn coi email cố định là admin, tài khoản chủ sở hữu
 * phải nhận claim `admin: true` (và quyền ký / kế toán) rồi đăng nhập lại.
 *
 * Chuẩn bị một lần:
 * 1. Firebase Console → Project settings → Service accounts → Generate new private key.
 * 2. export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 * 3. Tài khoản email phải đã tồn tại trong Firebase Authentication.
 *    Nếu chưa có, đặt mật khẩu tạm trong ADMIN_INITIAL_PASSWORD để script tạo user
 *    (emailVerified = true). Đổi mật khẩu ngay sau lần đăng nhập đầu.
 *
 * Chạy (tại thư mục gốc repo, sau npm install):
 *   npx tsx scripts/set-admin-claim.ts --email admin@mig.com.vn
 *   npx tsx scripts/set-admin-claim.ts --email caoanh104@gmail.com --admin
 *
 * Mặc định khi chỉ truyền --email: cấp admin + canSignSeal + kế toán +
 * departmentCode BAN_TONG_GIAM_DOC để chủ hệ thống không bị khóa ngoài.
 *
 * Quyền hẹp hơn:
 *   npx tsx scripts/set-admin-claim.ts --email ketoan@mig.com.vn --accounting
 *   npx tsx scripts/set-admin-claim.ts --email giamdoc@mig.com.vn --canSignSeal
 *
 * Sau khi chạy, người dùng phải đăng xuất và đăng nhập lại để ID token nhận claim mới.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface CliOptions {
  email: string;
  admin: boolean;
  canSignSeal: boolean;
  accounting: boolean;
  departmentCode?: string;
}

function readOptions(argv: string[]): CliOptions {
  const options: CliOptions = {
    email: '',
    admin: false,
    canSignSeal: false,
    accounting: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--email' && next) {
      options.email = next.trim().toLowerCase();
      i += 1;
    } else if (arg === '--admin') {
      options.admin = true;
    } else if (arg === '--canSignSeal') {
      options.canSignSeal = true;
    } else if (arg === '--accounting') {
      options.accounting = true;
    } else if (arg === '--department' && next) {
      options.departmentCode = next.trim();
      i += 1;
    }
  }
  if (!options.email) {
    throw new Error('Thiếu --email. Ví dụ: npx tsx scripts/set-admin-claim.ts --email admin@mig.com.vn');
  }
  const narrowed = options.admin || options.canSignSeal || options.accounting || Boolean(options.departmentCode);
  if (!narrowed) {
    options.admin = true;
    options.canSignSeal = true;
    options.accounting = true;
    options.departmentCode = 'BAN_TONG_GIAM_DOC';
  }
  return options;
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  initializeApp({ credential: applicationDefault() });
  const auth = getAuth();

  let user;
  try {
    user = await auth.getUserByEmail(options.email);
  } catch (error: unknown) {
    const code = (error as { code?: string }).code;
    if (code !== 'auth/user-not-found') throw error;
    const password = process.env.ADMIN_INITIAL_PASSWORD;
    if (!password || password.length < 8) {
      throw new Error(
        `Chưa có user Firebase Auth cho ${options.email}. Đặt ADMIN_INITIAL_PASSWORD (>= 8 ký tự) để script tạo tài khoản, hoặc tạo user trong Firebase Console trước.`
      );
    }
    user = await auth.createUser({
      email: options.email,
      password,
      emailVerified: true,
    });
    console.log(`Đã tạo user Auth ${options.email} (uid ${user.uid}). Hãy đổi mật khẩu sau lần đăng nhập đầu.`);
  }

  const previous = (user.customClaims || {}) as Record<string, unknown>;
  const claims: Record<string, unknown> = { ...previous };
  if (options.admin) {
    claims.admin = true;
    claims.role = 'SUPREME_ADMIN';
  }
  if (options.canSignSeal) claims.canSignSeal = true;
  if (options.accounting) claims.canConfirmAccountingCash = true;
  if (options.departmentCode) claims.departmentCode = options.departmentCode;

  await auth.setCustomUserClaims(user.uid, claims);
  console.log(`Đã ghi custom claim cho ${options.email} (uid ${user.uid}):`);
  console.log(JSON.stringify(claims, null, 2));
  console.log('Người dùng phải đăng xuất và đăng nhập lại để token mới có hiệu lực.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
