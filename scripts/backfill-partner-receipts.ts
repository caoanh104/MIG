/**
 * Chuyển xác nhận "đã nhận hàng đối tác" cũ (status DA_NHAN, có receivedByUid và receivedAt trên
 * collaboration.items, do trình duyệt ghi trước khi có hàm máy chủ confirmPartnerGoods) sang
 * erp_contracts.partnerReceipts, để cổng lập lô (writeOrderLots) không chặn lại các hợp đồng đã nhận hàng.
 * Biên nhận chuyển sang được đánh dấu legacy: true, qty: 0 (bản cũ không ghi số lượng).
 *
 * Chỉ chuẩn bị script. Không tự chạy trên production.
 * Mặc định là xem trước. Thêm --apply mới ghi dữ liệu.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/backfill-partner-receipts.ts
 *   npx tsx scripts/backfill-partner-receipts.ts --apply
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

type Doc = Record<string, unknown>;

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

const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v);
const filled = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** Biên nhận cần bổ sung cho một hợp đồng (rỗng nếu không cần). */
export function legacyReceipts(contract: Doc): Record<string, Doc> {
  const collab = isMap(contract.collaboration) ? contract.collaboration : null;
  const items = collab && Array.isArray(collab.items) ? (collab.items as unknown[]) : [];
  const have = isMap(contract.partnerReceipts) ? contract.partnerReceipts : {};
  const out: Record<string, Doc> = {};
  for (const raw of items) {
    if (!isMap(raw) || raw.owner !== 'DOI_TAC' || raw.status !== 'DA_NHAN') continue;
    const id = raw.id;
    if (!filled(id) || isMap(have[id]) || !filled(raw.receivedByUid) || !filled(raw.receivedAt)) continue;
    out[id] = {
      itemId: id,
      scope: typeof raw.scope === 'string' ? raw.scope.slice(0, 300) : '',
      qty: 0,
      unit: '',
      note: 'Chuyển từ xác nhận cũ (trước khi có hàm máy chủ), chưa ghi số lượng.',
      by: '',
      byUid: raw.receivedByUid,
      at: raw.receivedAt,
      stockVoucherId: '',
      stockVoucherCode: '',
      legacy: true,
    };
  }
  return out;
}

async function main() {
  const apply = process.argv.includes('--apply');
  initializeApp({ credential: applicationDefault() });
  const db = getFirestore(readDatabaseId());
  const snap = await db.collection('erp_contracts').where('contractModel', '==', 'HOP_TAC_SAN_PHAM').get();
  let contracts = 0;
  let receipts = 0;
  for (const docSnap of snap.docs) {
    const data = docSnap.data() as Doc;
    const add = legacyReceipts(data);
    const n = Object.keys(add).length;
    if (n === 0) continue;
    contracts += 1;
    receipts += n;
    console.log(`${docSnap.id} (${String(data.code || '')}): ${n} phần đối tác cấp -> partnerReceipts`);
    if (apply) {
      const have = isMap(data.partnerReceipts) ? data.partnerReceipts : {};
      await docSnap.ref.update({ partnerReceipts: { ...have, ...add } });
    }
  }
  console.log(`${apply ? 'Đã ghi' : 'Xem trước'}: ${receipts} biên nhận trên ${contracts} hợp đồng.${apply ? '' : ' Thêm --apply để ghi.'}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
