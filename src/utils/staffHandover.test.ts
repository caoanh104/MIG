import assert from 'node:assert/strict';
import { cryptoRandomInt, csvCell, handoverCandidates, handoverCsv, handoverTempPassword, isMissingLogin } from './staffHandover';
import { passwordIssue } from '../../functions/src/policy';
import type { ERPUserAccount } from '../types/erp';

const base = (over: Partial<ERPUserAccount>): ERPUserAccount => ({
  id: 'x', email: 'x@mig.com.vn', fullName: 'X', title: 'NV', departmentCode: 'PHONG_KINH_DOANH',
  departmentName: 'Kinh doanh', role: 'STAFF', entity: 'MIG', status: 'ACTIVE', updatedAt: '', ...over
});

// Bỏ quản trị viên, tài khoản khóa, khách hàng, chính mình và email trùng.
const list = handoverCandidates([
  base({ id: 'a', email: 'a@mig.com.vn', fullName: 'An' }),
  base({ id: 'a2', email: 'A@mig.com.vn', fullName: 'An trùng' }),
  base({ id: 'adm', email: 'adm@mig.com.vn', role: 'SUPREME_ADMIN' }),
  base({ id: 'k', email: 'k@mig.com.vn', status: 'LOCKED' }),
  base({ id: 'c', email: 'c@x.vn', accountKind: 'CUSTOMER' }),
  base({ id: 'me', email: 'me@mig.com.vn' })
], 'me');
assert.deepEqual(list.map((x) => x.id), ['a']);

// Chỉ lỗi "Chưa có tài khoản MIG" mới chuyển sang tạo đăng nhập.
assert.equal(isMissingLogin({ code: 'functions/not-found', message: 'Chưa có tài khoản MIG.' }), true);
assert.equal(isMissingLogin({ code: 'functions/permission-denied', message: 'Không có liên kết UID nhân sự MIG hợp lệ.' }), false);

// File CSV có BOM cho Excel, thoát dấu phẩy và ngoặc kép.
const csv = handoverCsv(
  [{ account: base({ fullName: 'Lê, Hà' }), status: 'RESET', temporaryPassword: 'Ab1!x"y' }],
  'https://mig.mom', '26/11/2026'
);
assert.ok(csv.startsWith('﻿'));
assert.ok(csv.includes('"Lê, Hà"'));
// Tên do nhân sự tự sửa không thành công thức khi mở file.
assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
assert.equal(csvCell('@SUM(A1)'), '"\'@SUM(A1)"');
// Mật khẩu tạm luôn hợp lệ và không bắt đầu bằng ký tự công thức.
for (let i = 0; i < 2000; i += 1) {
  const pw = handoverTempPassword(cryptoRandomInt);
  assert.equal(passwordIssue(pw), null, pw);
  assert.ok(!/^[=+\-@]/.test(pw), pw);
}
// Kể cả khi bộ sinh gốc ra ký tự công thức ở đầu.
const forced = handoverTempPassword((max) => (max > 20 ? 0 : max - 1));
assert.ok(!/^[=+\-@]/.test(forced), forced);
assert.ok(csv.includes('"Ab1!x""y"'));
assert.ok(csv.includes('Đã cấp mật khẩu tạm'));
console.log('staffHandover: OK');
