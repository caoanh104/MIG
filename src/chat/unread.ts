// Tính tin chưa đọc từ `reads/{uid}`. Logic thuần.
import type { ChatMessage, ChatRead, ChatRoom } from './types';
import { tsMillis, type TsLike } from './time';

type ReadLike = { lastReadAt?: TsLike; muted?: boolean } | null | undefined;

/** Phòng có tin mới hơn lần đọc cuối không. Chưa từng đọc mà phòng có tin thì tính là chưa đọc. */
export function roomHasUnread(room: Pick<ChatRoom, 'lastMessageAt'>, read: ReadLike): boolean {
  const last = tsMillis(room.lastMessageAt);
  if (last === null) return false;
  const seen = tsMillis(read?.lastReadAt ?? null);
  return seen === null || last > seen;
}

/** Đếm tin của người khác sau mốc đã đọc, trong danh sách tin đang có. Tin đã thu hồi không tính. */
export function countUnreadMessages(
  messages: Pick<ChatMessage, 'senderUid' | 'createdAt' | 'recalledAt'>[],
  lastReadAt: TsLike,
  myUid: string
): number {
  const seen = tsMillis(lastReadAt) ?? -Infinity;
  let n = 0;
  for (const m of messages) {
    if (m.senderUid === myUid || m.recalledAt) continue;
    const at = tsMillis(m.createdAt);
    if (at !== null && at > seen) n++;
  }
  return n;
}

/** Hiển thị số: 0 thì rỗng, trên 99 thì "99+". */
export function unreadLabel(count: number): string {
  if (!count || count < 0) return '';
  return count > 99 ? '99+' : String(count);
}

/**
 * Số tin chưa đọc của một phòng để hiện huy hiệu. Đã đếm xong thì dùng số đếm (có thể 0:
 * phòng mới tạo, `lastMessageAt` là giờ tạo nhưng chưa có tin nào). Chưa đếm xong thì tạm tính 1.
 */
export function roomUnreadCount(
  room: Pick<ChatRoom, 'lastMessageAt'>,
  read: ReadLike,
  count: number | undefined
): number {
  if (read === undefined || !roomHasUnread(room, read)) return 0;
  return count === undefined ? 1 : Math.max(0, count);
}

/**
 * Tổng cho nút "Tin nhắn": cộng số đếm từng phòng, bỏ phòng tắt thông báo.
 * `reads[id] === null`: chưa từng đọc. `undefined`: đang tải, bỏ qua.
 * Phòng chưa có số đếm (đang tải) nhưng có tin mới thì tính 1; đếm xong được 0 thì không tính.
 */
export function totalUnread(
  rooms: Pick<ChatRoom, 'id' | 'lastMessageAt'>[],
  reads: Record<string, ReadLike>,
  counts: Record<string, number | undefined>
): number {
  let total = 0;
  for (const room of rooms) {
    const read = reads[room.id];
    if (read === undefined) continue; // chưa tải xong trạng thái đọc: chưa tính, tránh số nhảy
    if (read?.muted) continue;
    total += roomUnreadCount(room, read, counts[room.id]);
  }
  return total;
}

/** Ai đã xem tin này (trừ người gửi), dựa trên `lastReadAt` của từng thành viên. */
export function seenBy(
  message: Pick<ChatMessage, 'senderUid' | 'createdAt'>,
  reads: Record<string, Pick<ChatRead, 'lastReadAt'> | ReadLike>
): string[] {
  const at = tsMillis(message.createdAt);
  if (at === null) return [];
  return Object.entries(reads)
    .filter(([uid, read]) => uid !== message.senderUid && (tsMillis(read?.lastReadAt ?? null) ?? -1) >= at)
    .map(([uid]) => uid);
}
