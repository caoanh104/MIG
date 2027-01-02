import assert from 'node:assert/strict';
import { nextEmployeeCode, projectTaskIssue } from './projectTaskForm';

const names = ['Nguyễn Văn A', 'Trần Thị B'];
assert.equal(projectTaskIssue('Nguyễn Văn A', '15/01/2027', names), null);
assert.match(projectTaskIssue('KS. Trần Đức Minh', '15/01/2027', names) || '', /Chọn người/, 'tên không có trong danh sách thì không lưu');
assert.match(projectTaskIssue('', '15/01/2027', names) || '', /Chọn người/);
assert.match(projectTaskIssue('Trần Thị B', 'cuối tháng', names) || '', /ngày\/tháng\/năm/);
assert.match(projectTaskIssue('Trần Thị B', '31/02/2027', names) || '', /ngày\/tháng\/năm/);

// Ba hồ sơ, đã xóa một: cách cũ (đếm + 110) ra lại 112 đang có người dùng.
assert.equal(nextEmployeeCode([{ code: 'MIG-HR-110' }, { code: 'MIG-HR-112' }], 'MIG'), 'MIG-HR-113');
assert.equal(nextEmployeeCode([{ code: 'MIG-HR-110' }, { code: undefined }], 'MVN'), 'MVN-HR-110');
assert.equal(nextEmployeeCode([], 'MSG'), 'MSG-HR-110');
console.log('projectTaskForm.test OK');
