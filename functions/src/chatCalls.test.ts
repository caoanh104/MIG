import assert from 'node:assert/strict';
import {
  CALL_MAX_PARTICIPANTS,
  CALL_RING_TIMEOUT_MS,
  decideCallActor,
  decideRoomAccess,
  endedPreview,
  finishCall,
  isStaleCall,
  livekitRoomName,
  parseEndRequest,
  parseTokenRequest,
  planJoin,
  planLeave,
  type CallActor,
  type CallState,
} from './chatCalls';

function actor(overrides: Partial<CallActor> = {}): CallActor {
  return {
    signedIn: true,
    emailVerified: true,
    emailBound: true,
    profileFound: true,
    accountKind: 'STAFF',
    profileStatus: 'ACTIVE',
    lockedClaim: false,
    passwordResetRequired: false,
    authDisabled: false,
    ...overrides,
  };
}

const NOW = 1_800_000_000_000;

function call(overrides: Partial<CallState> = {}): CallState {
  return {
    callId: 'c1',
    status: 'ONGOING',
    startedBy: 'a',
    startedAtMs: NOW - 10_000,
    answeredAtMs: null,
    participantUids: ['a'],
    activeUids: ['a'],
    roomType: 'DM',
    ...overrides,
  };
}

// Yêu cầu
assert.deepEqual(parseTokenRequest({ roomId: 'dm_a_b', kind: 'VIDEO' }), { ok: true, roomId: 'dm_a_b', kind: 'VIDEO' });
assert.equal(parseTokenRequest({ roomId: 'dm_a_b', kind: 'PHONE' }).ok, false);
assert.equal(parseTokenRequest({ roomId: '../x', kind: 'AUDIO' }).ok, false);
assert.equal(parseTokenRequest(null).ok, false);
assert.deepEqual(parseEndRequest({ roomId: 'g1', callId: 'c1' }), { ok: true, roomId: 'g1', callId: 'c1', decline: false });
assert.equal(parseEndRequest({ roomId: 'g1', callId: 'a/b' }).ok, false);
assert.equal(livekitRoomName('dm_a_b'), 'mig_dm_a_b');

// Quyền người gọi
assert.equal(decideCallActor(actor()).ok, true);
assert.equal(decideCallActor(actor({ profileStatus: '' })).ok, true, 'thiếu status coi là ACTIVE');
assert.equal(decideCallActor(actor({ accountKind: '' })).ok, true, 'hồ sơ cũ thiếu accountKind là nhân sự');
for (const bad of [
  { signedIn: false },
  { emailVerified: false },
  { emailBound: false },
  { profileFound: false },
  { accountKind: 'CUSTOMER' },
  { accountKind: 'PARTNER' },
  { accountKind: 'SUPPLIER' },
  { profileStatus: 'LOCKED' },
  { profileStatus: 'DELETED' },
  { lockedClaim: true },
  { passwordResetRequired: true },
  { authDisabled: true },
] as Partial<CallActor>[]) {
  assert.equal(decideCallActor(actor(bad)).ok, false, JSON.stringify(bad));
}
assert.equal((decideCallActor(actor({ signedIn: false })) as { code: string }).code, 'unauthenticated');

// Quyền theo phòng
const members = ['a', 'b'];
assert.equal(decideRoomAccess('a', { exists: true, type: 'DM', memberUids: members }).ok, true);
assert.equal(decideRoomAccess('a', { exists: true, type: 'GROUP', memberUids: members }).ok, true);
assert.equal(decideRoomAccess('a', { exists: true, type: 'DEPT', memberUids: members }).ok, true);
const company = decideRoomAccess('a', { exists: true, type: 'COMPANY', memberUids: [] });
assert.equal(company.ok, false);
assert.match((company as { message: string }).message, /cả công ty/);
assert.equal(decideRoomAccess('a', { exists: true, type: 'AI', memberUids: ['a'] }).ok, false);
assert.equal((decideRoomAccess('x', { exists: true, type: 'GROUP', memberUids: members }) as { code: string }).code, 'permission-denied');
assert.equal((decideRoomAccess('a', { exists: false, type: '', memberUids: [] }) as { code: string }).code, 'not-found');
assert.equal(decideRoomAccess('a', { exists: true, type: 'GROUP', memberUids: ['a'] }).ok, false, 'một mình không gọi');

// Tạo / nối cuộc gọi
assert.deepEqual(planJoin({ uid: 'a', existing: null, livePeers: null, nowMs: NOW }), { ok: true, action: 'create' });
assert.deepEqual(
  planJoin({ uid: 'b', existing: call(), livePeers: ['a'], nowMs: NOW }),
  { ok: true, action: 'join', callId: 'c1', answers: true },
);
assert.deepEqual(
  planJoin({ uid: 'a', existing: call(), livePeers: [], nowMs: NOW }),
  { ok: true, action: 'join', callId: 'c1', answers: false },
  'người gọi nối lại trong thời gian chờ kết nối',
);
// Đã có người bắt máy: người thứ ba vào không đổi answeredAt
const answered = call({ roomType: 'GROUP', answeredAtMs: NOW - 5_000, participantUids: ['a', 'b'], activeUids: ['a', 'b'] });
assert.deepEqual(planJoin({ uid: 'c', existing: answered, livePeers: ['a', 'b'], nowMs: NOW }), { ok: true, action: 'join', callId: 'c1', answers: false });

// Giới hạn 20 người
const twenty = Array.from({ length: CALL_MAX_PARTICIPANTS }, (_, i) => 'u' + i);
const full = planJoin({ uid: 'new', existing: call({ roomType: 'GROUP', answeredAtMs: NOW }), livePeers: twenty, nowMs: NOW });
assert.equal(full.ok, false);
assert.equal((full as { code: string }).code, 'resource-exhausted');
const nineteen = twenty.slice(1);
assert.equal(planJoin({ uid: 'new', existing: call({ roomType: 'GROUP', answeredAtMs: NOW }), livePeers: nineteen, nowMs: NOW }).ok, true);
// Người đã ở trong phòng nối lại không bị tính hai lần
assert.equal(planJoin({ uid: 'u0', existing: call({ roomType: 'GROUP', answeredAtMs: NOW }), livePeers: twenty, nowMs: NOW }).ok, true);
// Không đọc được LiveKit thì đếm theo activeUids
const fullFallback = planJoin({ uid: 'new', existing: call({ roomType: 'GROUP', answeredAtMs: NOW, activeUids: twenty }), livePeers: null, nowMs: NOW });
assert.equal(fullFallback.ok, false);

// Cuộc gọi bỏ dở
assert.equal(isStaleCall(call({ startedAtMs: NOW - 120_000, roomType: 'GROUP' }), [], NOW), true, 'phòng LiveKit trống quá 60s');
assert.equal(isStaleCall(call({ startedAtMs: NOW - 30_000 }), [], NOW), false, 'đang chờ người gọi kết nối');
assert.equal(isStaleCall(call({ startedAtMs: NOW - CALL_RING_TIMEOUT_MS - 1 }), ['a'], NOW), true, '1–1 không ai bắt máy sau 45s');
assert.equal(isStaleCall(call({ startedAtMs: NOW - CALL_RING_TIMEOUT_MS - 1, roomType: 'GROUP' }), ['a'], NOW), false, 'nhóm vẫn chờ');
assert.equal(isStaleCall(call({ startedAtMs: NOW - 3_600_000, answeredAtMs: NOW - 3_500_000 }), null, NOW), false);
assert.equal(isStaleCall(call({ startedAtMs: NOW - 13 * 3_600_000, answeredAtMs: NOW - 13 * 3_600_000 }), null, NOW), true);
const replace = planJoin({ uid: 'a', existing: call({ startedAtMs: NOW - 120_000 }), livePeers: [], nowMs: NOW });
assert.equal(replace.ok && replace.action, 'replace');
assert.deepEqual(replace.ok && replace.action === 'replace' ? replace.end : null, { status: 'MISSED', durationSec: 0 });

// Kết thúc
assert.deepEqual(finishCall({ answeredAtMs: null }, NOW), { status: 'MISSED', durationSec: 0 });
assert.deepEqual(finishCall({ answeredAtMs: NOW - 125_400 }, NOW), { status: 'ENDED', durationSec: 125 });
assert.equal(endedPreview('AUDIO', { status: 'ENDED', durationSec: 125 }), 'Cuộc gọi thoại · 2:05');
assert.equal(endedPreview('VIDEO', { status: 'MISSED', durationSec: 0 }), 'Cuộc gọi video nhỡ');

// Rời cuộc gọi
const dmLive = call({ answeredAtMs: NOW - 60_000, participantUids: ['a', 'b'], activeUids: ['a', 'b'] });
assert.deepEqual(planLeave({ uid: 'a', call: dmLive, livePeers: ['b'], decline: false, nowMs: NOW }), { action: 'leave', activeUids: ['b'] });
assert.deepEqual(planLeave({ uid: 'b', call: dmLive, livePeers: ['b'], decline: false, nowMs: NOW }), { action: 'end', end: { status: 'ENDED', durationSec: 60 } }, 'LiveKit có thể còn liệt kê chính người rời');
assert.deepEqual(planLeave({ uid: 'a', call: call(), livePeers: [], decline: false, nowMs: NOW }), { action: 'end', end: { status: 'MISSED', durationSec: 0 } }, 'người gọi gác máy khi chưa ai nghe');
assert.deepEqual(planLeave({ uid: 'a', call: dmLive, livePeers: null, decline: false, nowMs: NOW }), { action: 'leave', activeUids: ['b'] });
assert.deepEqual(planLeave({ uid: 'a', call: call({ status: 'ENDED' }), livePeers: [], decline: false, nowMs: NOW }), { action: 'noop' });
// Từ chối
assert.deepEqual(planLeave({ uid: 'b', call: call(), livePeers: ['a'], decline: true, nowMs: NOW }), { action: 'end', end: { status: 'MISSED', durationSec: 0 } });
assert.deepEqual(planLeave({ uid: 'a', call: call(), livePeers: ['a'], decline: true, nowMs: NOW }), { action: 'noop' }, 'người gọi không tự từ chối');
assert.deepEqual(planLeave({ uid: 'b', call: dmLive, livePeers: ['a', 'b'], decline: true, nowMs: NOW }), { action: 'noop' }, 'đã bắt máy thì không từ chối');
assert.deepEqual(planLeave({ uid: 'c', call: call({ roomType: 'GROUP' }), livePeers: ['a'], decline: true, nowMs: NOW }), { action: 'noop' }, 'nhóm: từ chối chỉ ẩn');

console.log('chatCalls.test.ts: OK');
