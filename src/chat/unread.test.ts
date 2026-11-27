import assert from 'node:assert/strict';
import { countUnreadMessages, roomHasUnread, roomUnreadCount, seenBy, totalUnread, unreadLabel } from './unread';

const ts = (ms: number) => ({ toMillis: () => ms }) as never;

assert.equal(roomHasUnread({ lastMessageAt: ts(200) }, { lastReadAt: ts(100) }), true);
assert.equal(roomHasUnread({ lastMessageAt: ts(100) }, { lastReadAt: ts(100) }), false);
assert.equal(roomHasUnread({ lastMessageAt: ts(100) }, null), true);
assert.equal(roomHasUnread({}, null), false);

const msgs = [
  { senderUid: 'u2', createdAt: ts(150) },
  { senderUid: 'u1', createdAt: ts(160) },
  { senderUid: 'u2', createdAt: ts(170), recalledAt: ts(171) },
  { senderUid: 'u3', createdAt: ts(90) },
  { senderUid: 'u3', createdAt: ts(180) },
] as never[];
assert.equal(countUnreadMessages(msgs, ts(100), 'u1'), 2);
assert.equal(countUnreadMessages(msgs, null, 'u1'), 3);

assert.equal(unreadLabel(0), '');
assert.equal(unreadLabel(5), '5');
assert.equal(unreadLabel(120), '99+');

const rooms = [
  { id: 'a', lastMessageAt: ts(200) },
  { id: 'b', lastMessageAt: ts(200) },
  { id: 'c', lastMessageAt: ts(200) },
  { id: 'd', lastMessageAt: ts(50) },
];
const reads = {
  a: { lastReadAt: ts(100) },
  b: { lastReadAt: ts(100), muted: true },
  c: null,
  d: { lastReadAt: ts(100) },
};
// a: đếm 4; b: tắt thông báo; c: chưa từng đọc, chưa đếm xong -> 1; d: đã đọc
assert.equal(totalUnread(rooms as never[], reads as never, { a: 4 }), 5);
// Phòng mới tạo (lastMessageAt = giờ tạo) mà đếm được 0 tin: không tính, không hiện huy hiệu.
assert.equal(totalUnread([{ id: 'e', lastMessageAt: ts(300) }] as never[], { e: null } as never, { e: 0 }), 0);
assert.equal(roomUnreadCount({ lastMessageAt: ts(300) }, null, 0), 0);
assert.equal(roomUnreadCount({ lastMessageAt: ts(300) }, null, undefined), 1);
assert.equal(roomUnreadCount({ lastMessageAt: ts(300) }, null, 3), 3);
assert.equal(roomUnreadCount({ lastMessageAt: ts(300) }, undefined, 3), 0);
assert.equal(roomUnreadCount({ lastMessageAt: ts(300) }, { lastReadAt: ts(300) }, 3), 0);
// Phòng chưa tải xong trạng thái đọc thì chưa tính.
assert.equal(totalUnread([{ id: 'x', lastMessageAt: ts(9) }] as never[], {}, {}), 0);

assert.deepEqual(
  seenBy({ senderUid: 'u1', createdAt: ts(100) } as never, {
    u1: { lastReadAt: ts(500) },
    u2: { lastReadAt: ts(100) },
    u3: { lastReadAt: ts(99) },
  } as never).sort(),
  ['u2']
);

console.log('chat/unread.test: OK');
