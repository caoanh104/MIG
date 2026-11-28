// Quy tắc tin nhắn: thu hồi 15 phút, xem trước ≤140 ký tự, dựng dữ liệu gửi đúng LIMITS, quyền đăng kênh công ty.
// Logic thuần: không nạp Firebase. chatStore thêm createdAt = serverTimestamp() khi ghi.
import type { ChatAttachment, ChatMessage, ChatMessageKind, ChatRecordRef, ChatRoom } from './types';
import { COMPANY_POSTER_DEPTS, LIMITS, RECALL_WINDOW_MS } from './types';
import { tsMillis } from './time';

/** Người gửi còn thu hồi được không (trong 15 phút, chưa thu hồi, tin do người dùng tạo). */
export function canRecall(
  message: Pick<ChatMessage, 'senderUid' | 'createdAt' | 'recalledAt' | 'kind'>,
  myUid: string,
  nowMs: number
): boolean {
  if (message.senderUid !== myUid || message.recalledAt) return false;
  if (!['TEXT', 'FILE', 'RECORD'].includes(message.kind)) return false;
  const at = tsMillis(message.createdAt);
  if (at === null) return true; // tin vừa gửi, máy chủ chưa gán giờ
  return nowMs - at < RECALL_WINDOW_MS;
}

/** Số phút còn lại để thu hồi (làm tròn lên), 0 nếu hết hạn. */
export function recallMinutesLeft(createdAt: ChatMessage['createdAt'] | null | undefined, nowMs: number): number {
  const at = tsMillis(createdAt);
  if (at === null) return Math.ceil(RECALL_WINDOW_MS / 60000);
  const left = RECALL_WINDOW_MS - (nowMs - at);
  return left > 0 ? Math.ceil(left / 60000) : 0;
}

/** Cắt chuỗi về tối đa `max` ký tự (đếm theo ký tự hiển thị), thêm "…" nếu bị cắt. */
export function clip(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars.slice(0, Math.max(0, max - 1)).join('') + '…';
}

/** Dòng xem trước cho danh sách phòng, ≤ LIMITS.preview ký tự. */
export function messagePreview(
  message: Pick<ChatMessage, 'kind' | 'text' | 'attachments' | 'record' | 'recalledAt' | 'senderName'>,
  withSender = false
): string {
  let body: string;
  if (message.recalledAt) body = 'Tin nhắn đã thu hồi';
  else if (message.kind === 'RECORD') body = 'Hồ sơ: ' + (message.record?.label || '');
  else if (message.kind === 'FILE') {
    const n = message.attachments?.length || 0;
    const t = (message.text || '').trim();
    body = t || (n === 1 ? 'Tệp: ' + (message.attachments?.[0]?.name || '') : `${n} tệp đính kèm`);
  } else if (message.kind === 'AI') body = (message.text || '').trim() || 'Trợ lý MIG đã trả lời';
  else if (message.kind === 'CALL') body = 'Cuộc gọi';
  else body = (message.text || '').trim();
  body = body.replace(/\s+/g, ' ');
  const full = withSender && message.senderName ? `${message.senderName}: ${body}` : body;
  return clip(full, LIMITS.preview);
}

export interface NewMessageInput {
  kind: Extract<ChatMessageKind, 'TEXT' | 'FILE' | 'RECORD'>;
  senderUid: string;
  senderName: string;
  text?: string;
  record?: ChatRecordRef;
  attachments?: ChatAttachment[];
  mentions?: string[];
  replyTo?: string;
}

export type NewMessageData = Omit<ChatMessage, 'id' | 'createdAt'>;

export type BuildResult = { ok: true; data: NewMessageData } | { ok: false; error: string };

/**
 * Dựng dữ liệu tin nhắn hợp lệ theo hợp đồng. Không đưa trường rỗng/undefined vào (rules kiểm tra hình dạng).
 * Trả lỗi tiếng Việt để hiện thẳng cho người dùng.
 */
export function buildMessageData(input: NewMessageInput): BuildResult {
  if (!input.senderUid) return { ok: false, error: 'Bạn chưa đăng nhập.' };
  if (!['TEXT', 'FILE', 'RECORD'].includes(input.kind)) return { ok: false, error: 'Loại tin nhắn không hợp lệ.' };
  const text = (input.text || '').replace(/\r\n/g, '\n').trim();
  if (Array.from(text).length > LIMITS.text) {
    return { ok: false, error: `Tin nhắn dài quá ${LIMITS.text} ký tự. Hãy chia thành nhiều tin.` };
  }
  const data: NewMessageData = {
    senderUid: input.senderUid,
    senderName: clip((input.senderName || 'Nhân sự').trim(), LIMITS.name),
    kind: input.kind,
  };
  if (input.kind === 'TEXT') {
    if (!text) return { ok: false, error: 'Tin nhắn đang trống.' };
  }
  if (input.kind === 'RECORD') {
    const r = input.record;
    if (!r || !r.collection || !r.id) return { ok: false, error: 'Chưa chọn hồ sơ để gửi.' };
    data.record = {
      collection: String(r.collection).slice(0, 100),
      id: String(r.id).slice(0, 200),
      label: clip((r.label || r.id).trim(), LIMITS.name),
    };
  }
  if (input.kind === 'FILE') {
    const files = input.attachments || [];
    if (!files.length) return { ok: false, error: 'Chưa có tệp đính kèm.' };
    if (files.length > LIMITS.attachments) {
      return { ok: false, error: `Mỗi tin chỉ đính kèm tối đa ${LIMITS.attachments} tệp.` };
    }
    data.attachments = files.map((f) => ({ path: f.path, name: f.name, size: f.size, contentType: f.contentType }));
  }
  if (text) data.text = text;
  const mentions = [...new Set((input.mentions || []).filter(Boolean))].filter((uid) => uid !== input.senderUid);
  if (mentions.length) data.mentions = mentions.slice(0, LIMITS.mentions);
  if (input.replyTo) data.replyTo = input.replyTo;
  return { ok: true, data };
}

export interface PosterProfile {
  role?: string;
  departmentCode?: string;
  accountKind?: string;
  status?: string;
}

/** Nhân sự nội bộ dùng được nhắn tin (không phải tài khoản khách, hồ sơ còn hoạt động). */
export function isChatStaff(user: PosterProfile | null | undefined): boolean {
  if (!user) return false;
  // Khớp firestore.rules (chatUser): chỉ hồ sơ nhân sự ('' hoặc STAFF); đối tác, nhà cung cấp, khách hàng không dùng chat.
  if (user.accountKind && user.accountKind !== 'STAFF') return false;
  return !user.status || user.status === 'ACTIVE';
}

/** Được đăng vào kênh toàn công ty: SUPREME_ADMIN, Ban TGĐ, Phòng HCNS. Rules vẫn là nơi quyết định. */
export function canPostInCompany(user: PosterProfile | null | undefined): boolean {
  if (!isChatStaff(user)) return false;
  if (user!.role === 'SUPREME_ADMIN') return true;
  return (COMPANY_POSTER_DEPTS as readonly string[]).includes(user!.departmentCode || '');
}

/** Người dùng có gõ tin được trong phòng này không, kèm lý do để hiện khi bị ẩn hộp soạn tin. */
export function composerState(
  room: Pick<ChatRoom, 'type'>,
  user: PosterProfile | null | undefined
): { canPost: boolean; reason?: string } {
  if (!isChatStaff(user)) return { canPost: false, reason: 'Chỉ nhân sự nội bộ được nhắn tin.' };
  if (room.type === 'COMPANY' && !canPostInCompany(user)) {
    return {
      canPost: false,
      reason: 'Kênh Toàn công ty chỉ dành cho thông báo của Ban Tổng Giám đốc và Phòng Hành chính Nhân sự. Bạn xem được mọi tin ở đây.',
    };
  }
  return { canPost: true };
}

/** Ghim/bỏ ghim, giữ tối đa LIMITS.pins. Trả null nếu đã đủ chỗ. */
export function togglePin(pinned: string[] | undefined, messageId: string): string[] | null {
  const list = pinned || [];
  if (list.includes(messageId)) return list.filter((id) => id !== messageId);
  if (list.length >= LIMITS.pins) return null;
  return [...list, messageId];
}
