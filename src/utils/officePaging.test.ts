import assert from 'node:assert/strict';
import { droppedFromFirstPage, mergeOfficePages, olderStart } from './officePaging';

// Chưa tải trang cũ: bắt đầu từ cuối trang đầu.
assert.deepEqual(olderStart({ cursor: 'd40', more: true }, null), { cursor: 'd40', more: true });
// Đã tải tới d80. Trang đầu vừa cập nhật (con trỏ trang đầu thành d39): lần sau vẫn đi tiếp từ d80, không tải lại d40..d80.
assert.deepEqual(olderStart({ cursor: 'd39', more: true }, { cursor: 'd80', more: true }), { cursor: 'd80', more: true });
// Đã tải hết phần cũ: hết, dù trang đầu vẫn đầy.
assert.equal(olderStart({ cursor: 'd39', more: true }, { cursor: 'd95', more: false }).more, false);

// Trang 3 dòng. Hồ sơ mới chen vào đẩy d3 ra ngoài: đã bắt đầu tải trang cũ thì giữ d3, chưa thì thôi (lần Xem thêm sẽ lấy).
{
  const row = (id: string, updatedAt: string) => ({ id, updatedAt });
  const before = [row('d1', '2026-12-03'), row('d2', '2026-12-02'), row('d3', '2026-12-01')];
  const pushed = [row('new', '2026-12-04'), row('d1', '2026-12-03'), row('d2', '2026-12-02')];
  assert.deepEqual(droppedFromFirstPage(before, pushed, true, 3), [row('d3', '2026-12-01')]);
  assert.deepEqual(droppedFromFirstPage(before, pushed, false, 3), []);
  assert.deepEqual(droppedFromFirstPage(before, before, true, 3), []);
  // d2 vừa bị sửa nên không còn khớp truy vấn (ví dụ mình bị bỏ khỏi danh sách mời): trang lấp bằng hồ sơ cũ hơn, không giữ d2.
  const left = [row('d1', '2026-12-03'), row('d3', '2026-12-01'), row('d0', '2026-11-30')];
  assert.deepEqual(droppedFromFirstPage(before, left, true, 3), []);
  // Trang chưa đầy thì không có chuyện bị đẩy ra vì giới hạn.
  assert.deepEqual(droppedFromFirstPage(before, [row('d1', '2026-12-03')], true, 3), []);
}

// Gộp trang: cuộc họp cũ (tải bằng Xem thêm) vừa được lưu biên bản thì hiện bản mới, không hiện lại bản cũ.
{
  const doc = (id: string, updatedAt: string, note = '') => ({ id, updatedAt, note });
  const older = [[doc('m-old', '2026-10-01', 'chưa có biên bản'), doc('m-older', '2026-09-01')]];
  const pages = [[doc('m-new', '2026-12-23'), doc('m-old', '2026-12-23T02', 'đã có biên bản')]];
  const merged = mergeOfficePages(pages, older);
  assert.deepEqual(merged.map((d) => d.id), ['m-new', 'm-old', 'm-older'], 'trang đầu trước, trang cũ sau, không lặp');
  assert.equal(merged.find((d) => d.id === 'm-old')?.note, 'đã có biên bản');
  // Hồ sơ nằm ở trang đầu của truy vấn khác (được mời) cũng thắng bản cũ của truy vấn này.
  const two = mergeOfficePages([[doc('a', '3')], [doc('b', '5', 'mới')]], [[doc('b', '1', 'cũ')], []]);
  assert.equal(two.find((d) => d.id === 'b')?.note, 'mới');
  // Hai bản cũ của cùng hồ sơ: lấy bản cập nhật sau.
  const dup = mergeOfficePages([[], []], [[doc('c', '1', 'cũ')], [doc('c', '2', 'mới hơn')]]);
  assert.equal(dup.length, 1);
  assert.equal(dup[0].note, 'mới hơn');
  assert.deepEqual(mergeOfficePages([], []), []);
}

console.log('officePaging.test.ts: all assertions passed');
