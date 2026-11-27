// Gộp, sắp xếp, đặt tên và nhóm danh sách phòng. Logic thuần, không gọi Firestore.
import type { ChatRoom, ChatRoomType } from './types';
import { COMPANY_ROOM_ID } from './types';
import { tsMillis } from './time';

export interface ChatPerson {
  uid: string;
  name: string;
  departmentName?: string;
  title?: string;
}

/** Thứ tự nhóm trong cột danh sách. */
export const ROOM_SECTIONS: { type: ChatRoomType; label: string }[] = [
  { type: 'COMPANY', label: 'Toàn công ty' },
  { type: 'DEPT', label: 'Phòng ban' },
  { type: 'GROUP', label: 'Nhóm' },
  { type: 'DM', label: 'Cá nhân' },
  { type: 'AI', label: 'Trợ lý MIG' },
];

/** Mới nhất lên đầu. Phòng chưa có tin xếp theo `createdAt`. Cùng thời điểm thì theo id để ổn định. */
export function roomActivityMs(room: Pick<ChatRoom, 'lastMessageAt' | 'createdAt'>): number {
  return tsMillis(room.lastMessageAt) ?? tsMillis(room.createdAt) ?? 0;
}

export function sortRooms<T extends Pick<ChatRoom, 'id' | 'lastMessageAt' | 'createdAt'>>(rooms: T[]): T[] {
  return [...rooms].sort((a, b) => {
    const diff = roomActivityMs(b) - roomActivityMs(a);
    if (diff !== 0) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Gộp danh sách phòng của truy vấn `memberUids array-contains` với phòng `company` (đọc riêng bằng id).
 * Bỏ trùng theo id: bản đọc riêng của `company` được ưu tiên vì luôn mới nhất.
 */
export function mergeRooms(memberRooms: ChatRoom[], companyRoom: ChatRoom | null): ChatRoom[] {
  const byId = new Map<string, ChatRoom>();
  for (const room of memberRooms) byId.set(room.id, room);
  if (companyRoom) byId.set(COMPANY_ROOM_ID, { ...companyRoom, id: COMPANY_ROOM_ID });
  return sortRooms([...byId.values()]);
}

/** Tên hiển thị: DM lấy tên người kia, AI là "Trợ lý MIG", còn lại dùng `name`. */
export function roomDisplayName(
  room: Pick<ChatRoom, 'type' | 'name' | 'memberUids' | 'departmentCode'>,
  myUid: string,
  people: Map<string, ChatPerson>
): string {
  if (room.type === 'AI') return 'Trợ lý MIG';
  if (room.type === 'COMPANY') return room.name?.trim() || 'Toàn công ty';
  if (room.type === 'DM') {
    const other = (room.memberUids || []).find((uid) => uid !== myUid);
    if (!other) return 'Ghi chú của tôi';
    return people.get(other)?.name || 'Nhân sự (chưa có tên)';
  }
  if (room.type === 'DEPT') return room.name?.trim() || room.departmentCode || 'Phòng ban';
  return room.name?.trim() || 'Nhóm chưa đặt tên';
}

/** Bỏ dấu tiếng Việt và viết thường, để tìm "nguyen" ra "Nguyễn". */
export function foldVi(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function filterRooms<T extends ChatRoom>(
  rooms: T[],
  search: string,
  myUid: string,
  people: Map<string, ChatPerson>
): T[] {
  const q = foldVi(search);
  if (!q) return rooms;
  return rooms.filter((room) => {
    const name = foldVi(roomDisplayName(room, myUid, people));
    const preview = foldVi(room.lastMessagePreview || '');
    return name.includes(q) || preview.includes(q);
  });
}

export interface RoomSection<T> {
  type: ChatRoomType;
  label: string;
  rooms: T[];
}

/** Nhóm theo loại, giữ thứ tự trong từng nhóm, bỏ nhóm rỗng. */
export function groupRooms<T extends Pick<ChatRoom, 'type'>>(rooms: T[]): RoomSection<T>[] {
  return ROOM_SECTIONS.map((section) => ({
    ...section,
    rooms: rooms.filter((room) => room.type === section.type),
  })).filter((section) => section.rooms.length > 0);
}
