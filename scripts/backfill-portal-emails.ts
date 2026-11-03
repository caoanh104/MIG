/**
 * Gắn email khách/đối tác (viewerEmails) lên chính hồ sơ erp_customers, hợp đồng,
 * phiếu bảo hành và biên bản nghiệm thu để Firestore rules cho cổng khách đọc đúng hồ sơ.
 * Cổng khách tra hồ sơ đăng nhập bằng where('viewerEmails', 'array-contains', email)
 * trên erp_customers, nên hồ sơ khách thiếu viewerEmails sẽ không đăng nhập cổng được.
 *
 * Chỉ chuẩn bị script. Không tự chạy trên production.
 * Mặc định là xem trước. Thêm --apply mới ghi dữ liệu.
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS=/đường/dẫn/service-account.json
 *   npx tsx scripts/backfill-portal-emails.ts
 *   npx tsx scripts/backfill-portal-emails.ts --apply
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
  if (!applet.firestoreDatabaseId) {
    throw new Error('Thiếu firestoreDatabaseId. Đặt FIRESTORE_DATABASE_ID.');
  }
  return applet.firestoreDatabaseId;
}

function emailsFromCustomer(data: FirebaseFirestore.DocumentData): string[] {
  const found = new Set<string>();
  const push = (value: unknown) => {
    if (typeof value === 'string' && value.includes('@')) found.add(value.trim().toLowerCase());
  };
  push(data.email);
  if (Array.isArray(data.contacts)) {
    for (const contact of data.contacts) {
      if (contact && typeof contact === 'object') push((contact as { email?: unknown }).email);
    }
  }
  if (Array.isArray(data.viewerEmails)) {
    for (const email of data.viewerEmails) push(email);
  }
  return Array.from(found);
}

async function main() {
  const apply = process.argv.includes('--apply');
  initializeApp({ credential: applicationDefault() });
  const db = getFirestore(readDatabaseId());
  const customers = await db.collection('erp_customers').get();
  const byId = new Map<string, string[]>();
  const byName = new Map<string, string[]>();
  let updates = 0;
  for (const snap of customers.docs) {
    const data = snap.data();
    const emails = emailsFromCustomer(data);
    if (emails.length === 0) continue;
    const current = Array.isArray(data.viewerEmails) ? data.viewerEmails.map(String) : [];
    const same = current.length === emails.length && emails.every((email) => current.includes(email));
    if (same) continue;
    updates += 1;
    console.log(`${apply ? 'Ghi' : 'Sẽ ghi'} erp_customers/${snap.id} -> ${emails.join(', ')}`);
    if (apply) {
      await snap.ref.set({ viewerEmails: emails }, { merge: true });
    }
  }
  customers.forEach((snap) => {
    const data = snap.data();
    const emails = emailsFromCustomer(data);
    byId.set(snap.id, emails);
    if (typeof data.name === 'string') byName.set(data.name, emails);
    if (!apply && emails.length === 0) {
      console.log(`Khách ${snap.id} chưa có email.`);
    }
  });

  const collections = ['erp_contracts', 'erp_warranty_tickets', 'erp_acceptances'] as const;
  for (const name of collections) {
    const snap = await db.collection(name).get();
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const customerId = typeof data.customerId === 'string' ? data.customerId : '';
      const label = String(data.partnerName || data.customerName || '');
      const nonEmpty = (list?: string[]) => (list && list.length > 0 ? list : undefined);
      // customerId là liên kết chính xác: nếu có thì CHỈ tin khách đó, không bao giờ dò theo tên
      // (tên trùng hoặc lệch có thể cấp quyền xem hồ sơ cho một khách khác).
      const fromCustomer =
        customerId && byId.has(customerId)
          ? nonEmpty(byId.get(customerId)) || emailsFromCustomer(data)
          : nonEmpty(byName.get(label)) || emailsFromCustomer(data);
      const rawCurrent = Array.isArray(data.viewerEmails) ? data.viewerEmails.map(String) : [];
      // Giữ email đã gắn tay trước đó (chuẩn hóa chữ thường như rules/truy vấn), chỉ thêm email còn thiếu
      const current = rawCurrent.map((email) => email.trim().toLowerCase()).filter((email) => email.includes('@'));
      const emails = Array.from(new Set([...fromCustomer, ...current]));
      if (emails.length === 0) {
        console.log(`Bỏ qua ${name}/${docSnap.id}: không tìm thấy email khách.`);
        continue;
      }
      const same =
        rawCurrent.length === emails.length && emails.every((email) => rawCurrent.includes(email));
      if (same && (data.customerEmail || fromCustomer.length === 0)) continue;
      updates += 1;
      console.log(`${apply ? 'Ghi' : 'Sẽ ghi'} ${name}/${docSnap.id} -> ${emails.join(', ')}`);
      if (apply) {
        await docSnap.ref.set(
          { viewerEmails: emails, customerEmail: data.customerEmail || fromCustomer[0] || emails[0] },
          { merge: true }
        );
      }
    }
  }
  console.log(apply ? `Đã cập nhật ${updates} hồ sơ.` : `Xem trước xong, ${updates} hồ sơ sẽ được gắn email. Chạy lại với --apply khi đã kiểm tra.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
