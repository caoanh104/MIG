import assert from 'node:assert/strict';
import { filterRooms, foldVi, groupRooms, mergeRooms, roomDisplayName, sortRooms, type ChatPerson } from './roomList';
import type { ChatRoom } from './types';

const ts = (ms: number) => ({ toMillis: () => ms }) as unknown as ChatRoom['createdAt'];
const room = (id: string, type: ChatRoom['type'], last: number | null, extra: Partial<ChatRoom> = {}): ChatRoom => ({
  id,
  type,
  name: '',
  createdBy: 'u1',
  createdAt: ts(1),
  ...(last === null ? {} : { lastMessageAt: ts(last) }),
  ...extra,
});

// Sắp xếp mới nhất lên đầu; phòng chưa có tin dùng createdAt; hoà thì theo id.
const sorted = sortRooms([room('a', 'GROUP', 100), room('b', 'GROUP', 300), room('c', 'GROUP', null), room('d', 'GROUP', 300)]);
assert.deepEqual(sorted.map((r) => r.id), ['b', 'd', 'a', 'c']);

// Gộp phòng company đọc riêng, bỏ trùng, bản đọc riêng thắng.
const merged = mergeRooms(
  [room('company', 'COMPANY', 10, { name: 'cũ' }), room('g1', 'GROUP', 50)],
  room('company', 'COMPANY', 500, { name: 'Toàn MIG' })
);
assert.deepEqual(merged.map((r) => r.id), ['company', 'g1']);
assert.equal(merged[0].name, 'Toàn MIG');
assert.deepEqual(mergeRooms([room('g1', 'GROUP', 1)], null).map((r) => r.id), ['g1']);

// Tên hiển thị.
const people = new Map<string, ChatPerson>([
  ['u1', { uid: 'u1', name: 'Tôi' }],
  ['u2', { uid: 'u2', name: 'Nguyễn Thị Đào' }],
]);
assert.equal(roomDisplayName(room('dm', 'DM', 1, { memberUids: ['u1', 'u2'] }), 'u1', people), 'Nguyễn Thị Đào');
assert.equal(roomDisplayName(room('dm', 'DM', 1, { memberUids: ['u1', 'u9'] }), 'u1', people), 'Nhân sự (chưa có tên)');
assert.equal(roomDisplayName(room('ai_u1', 'AI', 1, { name: 'x' }), 'u1', people), 'Trợ lý MIG');
assert.equal(roomDisplayName(room('company', 'COMPANY', 1), 'u1', people), 'Toàn công ty');
assert.equal(roomDisplayName(room('dept_X', 'DEPT', 1, { departmentCode: 'PHONG_QA_QC' }), 'u1', people), 'PHONG_QA_QC');
assert.equal(roomDisplayName(room('g', 'GROUP', 1, { name: '  Dự án A ' }), 'u1', people), 'Dự án A');

// Tìm không dấu.
assert.equal(foldVi('Nguyễn Thị Đào'), 'nguyen thi dao');
const found = filterRooms(
  [room('dm', 'DM', 1, { memberUids: ['u1', 'u2'] }), room('g', 'GROUP', 1, { name: 'Kho', lastMessagePreview: 'Đã nhập hàng' })],
  'dao',
  'u1',
  people
);
assert.deepEqual(found.map((r) => r.id), ['dm']);
assert.deepEqual(filterRooms([room('g', 'GROUP', 1, { name: 'Kho', lastMessagePreview: 'Đã nhập hàng' })], 'nhap', 'u1', people).length, 1);
assert.equal(filterRooms([room('g', 'GROUP', 1)], '  ', 'u1', people).length, 1);

// Nhóm theo loại, đúng thứ tự, bỏ nhóm rỗng.
const sections = groupRooms([room('d', 'DM', 9), room('c', 'COMPANY', 1), room('a', 'AI', 5), room('g', 'GROUP', 3)]);
assert.deepEqual(sections.map((s) => s.label), ['Toàn công ty', 'Nhóm', 'Cá nhân', 'Trợ lý MIG']);

console.log('chat/roomList.test: OK');
