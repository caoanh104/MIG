/**
 * Bỏ thông tin nội bộ còn sót trong các liên kết báo giá, hợp đồng đã gửi khách (erp_signing_tokens).
 * Chỉ giữ các trường ở functions/src/publicPayload.ts. Không đổi mã liên kết, chữ ký hay nội dung khách đang xem.
 *
 * Mặc định chỉ xem trước, chỉ in số lượng và tên trường, không in giá trị hay mã liên kết. Thêm --apply mới ghi.
 *
 *   npx tsx scripts/trim-customer-links.ts [--apply]
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { publicPayload } from '../functions/src/publicPayload';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const applet = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8')) as { projectId: string; firestoreDatabaseId: string };
const apply = process.argv.includes('--apply');
initializeApp({ credential: applicationDefault(), projectId: process.env.GCLOUD_PROJECT || applet.projectId });
const store = getFirestore(process.env.FIRESTORE_DATABASE_ID || applet.firestoreDatabaseId);

async function main() {
  const found = await store.collection('erp_signing_tokens').where('docType', 'in', ['quote', 'contract']).get();
  const extra: Record<string, number> = {};
  let changed = 0;
  for (const row of found.docs) {
    const kind = row.get('docType') as 'quote' | 'contract';
    const payload = row.get('payload') as Record<string, unknown> | undefined;
    if (!payload || typeof payload !== 'object') continue;
    const dropped = Object.keys(payload).filter((key) => !(key in publicPayload(kind, payload)));
    if (!dropped.length) continue;
    changed += 1;
    for (const key of dropped) extra[`${kind}.${key}`] = (extra[`${kind}.${key}`] || 0) + 1;
    if (apply) {
      await store.runTransaction(async (tx) => {
        const live = await tx.get(row.ref);
        const now = live.get('payload') as Record<string, unknown> | undefined;
        if (now) tx.update(row.ref, { payload: publicPayload(kind, now) });
      });
    }
  }
  console.log(`Liên kết báo giá, hợp đồng: ${found.size}. Còn trường nội bộ: ${changed}. ${apply ? 'Đã dọn.' : 'Xem trước, chưa ghi.'}`);
  console.log(JSON.stringify(extra, null, 1));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
