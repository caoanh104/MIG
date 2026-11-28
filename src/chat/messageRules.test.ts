import assert from 'node:assert/strict';
import {
  buildMessageData,
  canPostInCompany,
  canRecall,
  clip,
  composerState,
  isChatStaff,
  messagePreview,
  recallMinutesLeft,
  togglePin,
} from './messageRules';
import { LIMITS, RECALL_WINDOW_MS } from './types';

const ts = (ms: number) => ({ toMillis: () => ms }) as never;
const now = 10_000_000;

// Thu hồi trong 15 phút.
assert.equal(canRecall({ senderUid: 'u1', kind: 'TEXT', createdAt: ts(now - 60_000) }, 'u1', now), true);
assert.equal(canRecall({ senderUid: 'u1', kind: 'TEXT', createdAt: ts(now - RECALL_WINDOW_MS) }, 'u1', now), false);
assert.equal(canRecall({ senderUid: 'u2', kind: 'TEXT', createdAt: ts(now) }, 'u1', now), false);
assert.equal(canRecall({ senderUid: 'u1', kind: 'TEXT', createdAt: ts(now), recalledAt: ts(now) }, 'u1', now), false);
assert.equal(canRecall({ senderUid: 'u1', kind: 'AI', createdAt: ts(now) }, 'u1', now), false);
assert.equal(canRecall({ senderUid: 'u1', kind: 'TEXT', createdAt: null as never }, 'u1', now), true);
assert.equal(recallMinutesLeft(ts(now - 60_000), now), 14);
assert.equal(recallMinutesLeft(ts(now - RECALL_WINDOW_MS - 1), now), 0);

// Xem trước ≤ 140 ký tự.
const long = 'á'.repeat(300);
assert.equal(Array.from(messagePreview({ kind: 'TEXT', text: long, senderName: 'A' })).length, LIMITS.preview);
assert.ok(messagePreview({ kind: 'TEXT', text: long, senderName: 'A' }).endsWith('…'));
assert.equal(messagePreview({ kind: 'TEXT', text: 'a\n\n  b', senderName: 'A' }), 'a b');
assert.equal(messagePreview({ kind: 'TEXT', text: 'x', senderName: 'An' }, true), 'An: x');
assert.equal(messagePreview({ kind: 'TEXT', text: 'x', senderName: 'An', recalledAt: ts(1) }), 'Tin nhắn đã thu hồi');
assert.equal(messagePreview({ kind: 'RECORD', senderName: 'An', record: { collection: 'c', id: '1', label: 'HĐ-01' } }), 'Hồ sơ: HĐ-01');
assert.equal(messagePreview({ kind: 'FILE', senderName: 'An', attachments: [{ path: 'p', name: 'a.pdf', size: 1, contentType: 'x' }] }), 'Tệp: a.pdf');
assert.equal(clip('abc', 3), 'abc');
assert.equal(clip('abcd', 3), 'ab…');

// Dựng tin hợp lệ.
const ok = buildMessageData({ kind: 'TEXT', senderUid: 'u1', senderName: 'An', text: '  chào  ', mentions: ['u2', 'u2', 'u1', ''] });
assert.ok(ok.ok);
if (ok.ok) {
  assert.deepEqual(ok.data, { senderUid: 'u1', senderName: 'An', kind: 'TEXT', text: 'chào', mentions: ['u2'] });
  assert.ok(!('replyTo' in ok.data) && !('attachments' in ok.data) && !('record' in ok.data));
}
assert.equal(buildMessageData({ kind: 'TEXT', senderUid: 'u1', senderName: 'An', text: '   ' }).ok, false);
const tooLong = buildMessageData({ kind: 'TEXT', senderUid: 'u1', senderName: 'An', text: 'a'.repeat(LIMITS.text + 1) });
assert.equal(tooLong.ok, false);
assert.equal(buildMessageData({ kind: 'TEXT', senderUid: 'u1', senderName: 'An', text: 'a'.repeat(LIMITS.text) }).ok, true);
assert.equal(buildMessageData({ kind: 'TEXT', senderUid: '', senderName: 'An', text: 'a' }).ok, false);
assert.equal(buildMessageData({ kind: 'AI' as never, senderUid: 'u1', senderName: 'An', text: 'a' }).ok, false);

const rec = buildMessageData({ kind: 'RECORD', senderUid: 'u1', senderName: 'An', record: { collection: 'erp_contracts', id: 'c1', label: '' }, replyTo: 'm1' });
assert.ok(rec.ok);
if (rec.ok) {
  assert.deepEqual(rec.data.record, { collection: 'erp_contracts', id: 'c1', label: 'c1' });
  assert.equal(rec.data.replyTo, 'm1');
  assert.ok(!('text' in rec.data));
}
assert.equal(buildMessageData({ kind: 'RECORD', senderUid: 'u1', senderName: 'An' }).ok, false);

const files = Array.from({ length: LIMITS.attachments + 1 }, (_, i) => ({ path: 'p' + i, name: 'n', size: 1, contentType: 't' }));
assert.equal(buildMessageData({ kind: 'FILE', senderUid: 'u1', senderName: 'An', attachments: files }).ok, false);
assert.equal(buildMessageData({ kind: 'FILE', senderUid: 'u1', senderName: 'An', attachments: files.slice(0, 2) }).ok, true);
assert.equal(buildMessageData({ kind: 'FILE', senderUid: 'u1', senderName: 'An', attachments: [] }).ok, false);

const longName = buildMessageData({ kind: 'TEXT', senderUid: 'u1', senderName: 'N'.repeat(300), text: 'a' });
assert.ok(longName.ok && Array.from(longName.data.senderName).length === LIMITS.name);

// Quyền đăng kênh công ty.
assert.equal(canPostInCompany({ role: 'SUPREME_ADMIN', departmentCode: 'PHONG_KINH_DOANH' }), true);
assert.equal(canPostInCompany({ role: 'STAFF', departmentCode: 'BAN_TONG_GIAM_DOC' }), true);
assert.equal(canPostInCompany({ role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), true);
assert.equal(canPostInCompany({ role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH' }), false);
assert.equal(canPostInCompany({ role: 'SUPREME_ADMIN', accountKind: 'CUSTOMER' }), false);
assert.equal(isChatStaff({ status: 'LOCKED' }), false);
assert.equal(isChatStaff(null), false);
// Chỉ hồ sơ nhân sự dùng chat, như firestore.rules: đối tác, nhà cung cấp không có trong danh sách chọn người.
assert.equal(isChatStaff({ accountKind: 'PARTNER' }), false);
assert.equal(isChatStaff({ accountKind: 'SUPPLIER' }), false);
assert.equal(isChatStaff({ accountKind: 'STAFF' }), true);
assert.equal(isChatStaff({}), true);
assert.equal(composerState({ type: 'COMPANY' }, { departmentCode: 'PHONG_QA_QC' }).canPost, false);
assert.ok(composerState({ type: 'COMPANY' }, { departmentCode: 'PHONG_QA_QC' }).reason);
assert.equal(composerState({ type: 'GROUP' }, { departmentCode: 'PHONG_QA_QC' }).canPost, true);
assert.equal(composerState({ type: 'GROUP' }, { accountKind: 'CUSTOMER' }).canPost, false);

// Ghim tối đa 20.
assert.deepEqual(togglePin(['a'], 'b'), ['a', 'b']);
assert.deepEqual(togglePin(['a', 'b'], 'a'), ['b']);
assert.equal(togglePin(Array.from({ length: LIMITS.pins }, (_, i) => 'm' + i), 'x'), null);

console.log('chat/messageRules.test: OK');
