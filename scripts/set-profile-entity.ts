/**
 * Đổi pháp nhân (trường `entity`) trên hồ sơ tài khoản erp_users của một vài người, chọn theo EMAIL CHÍNH chính xác.
 * Dùng cho người kiêm nhiệm khác pháp nhân (ví dụ MIG kiêm nhiệm ở MVN): đặt `ALL` để quyền kiêm nhiệm
 * (erp_users.extraDeptUntil, functions/src/extraDepartments.ts) có tác dụng ở pháp nhân nơi kiêm nhiệm.
 *
 * Chỉ đổi erp_users.entity (+ updatedAt). KHÔNG đổi erp_employees: pháp nhân trên hồ sơ nhân sự là nơi ký hợp đồng
 * lao động / sổ lao động, rules chỉ nhận MIG, MVN, MSG ở đó.
 *
 * Lưu ý khi đặt ALL (xem báo cáo PR #179):
 * - Hồ sơ ALL xem và chọn được MỌI pháp nhân (MIG, MVN và cả MSG), như Ban TGĐ về phạm vi pháp nhân.
 * - Quyền phòng chính và phòng kiêm nhiệm áp dụng ở mọi pháp nhân, không chỉ nơi kiêm nhiệm.
 * - Phòng chính HCNS / TC-KT / Ban TGĐ: đọc lương, sổ lao động, tài chính của mọi pháp nhân.
 * Sau khi ghi, trigger syncErpUserAccess cập nhật claim, syncDeptChatRooms tính lại phòng kiêm nhiệm và nhóm chat.
 *
 * Mặc định là xem trước. Thêm --apply mới ghi. Chưa chạy trên production.
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json   # hoặc Cloud Shell
 *   npx tsx scripts/set-profile-entity.ts --entity ALL --email a@mig.com.vn --email b@mig.com.vn
 *   npx tsx scripts/set-profile-entity.ts --entity ALL --email a@mig.com.vn,b@mig.com.vn --apply
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const ENTITIES = ['ALL', 'MIG', 'MVN', 'MSG'] as const;
const WIDE_DEPTS = ['PHONG_HANH_CHINH_NHAN_SU', 'PHONG_TAI_CHINH_KE_TOAN', 'BAN_TONG_GIAM_DOC'];

function args(name: string): string[] {
  const out: string[] = [];
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === name && argv[i + 1]) out.push(...argv[i + 1].split(','));
    else if (argv[i].startsWith(`${name}=`)) out.push(...argv[i].slice(name.length + 1).split(','));
  }
  return out.map((v) => v.trim()).filter(Boolean);
}

const apply = process.argv.includes('--apply');
const entity = args('--entity')[0] || '';
const emails = Array.from(new Set(args('--email').map((e) => e.toLowerCase())));

if (!(ENTITIES as readonly string[]).includes(entity) || emails.length === 0 || emails.some((e) => !e.includes('@'))) {
  console.error('Cách dùng: npx tsx scripts/set-profile-entity.ts --entity ALL|MIG|MVN|MSG --email a@x.vn [--email b@x.vn] [--apply]');
  process.exit(2);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
  projectId: string;
  firestoreDatabaseId: string;
};
const projectId = process.env.GCLOUD_PROJECT || applet.projectId;
const databaseId = process.env.FIRESTORE_DATABASE_ID || applet.firestoreDatabaseId;
initializeApp(process.env.FIRESTORE_EMULATOR_HOST ? { projectId } : { credential: applicationDefault(), projectId });
const db = getFirestore(databaseId);

function show(id: string, d: Record<string, unknown>): string {
  const extra = d.extraDeptUntil && typeof d.extraDeptUntil === 'object' ? Object.keys(d.extraDeptUntil as object).join(',') : '';
  return `${id} | ${String(d.fullName || '')} | ${String(d.email || '')} | ${String(d.departmentCode || '')} | ${String(d.role || '')} | entity=${String(d.entity ?? '(thiếu)')} | kiêm nhiệm có quyền=${extra || '-'}`;
}

async function main() {
  let changes = 0;
  let problems = 0;
  for (const email of emails) {
    // So đúng email chính (chữ thường), không dùng email phụ.
    const snap = await db.collection('erp_users').where('email', '==', email).limit(3).get();
    const docs = snap.docs.filter((d) => d.get('accountKind') !== 'CUSTOMER' && d.get('status') !== 'DELETED');
    if (docs.length !== 1) {
      problems += 1;
      console.warn(`BỎ QUA ${email}: tìm thấy ${docs.length} hồ sơ nhân sự (cần đúng 1).`);
      continue;
    }
    const d = docs[0];
    const data = d.data() as Record<string, unknown>;
    console.log(`Trước: ${show(d.id, data)}`);
    if (data.entity === entity) {
      console.log('  Đã đúng pháp nhân, không ghi.');
      continue;
    }
    if (entity === 'ALL' && WIDE_DEPTS.includes(String(data.departmentCode || ''))) {
      console.warn(`  CẢNH BÁO: phòng chính ${String(data.departmentCode)}: ALL mở đọc lương / tài chính / nhân sự của mọi pháp nhân.`);
    }
    changes += 1;
    if (!apply) {
      console.log(`  Sẽ đổi entity: ${String(data.entity ?? '(thiếu)')} -> ${entity}`);
      continue;
    }
    await d.ref.update({ entity, updatedAt: new Date().toISOString() });
    // Chờ trigger tính lại phòng kiêm nhiệm rồi in trạng thái sau.
    await new Promise((resolve) => setTimeout(resolve, 8000));
    const after = await d.ref.get();
    console.log(`Sau:   ${show(d.id, after.data() as Record<string, unknown>)}`);
  }
  console.log(apply
    ? `Đã đổi ${changes} hồ sơ. Bỏ qua ${problems} email.`
    : `Xem trước xong: ${changes} hồ sơ sẽ đổi, ${problems} email bỏ qua. Chạy lại với --apply khi đã kiểm tra.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
