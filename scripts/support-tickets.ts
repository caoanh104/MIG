/**
 * Xử lý phiếu Góp ý từ máy chủ, không qua giao diện.
 *
 *   export MIG_FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",...}'
 *   Bucket mặc định là mig-enterprise-support khi không đặt MIG_SUPPORT_STORAGE_BUCKET.
 *   npx tsx scripts/support-tickets.ts list --status new,reopened --json
 *   npx tsx scripts/support-tickets.ts reply --id GY-0001 --message-file ./tra-loi.txt --status waiting
 *   npx tsx scripts/support-tickets.ts reply --id GY-0001 --message-file ./noi-bo.txt --internal
 *   npx tsx scripts/support-tickets.ts set --id GY-0001 --status in_progress --priority P2 --fix-version abc123 --duplicate-of GY-0002
 *
 * MIG_FIREBASE_SERVICE_ACCOUNT là JSON tài khoản dịch vụ hoặc đường dẫn file.
 * Script không in nội dung khóa. Người nhận thấy tên "Đội ngũ triển khai MIG".
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import {
  SUPPORT_VENDOR_NAME,
  parsePriority,
  parseTicketStatus,
  type SupportTicket,
  type TicketStatus,
} from '../src/support/model';

const databaseId = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../firebase-applet-config.json'), 'utf8')
).firestoreDatabaseId as string;

function loadServiceAccount(): Record<string, unknown> {
  const raw = process.env.MIG_FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw new Error('Thiếu biến môi trường MIG_FIREBASE_SERVICE_ACCOUNT.');
  }
  const text = raw.trim().startsWith('{') ? raw : readFileSync(raw, 'utf8');
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (typeof parsed.client_email !== 'string' || typeof parsed.private_key !== 'string') {
      throw new Error('incomplete');
    }
    return parsed;
  } catch {
    throw new Error('MIG_FIREBASE_SERVICE_ACCOUNT không phải JSON tài khoản dịch vụ hợp lệ.');
  }
}

function arg(name: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] || '' : '';
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function signedUrl(bucketName: string, path: string): Promise<string> {
  const file = getStorage().bucket(bucketName).file(path);
  const [url] = await file.getSignedUrl({
    action: 'read',
    expires: Date.now() + 24 * 60 * 60 * 1000,
  });
  return url;
}

async function main() {
  const command = process.argv[2];
  const account = loadServiceAccount();
  const bucketName = process.env.MIG_SUPPORT_STORAGE_BUCKET || 'mig-enterprise-support';
  initializeApp({
    credential: cert(account as { projectId?: string; clientEmail: string; privateKey: string }),
    storageBucket: bucketName,
  });
  const db = getFirestore(databaseId);

  if (command === 'list') {
    const statuses = (arg('--status') || 'new')
      .split(',')
      .map((item) => parseTicketStatus(item))
      .filter((item): item is TicketStatus => Boolean(item));
    if (!statuses.length) throw new Error('Không hiểu --status.');
    const snap = await db.collection('support_tickets').where('status', 'in', statuses).limit(200).get();
    const rows = [];
    for (const docSnap of snap.docs) {
      const ticket = docSnap.data() as SupportTicket;
      const messages = await docSnap.ref.collection('messages').get();
      const notes = await docSnap.ref.collection('internal_notes').get();
      const thread = [];
      for (const message of messages.docs) {
        const data = message.data();
        const attachments = Array.isArray(data.attachments) ? data.attachments : [];
        const withUrls = [];
        for (const file of attachments) {
          let downloadUrl = '';
          try {
            downloadUrl = await signedUrl(bucketName, String(file.storagePath || ''));
          } catch {
            downloadUrl = '';
          }
          withUrls.push({ ...file, downloadUrl, downloadUrlTtlHours: 24 });
        }
        thread.push({ ...data, attachments: withUrls });
      }
      const ticketFiles = [];
      for (const file of ticket.attachments || []) {
        let downloadUrl = '';
        try {
          downloadUrl = await signedUrl(bucketName, String(file.storagePath || ''));
        } catch {
          downloadUrl = '';
        }
        ticketFiles.push({ ...file, downloadUrl, downloadUrlTtlHours: 24 });
      }
      rows.push({
        ...ticket,
        attachments: ticketFiles,
        thread,
        internalNotes: notes.docs.map((note) => note.data()),
      });
    }
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return;
  }

  if (command === 'reply') {
    const id = arg('--id');
    const messageFile = arg('--message-file');
    if (!id || !messageFile) throw new Error('Cần --id và --message-file.');
    const body = readFileSync(messageFile, 'utf8').trim();
    if (!body) throw new Error('Nội dung trả lời đang trống.');
    const ref = db.collection('support_tickets').doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new Error(`Không thấy phiếu ${id}.`);
    const ticket = snap.data() as SupportTicket;
    const now = new Date().toISOString();
    const status = arg('--status') ? parseTicketStatus(arg('--status')) : null;
    const priority = arg('--priority') ? parsePriority(arg('--priority')) : null;
    if (arg('--status') && !status) throw new Error('Không hiểu --status.');
    if (arg('--priority') && !priority) throw new Error('Không hiểu --priority.');
    if (hasFlag('--internal')) {
      const noteId = `note-${Date.now()}`;
      await ref.collection('internal_notes').doc(noteId).set({
        id: noteId,
        ticketId: id,
        authorUid: 'support-script',
        authorName: SUPPORT_VENDOR_NAME,
        body,
        createdAt: now,
      });
    } else {
      const messageId = `msg-${Date.now()}`;
      await ref.collection('messages').doc(messageId).set({
        id: messageId,
        ticketId: id,
        authorUid: 'support-script',
        authorName: SUPPORT_VENDOR_NAME,
        authorRole: 'VENDOR',
        body,
        internal: false,
        reporterUid: ticket.reporterUid,
        departmentCode: ticket.departmentCode || '',
        attachments: [],
        createdAt: now,
      });
    }
    const patch: Record<string, unknown> = { updatedAt: now };
    if (!hasFlag('--internal')) {
      patch.unreadForReporter = true;
      patch.lastMessageAt = now;
      patch.lastMessageFrom = 'VENDOR';
      if (!ticket.firstResponseAt) patch.firstResponseAt = now;
    }
    if (status) patch.status = status;
    if (priority) {
      patch.priority = priority;
      patch.priorityOverridden = true;
    }
    await ref.update(patch);
    process.stdout.write(`Đã ghi ${hasFlag('--internal') ? 'ghi chú nội bộ' : 'phản hồi'} cho ${id}.\n`);
    return;
  }

  if (command === 'set') {
    const id = arg('--id');
    if (!id) throw new Error('Cần --id.');
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (arg('--status')) {
      const status = parseTicketStatus(arg('--status'));
      if (!status) throw new Error('Không hiểu --status.');
      patch.status = status;
    }
    if (arg('--priority')) {
      const priority = parsePriority(arg('--priority'));
      if (!priority) throw new Error('Không hiểu --priority.');
      patch.priority = priority;
      patch.priorityOverridden = true;
    }
    if (arg('--fix-version')) patch.fixVersion = arg('--fix-version');
    if (arg('--duplicate-of')) patch.duplicateOf = arg('--duplicate-of');
    if (Object.keys(patch).length === 1) throw new Error('Chưa có trường nào để cập nhật.');
    await db.collection('support_tickets').doc(id).update(patch);
    process.stdout.write(`Đã cập nhật ${id}.\n`);
    return;
  }

  throw new Error('Lệnh: list | reply | set');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Lỗi không xác định';
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
