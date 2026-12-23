import assert from 'node:assert/strict';
import { importedContactFields, keepWhenBlank, mergeImportedCustomer } from './customerImport';
import { viewerEmailsForCustomer } from './portalAccess';

const stored = {
  id: 'cust-1',
  code: 'KH-101',
  name: 'Công ty Sao Việt',
  taxId: '0101',
  representative: 'Bà Trần Thu',
  position: 'Tổng Giám đốc',
  address: '12 Láng Hạ, Hà Nội',
  phone: '0240000001',
  email: 'ketoan@saoviet.vn',
  bankAccount: '111 - VCB',
  assignedTo: 'Nguyễn An',
  contacts: [{ id: 'ct-1', name: 'Anh Bình', email: 'binh@saoviet.vn' }]
};

// Dòng Excel chỉ có tên, mã số thuế và số điện thoại mới.
const row = { representative: '', position: ' ', address: '', phone: ' 0249999999 ', email: '', bankAccount: undefined };

// Khách đã có: ô trống giữ giá trị đang lưu, không bị thay bằng chữ mặc định hay để trắng.
assert.deepEqual(importedContactFields(row, stored), {
  representative: 'Bà Trần Thu',
  position: 'Tổng Giám đốc',
  address: '12 Láng Hạ, Hà Nội',
  phone: '0249999999',
  email: 'ketoan@saoviet.vn',
  bankAccount: '111 - VCB'
});

// Khách mới: mặc định như trước.
assert.deepEqual(importedContactFields(row), {
  representative: 'Đại diện Pháp luật',
  position: 'Giám đốc',
  address: 'Việt Nam',
  phone: '0249999999',
  email: '',
  bankAccount: ''
});

// Ghi lên máy chủ: người liên hệ và người phụ trách còn nguyên, nên email người liên hệ vẫn vào được cổng khách hàng.
const imported = { id: 'cust-1', code: 'KH-101', name: 'Công ty CP Sao Việt', taxId: '0101', ...importedContactFields(row, stored) };
const merged = mergeImportedCustomer(stored, imported);
assert.equal(merged.name, 'Công ty CP Sao Việt');
assert.equal(merged.assignedTo, 'Nguyễn An');
assert.deepEqual(viewerEmailsForCustomer(merged), ['ketoan@saoviet.vn', 'binh@saoviet.vn']);
// Cách cũ: ghi riêng dòng Excel thì quyền xem cổng chỉ còn email trên dòng (ở đây là trống).
assert.deepEqual(viewerEmailsForCustomer({ email: '', contacts: undefined }), []);

// Ô nhóm khách hàng, pháp nhân để trống: khách đã có giữ nguyên, không bị xếp lại về nhóm mặc định hay pháp nhân đang xem.
assert.equal(keepWhenBlank('', 'Cơ quan Nhà nước / An ninh', () => 'Doanh nghiệp B2B Nội địa'), 'Cơ quan Nhà nước / An ninh');
assert.equal(keepWhenBlank('  ', 'MVN', () => 'MIG'), 'MVN');
assert.equal(keepWhenBlank('fdi', 'Cơ quan Nhà nước / An ninh', () => 'Đối tác Quốc tế (FDI / Xuất khẩu)'), 'Đối tác Quốc tế (FDI / Xuất khẩu)');
assert.equal(keepWhenBlank('', undefined, () => 'Doanh nghiệp B2B Nội địa'), 'Doanh nghiệp B2B Nội địa', 'khách mới');
assert.equal(keepWhenBlank('', '', () => 'MIG'), 'MIG', 'hồ sơ cũ thiếu trường');

// Khách mới không có hồ sơ cũ.
assert.deepEqual(mergeImportedCustomer(undefined, { id: 'cust-2', name: 'Mới' }), { id: 'cust-2', name: 'Mới' });

console.log('customerImport.test.ts: all assertions passed');
