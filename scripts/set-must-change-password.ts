/**
 * Bật mustChangePassword trên hồ sơ nhân sự đã nhập.
 * Mặc định chỉ xem trước. Thêm --apply mới ghi.
 *
 * Không đụng custom claim passwordResetRequired của PR #15 (Cloud Function clearPasswordReset).
 * Không chạy trên production trong quy trình này — chủ repo tự chạy khi đã kiểm tra danh sách email.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/set-must-change-password.ts --file emails.txt
 *   npx tsx scripts/set-must-change-password.ts --apply a@mig.com.vn b@mig.com.vn
 *   npx tsx scripts/set-must-change-password.ts --email a@mig.com.vn --apply
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

function readDatabaseId(): string {
  if (process.env.FIRESTORE_DATABASE_ID) return process.env.FIRESTORE_DATABASE_ID;
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
    firestoreDatabaseId?: string;
  };
  if (!applet.firestoreDatabaseId) throw new Error('Thiếu FIRESTORE_DATABASE_ID.');
  return applet.firestoreDatabaseId;
}

function collectEmails(argv: string[]): { emails: string[]; apply: boolean } {
  const emails: string[] = [];
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') {
      apply = true;
      continue;
    }
    if (arg === '--dry-run') continue;
    if (arg === '--file') {
      const file = argv[i + 1];
      i += 1;
      if (!file) throw new Error('Thiếu đường dẫn sau --file.');
      for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        const email = line.trim().toLowerCase();
        if (!email || email.startsWith('#')) continue;
        emails.push(email);
      }
      continue;
    }
    if (arg === '--email') {
      const email = (argv[i + 1] || '').trim().toLowerCase();
      i += 1;
      if (!email.includes('@')) throw new Error('Thiếu email sau --email.');
      emails.push(email);
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Không hiểu đối số ${arg}.`);
    if (arg.includes('@')) emails.push(arg.trim().toLowerCase());
  }
  return { emails: Array.from(new Set(emails)), apply };
}

async function findStaffProfile(db: Firestore, email: string) {
  const index = await db.collection('erp_user_by_email').doc(email).get();
  if (index.exists) {
    const profileId = index.get('profileId');
    if (typeof profileId === 'string' && profileId) {
      const profile = await db.collection('erp_users').doc(profileId).get();
      if (profile.exists) return profile;
      console.log(`Không thấy erp_users/${profileId} dù chỉ mục ${email} trỏ tới đó.`);
      return null;
    }
  }
  const snap = await db.collection('erp_users').where('email', '==', email).limit(5).get();
  return snap.docs.find((item) => item.get('accountKind') !== 'CUSTOMER') || null;
}

async function main() {
  const { emails, apply } = collectEmails(process.argv.slice(2));
  if (emails.length === 0) {
    throw new Error(
      'Chưa có email. Ví dụ: npx tsx scripts/set-must-change-password.ts --file emails.txt [--apply]'
    );
  }

  initializeApp({ credential: applicationDefault() });
  const db = getFirestore(readDatabaseId());
  let missing = 0;
  let pending = 0;
  for (const email of emails) {
    const profile = await findStaffProfile(db, email);
    if (!profile) {
      missing += 1;
      console.log(`Không thấy hồ sơ cho ${email}.`);
      continue;
    }
    if (profile.get('mustChangePassword') === true) {
      console.log(`Giữ nguyên erp_users/${profile.id} (${email}) — mustChangePassword đã là true.`);
      continue;
    }
    pending += 1;
    console.log(
      `${apply ? 'Ghi' : 'Sẽ ghi'} erp_users/${profile.id} (${email}) mustChangePassword=true.`
    );
    if (apply) {
      await profile.ref.set(
        { mustChangePassword: true, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
  }
  console.log(
    apply
      ? `Xong. Đã ghi ${pending} hồ sơ, không thấy ${missing}.`
      : `Xem trước: ${pending} hồ sơ sẽ được gắn cờ, không thấy ${missing}. Thêm --apply để ghi.`
  );
  if (missing > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
