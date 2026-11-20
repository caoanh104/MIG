import assert from 'node:assert/strict';
import { classifyStaffDocument, messageForDisabledAuth, passwordChangeIssue, staffAccountFromProfile, BLOCKED_STAFF_MESSAGE } from './staffProfile';
import { BLOB_CORS_ERROR, BLOB_DENIED_ERROR, blobFailureMessage } from './blobFetchError';

const imported = staffAccountFromProfile('uid-1', {
  email: 'Lan.Tran@mig.com.vn',
  name: 'Trần Thị Lan',
  role: 'DEPT_HEAD',
  departmentCode: 'PHONG_KINH_DOANH',
  entity: 'MVN',
  status: 'ACTIVE',
  financeDuty: 'KE_TOAN_VIEN',
  title: 'Trưởng phòng',
  phone: '0900000000',
  mustChangePassword: true
});

assert.ok(imported);
assert.equal(imported?.email, 'lan.tran@mig.com.vn');
assert.equal(imported?.fullName, 'Trần Thị Lan');
assert.equal(imported?.role, 'DEPT_HEAD');
assert.equal(imported?.entity, 'MVN');
assert.equal(imported?.mustChangePassword, true);
assert.equal(imported?.phone, '0900000000');
assert.equal(imported?.departmentName, 'P. KH-SX-KD');

assert.equal(staffAccountFromProfile('x', { name: 'Thiếu email' }), null);
assert.deepEqual(classifyStaffDocument('uid-locked', { email: 'a@mig.com.vn', status: 'LOCKED' }), {
  kind: 'blocked',
  status: 'LOCKED'
});
assert.equal(classifyStaffDocument('uid-del', { email: 'a@mig.com.vn', status: 'DELETED' }).kind, 'blocked');
assert.equal(classifyStaffDocument('cust', { email: 'a@khach.vn', accountKind: 'CUSTOMER', status: 'ACTIVE' }).kind, 'skip');

const missingStatus = classifyStaffDocument('old', { email: 'old@mig.com.vn', name: 'Cũ', role: 'STAFF' });
assert.equal(missingStatus.kind, 'active');
if (missingStatus.kind === 'active') assert.equal(missingStatus.profile.status, 'ACTIVE');

// Quyền phân hệ cấp riêng phải đi theo hồ sơ đăng nhập, nếu không quyền bật tắt liên tục.
const granted = staffAccountFromProfile('uid-grant', {
  email: 'mua@mig.com.vn',
  customSubsystems: ['12_CHAT_LUONG', '', 7, '08_MUA_HANG_NCC']
});
assert.deepEqual(granted?.customSubsystems, ['12_CHAT_LUONG', '08_MUA_HANG_NCC']);
assert.equal('customSubsystems' in (staffAccountFromProfile('uid-none', { email: 'b@mig.com.vn' }) || {}), false);

assert.equal(passwordChangeIssue('tam-1234', '1234567', '1234567'), 'Mật khẩu mới phải có ít nhất 8 ký tự.');
assert.equal(passwordChangeIssue('tam-1234', 'tam-1234', 'tam-1234'), 'Mật khẩu mới phải khác mật khẩu hiện tại.');
assert.equal(passwordChangeIssue('tam-1234', 'moi-12345', 'khac'), 'Mật khẩu nhập lại chưa khớp.');
assert.equal(passwordChangeIssue('tam-1234', 'moi-12345', 'moi-12345'), null);
assert.equal(messageForDisabledAuth('auth/user-disabled'), BLOCKED_STAFF_MESSAGE);
assert.equal(messageForDisabledAuth('auth/wrong-password'), null);
assert.equal(blobFailureMessage({ code: 'storage/unauthorized' }), BLOB_DENIED_ERROR);
assert.equal(blobFailureMessage({ code: 'storage/unauthenticated' }), BLOB_DENIED_ERROR);
assert.equal(blobFailureMessage(new TypeError('Failed to fetch')), BLOB_CORS_ERROR);
assert.equal(blobFailureMessage({ code: 'storage/unknown', message: 'CORS' }), BLOB_CORS_ERROR);
assert.equal(blobFailureMessage({ code: 'storage/object-not-found' }), 'Không mở được tệp.');

console.log('staffSession.test.ts: ok');
