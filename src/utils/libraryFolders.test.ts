import assert from 'node:assert/strict';
import {
  chunkChanges,
  findLookalikeFolder,
  folderInputIssue,
  folderKey,
  inFolderBranch,
  moveFileIssue,
  planFolderRename,
  renameResultMessage,
} from './libraryFolders';
import { canWriteLibrary } from './library';

// Chuẩn hóa / khóa lỏng
assert.equal(folderKey('  Hành  chính tổng hợp /Biểu mẫu '), 'hanh chinh tong hop/bieu mau');
assert.equal(folderKey('HÀNH CHÍNH TỔNG HỢP / BIỂU MẪU'), folderKey('hanh chinh tong hop / bieu mau'));
assert.equal(folderKey('Đề nghị'), 'de nghi');
assert.equal(folderInputIssue(''), 'Chọn hoặc gõ thư mục.');
assert.equal(folderInputIssue(' / / '), 'Chọn hoặc gõ thư mục.');
assert.equal(folderInputIssue('A / B / C / D / E'), '');
assert.match(folderInputIssue('A / B / C / D / E / F'), /tối đa 5 cấp/);
assert.match(folderInputIssue('x'.repeat(201)), /200 ký tự/);

// Gần giống
const existing = ['Hành chính tổng hợp / Biểu mẫu', 'Hồ sơ pháp lý công ty'];
assert.deepEqual(findLookalikeFolder('Hành chính tổng hợp / Biểu mẫu', existing).lookalikes, []);
assert.deepEqual(findLookalikeFolder('Thư mục mới / Con', existing).lookalikes, []);
{
  const r = findLookalikeFolder('hành chính  tổng hợp / bieu mau', existing);
  assert.equal(r.suggestion, 'Hành chính tổng hợp / Biểu mẫu');
  assert.equal(r.lookalikes.length, 2);
}
{
  // Cha gõ sai hoa/thường, con là thư mục mới thật: chỉ sửa phần cha.
  const r = findLookalikeFolder('HÀNH CHÍNH TỔNG HỢP / Công văn đi', existing);
  assert.equal(r.suggestion, 'Hành chính tổng hợp / Công văn đi');
  assert.deepEqual(r.lookalikes, [{ typed: 'HÀNH CHÍNH TỔNG HỢP', existing: 'Hành chính tổng hợp' }]);
}
assert.equal(findLookalikeFolder('ho so phap ly cong ty', existing).suggestion, 'Hồ sơ pháp lý công ty');

// Nhánh thư mục
assert.equal(inFolderBranch('A / B', 'A'), true);
assert.equal(inFolderBranch('A', 'A'), true);
assert.equal(inFolderBranch('AB', 'A'), false);
assert.equal(inFolderBranch('A  /B', 'A / B'), true);
assert.equal(inFolderBranch('A', ''), false);

// Chuyển một tài liệu
const one = { id: 'lib-1', title: 'Mẫu', folder: 'A / B' };
assert.equal(moveFileIssue(one, 'A / B'), 'Tài liệu đã nằm trong thư mục này.');
assert.equal(moveFileIssue(one, ' A/B '), 'Tài liệu đã nằm trong thư mục này.');
assert.equal(moveFileIssue(one, 'C'), '');
assert.equal(moveFileIssue(one, ''), 'Chọn hoặc gõ thư mục.');
assert.match(moveFileIssue(one, 'Khác', 'Hồ sơ năng lực'), /phải bắt đầu bằng "Hồ sơ năng lực"/);
assert.equal(moveFileIssue({ ...one, folder: 'Hồ sơ năng lực / ISO' }, 'Hồ sơ năng lực / Dự thầu', 'Hồ sơ năng lực'), '');

// Đổi tên thư mục
type F = { id: string; title: string; folder: string; entity: string; ownerDept: string; status: string };
const files: F[] = [
  { id: 'f1', title: 'Biểu mẫu 1', folder: 'Hành chính / Biểu mẫu', entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', status: 'ACTIVE' },
  { id: 'f2', title: 'Mẫu con', folder: 'Hành chính / Biểu mẫu / Nhân sự', entity: 'MIG', ownerDept: 'PHONG_KINH_DOANH', status: 'ARCHIVED' },
  { id: 'f3', title: 'Khác', folder: 'Hành chính / Biểu mẫu cũ', entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', status: 'ACTIVE' },
  { id: 'f4', title: 'Pháp lý', folder: 'Pháp lý', entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', status: 'ACTIVE' },
];
const all = () => true;
{
  const p = planFolderRename(files, 'Hành chính / Biểu mẫu', 'Hành chính / Mẫu biểu', all);
  assert.equal(p.issue, '');
  assert.deepEqual(p.changes.map((c) => [c.id, c.to]), [
    ['f1', 'Hành chính / Mẫu biểu'],
    ['f2', 'Hành chính / Mẫu biểu / Nhân sự'],
  ]);
  assert.equal(p.mergesInto, false);
}
{
  // Chuyển cả nhánh sang chỗ khác và gộp vào thư mục có sẵn.
  const p = planFolderRename(files, 'Hành chính / Biểu mẫu', '  pháp lý ', all);
  assert.equal(p.to, 'pháp lý');
  const q = planFolderRename(files, 'Hành chính / Biểu mẫu', 'Pháp lý', all);
  assert.equal(q.issue, '');
  assert.equal(q.mergesInto, true);
  assert.deepEqual(q.changes.map((c) => c.to), ['Pháp lý', 'Pháp lý / Nhân sự']);
}
// Chỉ đổi hoa/thường vẫn được (để sửa thư mục gõ sai).
assert.equal(planFolderRename(files, 'Pháp lý', 'PHÁP LÝ', all).issue, '');
assert.equal(planFolderRename(files, 'Pháp lý', 'Pháp lý', all).issue, 'Tên mới giống hệt tên cũ.');
assert.equal(planFolderRename(files, '', 'X', all).issue, 'Chọn thư mục cần đổi tên.');
assert.match(planFolderRename(files, 'Không có', 'X', all).issue, /chưa có tài liệu/);
{
  // Thiếu quyền một tài liệu: không ghi gì.
  const p = planFolderRename(files, 'Hành chính / Biểu mẫu', 'Mới', (f) => f.ownerDept !== 'PHONG_KINH_DOANH');
  assert.match(p.issue, /Có 1 tài liệu/);
  assert.deepEqual(p.blocked.map((b) => b.id), ['f2']);
}
{
  // Quá 5 cấp sau khi đổi: chặn cả lần đổi.
  const p = planFolderRename(files, 'Hành chính / Biểu mẫu', 'A / B / C / D / E', all);
  assert.deepEqual(p.blocked.map((b) => b.id), ['f2']);
  assert.notEqual(p.issue, '');
}
{
  // Màn hình Hồ sơ năng lực: không đổi gốc, không đưa ra ngoài gốc.
  const cap: F[] = [{ id: 'c1', title: 'ISO', folder: 'Hồ sơ năng lực / ISO', entity: 'MIG', ownerDept: 'PHONG_HANH_CHINH_NHAN_SU', status: 'ACTIVE' }];
  assert.match(planFolderRename(cap, 'Hồ sơ năng lực', 'Năng lực', all, 'Hồ sơ năng lực').issue, /Không đổi tên thư mục gốc/);
  assert.match(planFolderRename(cap, 'Hồ sơ năng lực / ISO', 'ISO', all, 'Hồ sơ năng lực').issue, /phải bắt đầu bằng/);
  assert.equal(planFolderRename(cap, 'Hồ sơ năng lực / ISO', 'Hồ sơ năng lực / Chứng nhận ISO', all, 'Hồ sơ năng lực').issue, '');
}
{
  // Quyền client khớp rules libWriter: văn thư sửa mọi tài liệu cùng pháp nhân, trưởng phòng chỉ phòng mình.
  const vt = { role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG', status: 'ACTIVE', accountKind: 'STAFF' };
  const kdHead = { role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE', accountKind: 'STAFF' };
  const kd = { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE', accountKind: 'STAFF' };
  const can = (u: typeof vt) => (f: F) => canWriteLibrary(u, f.entity, f.ownerDept);
  assert.equal(planFolderRename(files, 'Hành chính / Biểu mẫu', 'Mới', can(vt)).issue, '');
  assert.deepEqual(planFolderRename(files, 'Hành chính / Biểu mẫu', 'Mới', can(kdHead)).blocked.map((b) => b.id), ['f1']);
  assert.equal(planFolderRename(files, 'Hành chính / Biểu mẫu', 'Mới', can(kd)).blocked.length, 2);
  assert.equal(planFolderRename(files, 'Hành chính / Biểu mẫu', 'Mới', can({ ...vt, entity: 'MVN' })).blocked.length, 2);
}

// Lô ghi và câu báo
assert.deepEqual(chunkChanges([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
assert.deepEqual(chunkChanges([], 2), []);
assert.equal(chunkChanges(Array.from({ length: 450 }, (_, i) => i)).length, 3);
assert.equal(renameResultMessage(3, []), 'Đã chuyển 3 tài liệu sang thư mục mới.');
assert.match(renameResultMessage(200, ['A', 'B']), /Còn 2 tài liệu CHƯA chuyển.*"A", "B"/);
assert.match(renameResultMessage(0, Array.from({ length: 12 }, (_, i) => `T${i}`)), /và 2 tài liệu khác/);

console.log('libraryFolders tests passed');
