import type { SupportAttachment } from './model';
import { fileExtension } from './documentFiles';

const TICKET_ID = /^GY-[0-9]{4,8}$/;
const LEAF = /^[A-Za-z0-9_.-]{8,160}$/;
export const MAX_TICKET_ATTACHMENTS = 40;

export function supportFileLeaf(fileId: string, fileName: string): string {
  // Giữ đuôi tệp khi tên quá dài: kho tệp đối chiếu đuôi với loại tệp.
  const ext = fileExtension(fileName);
  const suffix = ext ? `.${ext}` : '';
  const stem = suffix ? fileName.trim().slice(0, -suffix.length) : fileName;
  const safeName = stem.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, Math.max(1, 80 - suffix.length)) + suffix;
  return `${fileId}-${safeName}`;
}

export function buildSupportStoragePath(ticketId: string, uid: string, fileId: string, fileName: string): string {
  const leaf = supportFileLeaf(fileId, fileName);
  if (!TICKET_ID.test(ticketId) || !uid || uid.includes('/') || !LEAF.test(leaf)) {
    throw new Error('Đường dẫn tệp không hợp lệ.');
  }
  return `mig-support/${ticketId}/${uid}/${leaf}`;
}

export function isLegacySupportPath(path: string, ticketId: string): boolean {
  const parts = path.split('/');
  return parts.length === 3 && parts[0] === 'mig-support' && parts[1] === ticketId && LEAF.test(parts[2] || '');
}

export function listedAttachmentPaths(ticket: { attachments?: SupportAttachment[] | null }): Set<string> {
  const paths = new Set<string>();
  for (const item of ticket.attachments || []) {
    if (item && typeof item.storagePath === 'string' && item.storagePath) paths.add(item.storagePath);
  }
  return paths;
}

/** Chỉ hiện tệp đã ghi trên phiếu. Tệp 2 đoạn cũ vẫn hiện vì đã lưu trên tin nhắn từ trước. */
export function visibleMessageAttachments(
  ticket: { id: string; attachments?: SupportAttachment[] | null },
  messageAttachments: SupportAttachment[] | undefined
): SupportAttachment[] {
  const listed = listedAttachmentPaths(ticket);
  return (messageAttachments || []).filter((file) => {
    if (!file?.storagePath) return false;
    if (listed.has(file.storagePath)) return true;
    return isLegacySupportPath(file.storagePath, ticket.id);
  });
}

export function unthreadedTicketAttachments(
  ticket: { id: string; attachments?: SupportAttachment[] | null },
  messages: { attachments?: SupportAttachment[] }[]
): SupportAttachment[] {
  const shown = new Set<string>();
  for (const message of messages) {
    for (const file of visibleMessageAttachments(ticket, message.attachments)) {
      if (file.storagePath) shown.add(file.storagePath);
    }
  }
  return (ticket.attachments || []).filter((file) => file?.storagePath && !shown.has(file.storagePath));
}

export function mergeSupportAttachments(prev: unknown, next: SupportAttachment[], max = MAX_TICKET_ATTACHMENTS): SupportAttachment[] {
  const existing = Array.isArray(prev)
    ? prev.filter((item): item is SupportAttachment => Boolean(item) && typeof (item as SupportAttachment).storagePath === 'string')
    : [];
  const seen = new Set(existing.map((item) => item.storagePath));
  const merged = [...existing];
  for (const item of next) {
    if (!item?.storagePath || seen.has(item.storagePath)) continue;
    seen.add(item.storagePath);
    merged.push(item);
  }
  if (merged.length > max) throw new Error('Mỗi phiếu tối đa 40 tệp đính kèm.');
  return merged;
}

export function orphanSupportPaths(objectNames: string[], referenced: Iterable<string>): string[] {
  const known = new Set(referenced);
  return objectNames.filter((name) => name.startsWith('mig-support/') && !known.has(name)).sort();
}
