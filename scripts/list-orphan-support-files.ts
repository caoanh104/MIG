/**
 * Liệt kê tệp mig-support không được phiếu nào tham chiếu.
 * Không xóa tệp. Không chạy nếu chưa đọc docs/support-storage-ownership.md.
 *
 *   export MIG_FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",...}'
 *   npx tsx scripts/list-orphan-support-files.ts
 *   npx tsx scripts/list-orphan-support-files.ts --json
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { orphanSupportPaths } from '../src/support/attachmentAccess';

const databaseId = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../firebase-applet-config.json'), 'utf8')
).firestoreDatabaseId as string;

function loadServiceAccount(): Record<string, unknown> {
  const raw = process.env.MIG_FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('Thiếu biến môi trường MIG_FIREBASE_SERVICE_ACCOUNT.');
  const text = raw.trim().startsWith('{') ? raw : readFileSync(raw, 'utf8');
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (typeof parsed.client_email !== 'string' || typeof parsed.private_key !== 'string') throw new Error('incomplete');
    return parsed;
  } catch {
    throw new Error('MIG_FIREBASE_SERVICE_ACCOUNT không phải JSON tài khoản dịch vụ hợp lệ.');
  }
}

function pathsFrom(value: unknown, into: Set<string>) {
  if (!Array.isArray(value)) return;
  for (const item of value) {
    const path = item && typeof item === 'object' ? String((item as { storagePath?: string }).storagePath || '') : '';
    if (path.startsWith('mig-support/')) into.add(path);
  }
}

async function main() {
  const account = loadServiceAccount();
  const bucketName = process.env.MIG_SUPPORT_STORAGE_BUCKET || 'mig-enterprise-support';
  initializeApp({
    credential: cert(account as { projectId?: string; clientEmail: string; privateKey: string }),
    storageBucket: bucketName,
  });
  const db = getFirestore(databaseId);
  const referenced = new Set<string>();
  let last: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let query = db.collection('support_tickets').orderBy('__name__').limit(200);
    if (last) query = query.startAfter(last);
    const snap = await query.get();
    if (snap.empty) break;
    for (const ticket of snap.docs) {
      pathsFrom(ticket.get('attachments'), referenced);
      const messages = await ticket.ref.collection('messages').get();
      for (const message of messages.docs) pathsFrom(message.get('attachments'), referenced);
    }
    last = snap.docs[snap.docs.length - 1];
    if (snap.size < 200) break;
  }
  const [files] = await getStorage().bucket(bucketName).getFiles({ prefix: 'mig-support/' });
  const orphans = orphanSupportPaths(files.map((file) => file.name), referenced);
  const docReferenced = new Set<string>();
  let docLast: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let docQuery = db.collection('erp_doc_revisions').orderBy('__name__').limit(200);
    if (docLast) docQuery = docQuery.startAfter(docLast);
    const docSnap = await docQuery.get();
    if (docSnap.empty) break;
    for (const revision of docSnap.docs) {
      const fileList = revision.get('files');
      if (!Array.isArray(fileList)) continue;
      for (const item of fileList) {
        const path = item && typeof item === 'object' ? String((item as { storagePath?: string }).storagePath || '') : '';
        if (path.startsWith('mig-docs/')) docReferenced.add(path);
      }
    }
    docLast = docSnap.docs[docSnap.docs.length - 1];
    if (docSnap.size < 200) break;
  }
  const [docFiles] = await getStorage().bucket(bucketName).getFiles({ prefix: 'mig-docs/' });
  const docOrphans = docFiles.map((file) => file.name).filter((name) => name.startsWith('mig-docs/') && !name.endsWith('/') && !docReferenced.has(name));
  const report = {
    bucket: bucketName,
    referenced: referenced.size,
    orphans: orphans.length,
    paths: orphans,
    docReferenced: docReferenced.size,
    docOrphans: docOrphans.length,
    docPaths: docOrphans,
  };
  if (process.argv.includes('--json')) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else {
    process.stdout.write(`Bucket ${bucketName}: ${orphans.length} tệp không được phiếu tham chiếu.\n`);
    for (const path of orphans) process.stdout.write(`${path}\n`);
    process.stdout.write(`Tệp mig-docs không ghi trên phiên bản: ${docOrphans.length}.\n`);
    for (const path of docOrphans) process.stdout.write(`${path}\n`);
    process.stdout.write('Script chỉ liệt kê. Không xóa tệp.\n');
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Lỗi không xác định';
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
