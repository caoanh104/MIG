import assert from 'node:assert/strict';
import {
  callErrorMessage,
  canCallInRoom,
  disconnectMessage,
  formatDuration,
  gridColumns,
  incomingText,
  mediaErrorMessage,
  shouldShowIncoming,
  type ChatCallDoc,
} from './callState';

const NOW = 1_800_000_000_000;

function call(overrides: Partial<ChatCallDoc> = {}): ChatCallDoc {
  return {
    id: 'c1',
    roomId: 'dm_a_b',
    startedBy: 'a',
    startedByName: 'Nguyễn An',
    participantUids: ['a'],
    activeUids: ['a'],
    livekitRoom: 'mig_dm_a_b',
    kind: 'AUDIO',
    status: 'ONGOING',
    roomType: 'DM',
    startedAtMs: NOW - 5_000,
    answeredAtMs: null,
    endedAtMs: null,
    ...overrides,
  };
}

const ctx = { uid: 'b', nowMs: NOW, declined: new Set<string>(), currentCallId: null };

assert.equal(canCallInRoom('DM'), true);
assert.equal(canCallInRoom('GROUP'), true);
assert.equal(canCallInRoom('DEPT'), true);
assert.equal(canCallInRoom('COMPANY'), false);
assert.equal(canCallInRoom('AI'), false);

assert.equal(shouldShowIncoming(call(), ctx), true);
assert.equal(shouldShowIncoming(call(), { ...ctx, uid: 'a' }), false, 'người gọi không thấy chuông');
assert.equal(shouldShowIncoming(call({ activeUids: ['a', 'b'] }), ctx), false, 'đã ở trong cuộc gọi');
assert.equal(shouldShowIncoming(call({ status: 'ENDED' }), ctx), false);
assert.equal(shouldShowIncoming(call(), { ...ctx, declined: new Set(['c1']) }), false);
assert.equal(shouldShowIncoming(call(), { ...ctx, currentCallId: 'c1' }), false);
assert.equal(shouldShowIncoming(call({ startedAtMs: NOW - 46_000 }), ctx), false, '1–1 quá 45 giây');
assert.equal(shouldShowIncoming(call({ startedAtMs: NOW - 46_000, roomType: 'GROUP' }), ctx), true, 'nhóm vẫn mời tham gia');
assert.equal(shouldShowIncoming(call({ startedAtMs: NOW - 600_000, answeredAtMs: NOW - 590_000, activeUids: ['a', 'c'] }), ctx), true);

assert.equal(incomingText(call()), 'Nguyễn An đang gọi thoại');
assert.equal(incomingText(call({ kind: 'VIDEO', roomType: 'GROUP' }), 'Dự án X'), 'Nguyễn An đang gọi video trong "Dự án X"');
assert.equal(incomingText(call({ startedByName: '' })), 'Đồng nghiệp đang gọi thoại');

assert.equal(formatDuration(0), '0:00');
assert.equal(formatDuration(65), '1:05');
assert.equal(formatDuration(3725), '1:02:05');

assert.match(mediaErrorMessage({ name: 'NotAllowedError' }, 'mic') || '', /chặn micro/);
assert.match(mediaErrorMessage({ name: 'NotFoundError' }, 'camera') || '', /Không tìm thấy camera/);
assert.match(mediaErrorMessage({ name: 'NotReadableError' }, 'camera') || '', /Camera đang bị ứng dụng khác dùng/);
assert.equal(mediaErrorMessage({ name: 'NotAllowedError' }, 'screen'), null, 'huỷ chia sẻ màn hình không báo lỗi');
assert.match(mediaErrorMessage({ name: 'NotSupportedError' }, 'screen') || '', /máy tính/);
assert.match(mediaErrorMessage(new Error('x'), 'mic') || '', /Không bật được micro/);

assert.equal(callErrorMessage('functions/failed-precondition', 'Không thể gọi cả công ty. Hãy gọi trong nhóm hoặc phòng ban.'), 'Không thể gọi cả công ty. Hãy gọi trong nhóm hoặc phòng ban.');
assert.equal(callErrorMessage('functions/internal', 'INTERNAL'), 'Chưa gọi được. Thử lại sau ít phút.');
assert.match(callErrorMessage('functions/unavailable', ''), /Mất kết nối/);
assert.match(callErrorMessage('functions/resource-exhausted', 'full'), /20 người/);

const reasons = { CLIENT_INITIATED: 1, DUPLICATE_IDENTITY: 2, PARTICIPANT_REMOVED: 4, ROOM_DELETED: 5, JOIN_FAILURE: 7, SIGNAL_CLOSE: 9, STATE_MISMATCH: 6, ROOM_CLOSED: 10 };
assert.equal(disconnectMessage(1, reasons), null);
assert.equal(disconnectMessage(undefined, reasons), null);
assert.match(disconnectMessage(2, reasons) || '', /thiết bị hoặc tab khác/);
assert.match(disconnectMessage(5, reasons) || '', /đã kết thúc/);
assert.match(disconnectMessage(9, reasons) || '', /Mất kết nối/);
// Chưa vào được cuộc gọi (máy chủ LiveKit sai/không tới được): báo "không kết nối được".
assert.match(disconnectMessage(9, reasons, true) || '', /Không kết nối được máy chủ gọi điện/);
assert.match(disconnectMessage(7, reasons, true) || '', /Không kết nối được máy chủ gọi điện/);
assert.match(disconnectMessage(2, reasons, true) || '', /thiết bị hoặc tab khác/);

assert.equal(gridColumns(1), 1);
assert.equal(gridColumns(2), 2);
assert.equal(gridColumns(5), 3);
assert.equal(gridColumns(20), 4);

console.log('callState.test.ts: OK');
