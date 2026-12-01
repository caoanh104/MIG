import assert from 'node:assert/strict';
import { FILE_ONLY_REPLY_BODY, replyDraftBody, replySendError } from './replyDraft';

assert.equal(replyDraftBody('  ', 0, false), null);
assert.equal(replyDraftBody('  Đã xem.  ', 0, false), 'Đã xem.');
assert.equal(replyDraftBody('', 2, false), FILE_ONLY_REPLY_BODY);
assert.equal(replyDraftBody('Kèm ảnh', 1, false), 'Kèm ảnh');
assert.equal(replyDraftBody('', 3, true), null);
assert.equal(replyDraftBody('Nội bộ', 3, true), 'Nội bộ');

assert.equal(
  replySendError(new Error('Phiếu đã đóng. Chỉ đội hỗ trợ mới đính kèm thêm tệp.')),
  'Phiếu đã đóng. Chỉ đội hỗ trợ mới đính kèm thêm tệp.'
);
assert.equal(
  replySendError(new Error('FirebaseError: Phiếu đã đóng. Chỉ đội hỗ trợ mới đính kèm thêm tệp.')),
  'Phiếu đã đóng. Chỉ đội hỗ trợ mới đính kèm thêm tệp.'
);
assert.equal(
  replySendError(new Error('Chỉ nhận ảnh (png, jpg, webp, heic) và video (mp4, webm, mov).')),
  'Chỉ nhận ảnh (png, jpg, webp, heic) và video (mp4, webm, mov).'
);
assert.equal(replySendError(new Error('Firebase Storage: permission denied')), 'Không gửi được tin nhắn hoặc tệp đính kèm. Hãy thử lại.');
assert.equal(replySendError('x'), 'Không gửi được tin nhắn hoặc tệp đính kèm. Hãy thử lại.');

console.log('replyDraft.test.ts: passed');
