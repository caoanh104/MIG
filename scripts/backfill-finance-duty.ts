/**
 * Gắn chức danh kế toán trên erp_users.
 * Hồ sơ phòng Tài chính chưa có financeDuty được đặt KE_TOAN_VIEN.
 * Không tự nâng ai lên Kế toán trưởng. Dùng --promote <profileId> khi chủ dự án đã xác nhận.
 *
 * Chỉ chuẩn bị script. Không tự chạy trên production.
 * Mặc định là xem trước. Thêm --apply mới ghi dữ liệu.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/backfill-finance-duty.ts
 *   npx tsx scripts/backfill-finance-duty.ts --promote usr-dept-nguyenquanghuy --apply
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

function readDatabaseId(): string {
  if (process.env.FIRESTORE_DATABASE_ID) return process.env.FIRESTORE_DATABASE_ID;
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
    firestoreDatabaseId?: string;
  };
  if (!applet.firestoreDatabaseId) throw new Error('Thiếu firestoreDatabaseId.');
  return applet.firestoreDatabaseId;
}

const apply = process.argv.includes('--apply');
const promoteFlag = process.argv.indexOf('--promote');
const promoteIds = new Set<string>();
if (promoteFlag >= 0) {
  for (const value of process.argv.slice(promoteFlag + 1)) {
    if (value.startsWith('--')) break;
    promoteIds.add(value);
  }
}

initializeApp({ credential: applicationDefault() });
const db = getFirestore(readDatabaseId());
const snap = await db.collection('erp_users').get();
let changed = 0;
for (const item of snap.docs) {
  const data = item.data();
  if (data.departmentCode !== 'PHONG_TAI_CHINH_KE_TOAN') continue;
  const next = promoteIds.has(item.id) ? 'KE_TOAN_TRUONG' : data.financeDuty === 'KE_TOAN_TRUONG' ? 'KE_TOAN_TRUONG' : 'KE_TOAN_VIEN';
  if (data.financeDuty === next) continue;
  changed += 1;
  console.log(`${apply ? 'GHI' : 'XEM'} ${item.id} ${data.email || ''} ${data.financeDuty || '(trống)'} -> ${next}`);
  if (apply) await item.ref.set({ financeDuty: next, updatedAt: new Date().toISOString() }, { merge: true });
}
console.log(`${apply ? 'Đã ghi' : 'Sẽ ghi'} ${changed} hồ sơ. Database ${readDatabaseId()}.`);
