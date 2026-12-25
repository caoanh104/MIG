/**
 * Ghi mục kiêm nhiệm ĐÃ XÁC NHẬN từ dữ liệu mẫu SECONDMENT_SEED (src/utils/personnelSecondment.ts) lên hồ sơ nhân sự
 * erp_employees của đúng người, nối với tài khoản erp_users qua profileId. Sau khi ghi, trigger
 * syncDeptChatRoomsOnEmployee tính lại nhóm chat và quyền kiêm nhiệm (extraDeptUntil / extraDeptHeadUntil).
 *
 * Chọn người: --person <khóa mẫu>=<email chính>, ví dụ --person huong-mvn=ten@mig.com.vn. Khóa mẫu là phần sau
 * "seed-" trong id mục mẫu (huy-mvn, dao-thi-linh-mig-kd, ha-minh-tung-mig-kd, hoang-khanh-tung-mig-tt...).
 * Phòng Đầu tư chưa có nhóm quyền: xác nhận mục đó chỉ để hiện danh sách, không cấp extraDeptUntil.
 * Email trùng nhiều hồ sơ erp_users: thêm --profile <khóa mẫu>=<id hồ sơ>.
 * Bắt buộc --by "<tên người xác nhận>" (ghi vào confirmedBy / updatedBy).
 *
 * Chỉ ghi trường `secondments` (và `profileId` khi hồ sơ nhân sự trùng email chưa gắn tài khoản). Không đụng trường khác.
 * Thiếu hồ sơ nhân sự: mặc định bỏ qua. --create-missing tạo hồ sơ tối thiểu (mã, ngày vào làm, bằng cấp để trống,
 * lương 0, trạng thái ACTIVE) để Hành chính – Nhân sự bổ sung sau ở Phân hệ 16.
 *
 * Mặc định là xem trước. Thêm --apply mới ghi. Chưa chạy trên production.
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json   # hoặc Cloud Shell
 *   npx tsx scripts/confirm-secondment-seed.ts --by "Tên HC-NS" --person huong-mvn=a@mig.com.vn --person ...
 *   npx tsx scripts/confirm-secondment-seed.ts --by "Tên HC-NS" --person ... --apply [--create-missing]
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { secondmentSummary, type Secondment } from '../src/utils/personnelSecondment';
import { pickProfile, planEmployee, seedByKey, type EmployeeRow } from '../src/utils/secondmentSeedConfirm';

function args(name: string): string[] {
  const out: string[] = [];
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === name && argv[i + 1] !== undefined) out.push(argv[i + 1]);
    else if (argv[i].startsWith(`${name}=`)) out.push(argv[i].slice(name.length + 1));
  }
  return out.map((v) => v.trim()).filter(Boolean);
}
function pairs(name: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const raw of args(name)) {
    const at = raw.indexOf('=');
    if (at > 0) m.set(raw.slice(0, at).trim(), raw.slice(at + 1).trim());
  }
  return m;
}

const apply = process.argv.includes('--apply');
const createMissing = process.argv.includes('--create-missing');
const by = args('--by')[0] || '';
const people = pairs('--person');
const chosen = pairs('--profile');

if (!by || people.size === 0) {
  console.error('Cách dùng: npx tsx scripts/confirm-secondment-seed.ts --by "Tên người xác nhận" --person <khóa mẫu>=<email> [...] [--profile <khóa mẫu>=<id>] [--create-missing] [--apply]');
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

const list = (items: Secondment[]) => (items.length
  ? items.map((s) => `    - ${s.id}: ${secondmentSummary(s)} | ${s.status}${s.confirmed ? ', đã xác nhận' : ', chưa xác nhận'}`).join('\n')
  : '    (không có)');

async function main() {
  const now = new Date().toISOString();
  let planned = 0;
  let skipped = 0;
  for (const [key, rawEmail] of people) {
    const email = rawEmail.toLowerCase();
    const seed = seedByKey(key);
    console.log(`\n== ${key} (${email})`);
    if (!seed) {
      skipped += 1;
      console.warn('  BỎ QUA: không có mục mẫu với khóa này.');
      continue;
    }
    const profiles = await db.collection('erp_users').where('email', '==', email).limit(5).get();
    const { profile, issue } = pickProfile(profiles.docs.map((d) => ({ id: d.id, data: d.data() })), chosen.get(key) || '');
    if (!profile) {
      skipped += 1;
      console.warn(`  BỎ QUA: ${issue}`);
      for (const d of profiles.docs) {
        console.warn(`    erp_users/${d.id}: ${String(d.get('fullName') || '')} | ${String(d.get('role') || '')} | ${String(d.get('status') || 'ACTIVE')} | entity=${String(d.get('entity') || '')}`);
      }
      continue;
    }
    console.log(`  Tài khoản: erp_users/${profile.id} | ${String(profile.data.fullName || '')} | ${String(profile.data.departmentCode || '')} | ${String(profile.data.role || '')} | entity=${String(profile.data.entity || '')}`);
    const [byProfile, byEmail] = await Promise.all([
      db.collection('erp_employees').where('profileId', '==', profile.id).limit(5).get(),
      db.collection('erp_employees').where('email', '==', email).limit(5).get(),
    ]);
    const employees = new Map<string, EmployeeRow>();
    for (const d of [...byProfile.docs, ...byEmail.docs]) employees.set(d.id, { id: d.id, data: d.data() });
    const plan = planEmployee({ seedKey: key, seed, profile, employees: [...employees.values()], by, now, createMissing });
    if (plan.action === 'skip') {
      skipped += 1;
      console.warn(`  BỎ QUA: ${plan.reason}`);
      continue;
    }
    planned += 1;
    const ref = db.collection('erp_employees').doc(plan.employeeId);
    if (plan.action === 'create') {
      console.log(`  ${apply ? 'Tạo' : 'Sẽ tạo'} hồ sơ nhân sự tối thiểu erp_employees/${plan.employeeId} (profileId=${profile.id}), mục:`);
      console.log(list(plan.doc.secondments as Secondment[]));
      if (apply) await ref.create(JSON.parse(JSON.stringify(plan.doc)));
    } else {
      console.log(`  Hồ sơ nhân sự erp_employees/${plan.employeeId}. Trước:`);
      console.log(list(plan.before));
      console.log(`  Sau${plan.setProfileId ? ` (gắn profileId=${profile.id})` : ''}:`);
      console.log(list(plan.secondments));
      if (apply) {
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          const linked = snap.get('profileId');
          if (!snap.exists || (typeof linked === 'string' && linked !== '' && linked !== profile.id)) {
            throw new Error(`erp_employees/${plan.employeeId} vừa thay đổi, chạy lại script.`);
          }
          tx.update(ref, {
            secondments: JSON.parse(JSON.stringify(plan.secondments)),
            ...(plan.setProfileId ? { profileId: profile.id } : {}),
          });
        });
      }
    }
    if (apply) {
      // Chờ trigger tính lại quyền kiêm nhiệm rồi in kết quả trên tài khoản.
      await new Promise((resolve) => setTimeout(resolve, 8000));
      const after = await db.collection('erp_users').doc(profile.id).get();
      const keys = (field: string) => Object.keys((after.get(field) as Record<string, unknown>) || {}).join(', ') || '-';
      console.log(`  Tài khoản sau: phòng kiêm nhiệm có quyền = ${keys('extraDeptUntil')}; trưởng phòng kiêm nhiệm = ${keys('extraDeptHeadUntil')}`);
    }
  }
  console.log(`\n${apply ? 'Đã ghi' : 'Xem trước xong'}: ${planned} người${apply ? '' : ' sẽ được ghi'}, bỏ qua ${skipped}.${apply ? '' : ' Chạy lại với --apply khi đã kiểm tra.'}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
