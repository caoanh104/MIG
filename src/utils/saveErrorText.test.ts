/** Chạy: tsx src/utils/saveErrorText.test.ts */
import assert from 'node:assert/strict';
import { NO_PERMISSION_TEXT, OFFLINE_TEXT, saveErrorText } from './saveErrorText';

const FALLBACK = 'Không lưu được phiếu chi.';

// Lỗi của lớp ghi Firestore: chuỗi JSON có email, uid, đường dẫn. Không đưa ra màn hình.
const denied = new Error(
  JSON.stringify({
    error: 'Missing or insufficient permissions.',
    authInfo: { userId: 'uid-1', email: 'ke.toan@example.com', emailVerified: true },
    operationType: 'write',
    path: 'erp_finance_entries/exp-1'
  })
);
const shown = saveErrorText(denied, FALLBACK);
assert.equal(shown, NO_PERMISSION_TEXT);
assert.ok(!/erp_|uid-1|example\.com|\{/.test(shown), 'không lộ mã kỹ thuật');

const offline = new Error(JSON.stringify({ error: 'Failed to get document because the client is offline.', path: 'erp_ecn/x' }));
assert.equal(saveErrorText(offline, FALLBACK), OFFLINE_TEXT);

// JSON không rõ nguyên nhân hoặc hỏng: dùng câu mặc định của màn hình.
assert.equal(saveErrorText(new Error(JSON.stringify({ error: 'Quota exceeded.' })), FALLBACK), FALLBACK);
assert.equal(saveErrorText(new Error('{hỏng'), FALLBACK), FALLBACK);

// Lỗi Firebase chưa bọc JSON.
assert.equal(saveErrorText(new Error('Missing or insufficient permissions.'), FALLBACK), NO_PERMISSION_TEXT);
assert.equal(saveErrorText(Object.assign(new Error('x'), { code: 'permission-denied' }), FALLBACK), NO_PERMISSION_TEXT);
assert.equal(saveErrorText(Object.assign(new Error('x'), { code: 'unavailable' }), FALLBACK), OFFLINE_TEXT);

// Câu tiếng Việt của phần mềm giữ nguyên.
assert.equal(saveErrorText(new Error('Số tiền phải lớn hơn 0.'), FALLBACK), 'Số tiền phải lớn hơn 0.');
assert.equal(saveErrorText(new Error('Chỉ Kế toán trưởng được duyệt.'), FALLBACK), 'Chỉ Kế toán trưởng được duyệt.');

// Không có gì để đọc.
assert.equal(saveErrorText(undefined, FALLBACK), FALLBACK);
assert.equal(saveErrorText(new Error(''), FALLBACK), FALLBACK);
assert.equal(saveErrorText('Hết hạn phiên.', FALLBACK), 'Hết hạn phiên.');

console.log('saveErrorText: ok');
