/**
 * Hồ sơ nghiệp vụ thiếu trường entity được coi là MIG trong rules.
 * Script này ghi entity: 'MIG' cho bản ghi đang thiếu, để truy vấn theo pháp nhân thấy đủ dữ liệu cũ.
 * Không đổi bản ghi đã có entity. Không đụng database khác.
 *
 * Chỉ xem trước nếu không có --apply.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/backfill-record-entity.ts
 *   npx tsx scripts/backfill-record-entity.ts --apply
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

const COLLECTIONS = [
  'erp_customers', 'erp_leads', 'erp_quotes', 'erp_contracts', 'erp_payments',
  'erp_finance_entries', 'erp_commissions', 'erp_inventory', 'erp_assets',
  'erp_projects', 'erp_employees', 'erp_price_policies', 'erp_warranty_tickets',
  'erp_deployment_handovers', 'erp_sales_activities', 'erp_site_surveys',
  'erp_customer_care', 'erp_sales_targets', 'erp_maintenance_schedules'
];

const apply = process.argv.includes('--apply');
initializeApp({ credential: applicationDefault() });
const db = getFirestore(readDatabaseId());
for (const name of COLLECTIONS) {
  const snap = await db.collection(name).get();
  let missing = 0;
  for (const item of snap.docs) {
    const entity = item.data().entity;
    if (entity === 'MIG' || entity === 'MVN' || entity === 'MSG' || entity === 'ALL') continue;
    missing += 1;
    console.log(`${apply ? 'GHI' : 'XEM'} ${name}/${item.id} entity trống -> MIG`);
    if (apply) await item.ref.set({ entity: 'MIG', updatedAt: new Date().toISOString() }, { merge: true });
  }
  console.log(`${name}: ${missing} bản ghi thiếu entity.`);
}
