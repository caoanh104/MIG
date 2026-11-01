/**
 * Xóa đúng 3 tờ trình demo cũ nếu chúng không gắn hồ sơ thật.
 * Không đụng tờ trình có sourceType hoặc sourceId.
 *
 * Mặc định chỉ in ra. Thêm --apply mới xóa.
 * Không chạy script này trên production trong quy trình phát triển.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/remove-seed-approvals.ts
 *   npx tsx scripts/remove-seed-approvals.ts --apply
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const SEED_IDS = ['APR-2026-108', 'APR-2026-109', 'APR-2026-105'];

function readDatabaseId(): string {
  if (process.env.FIRESTORE_DATABASE_ID) return process.env.FIRESTORE_DATABASE_ID;
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as {
    firestoreDatabaseId?: string;
  };
  if (!applet.firestoreDatabaseId) {
    throw new Error('Thiếu firestoreDatabaseId. Đặt FIRESTORE_DATABASE_ID.');
  }
  return applet.firestoreDatabaseId;
}

async function main() {
  const apply = process.argv.includes('--apply');
  initializeApp({ credential: applicationDefault() });
  const db = getFirestore(readDatabaseId());
  for (const id of SEED_IDS) {
    const ref = db.collection('erp_approvals').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      console.log(`${id}: không có trên database.`);
      continue;
    }
    const data = snap.data() || {};
    if (data.sourceType || data.sourceId) {
      console.log(`${id}: đang gắn hồ sơ ${data.sourceType || ''} ${data.sourceId || ''}, giữ nguyên.`);
      continue;
    }
    console.log(`${apply ? 'Xóa' : 'Sẽ xóa'} tờ trình demo ${id}.`);
    if (apply) await ref.delete();
  }
  if (!apply) console.log('Xem trước xong. Thêm --apply nếu muốn xóa các tờ trình demo không gắn hồ sơ.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
