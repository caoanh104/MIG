import assert from 'node:assert/strict';
import { keepManagerReview } from './workPlanSave';

const blank = { note: '', by: '', byUid: '', at: '' };
const reviewed = { note: 'Đã xem, ưu tiên việc A', by: 'Trưởng phòng', byUid: 'head', at: '2026-12-23T03:00:00.000Z' };
const draft = { id: 'wp-u1-2026-W52', tasks: ['việc đang gõ dở'], review: blank };

// Quản lý nhận xét trong lúc chủ kế hoạch đang sửa: bản gửi lên phải mang nhận xét mới, giữ nguyên phần đang sửa.
const sent = keepManagerReview(draft, { id: 'wp-u1-2026-W52', tasks: [], review: reviewed });
assert.deepEqual(sent.review, reviewed);
assert.deepEqual(sent.tasks, ['việc đang gõ dở']);
assert.deepEqual(draft.review, blank, 'không sửa bản nháp gốc');

// Chưa có bản trên máy chủ, hoặc máy chủ đang giữ tuần khác: giữ nguyên bản nháp.
assert.equal(keepManagerReview(draft, null), draft);
assert.equal(keepManagerReview(draft, { id: 'wp-u1-2026-W51', tasks: [], review: reviewed }), draft);
// Sổ nút thắt không có trường review.
const book = { id: 'wb-u1', rows: [1] };
assert.equal(keepManagerReview(book, { id: 'wb-u1', rows: [] }), book);

console.log('workPlanSave.test.ts: all assertions passed');
