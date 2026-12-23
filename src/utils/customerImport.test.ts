import assert from 'node:assert/strict';
import { blankTextFields, fillBlankFields, importedContactFields, mergeImportedCustomer } from './customerImport';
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

// Bảng xem trước: ô để trống trong tệp hiện giá trị của khách đang khớp, khách mới thì hiện mặc định.
const DEFAULTS = { code: '', representative: 'Đại diện Pháp luật', position: 'Giám đốc', address: 'Việt Nam', phone: '', email: '', bankAccount: '', category: 'Doanh nghiệp B2B Nội địa', entity: 'MIG' };
const fileRow = { code: '', name: 'Công ty Sao Việt', taxId: '0101', representative: '', position: '', address: '', phone: '0249999999', email: '', bankAccount: '', category: 'Doanh nghiệp B2B Nội địa', entity: 'MIG' };
const blank = [...blankTextFields(fileRow), 'category', 'entity'];
assert.deepEqual(blank, ['code', 'representative', 'position', 'address', 'email', 'bankAccount', 'category', 'entity']);
const state = { ...stored, category: 'Cơ quan Nhà nước / An ninh', entity: 'MVN' };
const shown = fillBlankFields(fileRow, blank, state, DEFAULTS);
assert.equal(shown.position, 'Tổng Giám đốc', 'chức vụ đang lưu không bị thay bằng "Giám đốc"');
assert.equal(shown.category, 'Cơ quan Nhà nước / An ninh', 'nhóm khách hàng đang lưu không bị xếp về nhóm mặc định');
assert.equal(shown.entity, 'MVN', 'pháp nhân đang lưu không bị đổi sang pháp nhân đang xem');
assert.equal(shown.code, 'KH-101');
assert.equal(shown.phone, '0249999999', 'ô có trong tệp giữ giá trị của tệp');
assert.deepEqual(fillBlankFields(fileRow, blank, undefined, DEFAULTS), { ...fileRow, ...DEFAULTS, phone: '0249999999' }, 'khách mới');

// Sửa mã số thuế ở bảng xem trước làm dòng khớp sang khách khác: ô trống lấy lại theo khách mới, không mang giá trị của khách cũ sang.
const other = { id: 'cust-9', code: 'KH-909', representative: 'Ông Lê Văn', position: 'Giám đốc điều hành', address: 'Đà Nẵng', email: 'a@khac.vn', category: 'Cá nhân', entity: 'MSG' };
const moved = fillBlankFields({ ...shown, taxId: '0909' }, blank, other, DEFAULTS);
assert.equal(moved.representative, 'Ông Lê Văn');
assert.equal(moved.position, 'Giám đốc điều hành');
assert.equal(moved.code, 'KH-909');
assert.equal(moved.category, 'Cá nhân');
assert.equal(moved.entity, 'MSG');
assert.equal(moved.bankAccount, '', 'khách mới khớp không có tài khoản: không giữ tài khoản của khách cũ');
assert.equal(moved.phone, '0249999999');
// Ô người dùng đã tự gõ ở bảng xem trước không còn là ô trống, nên không bị điền lại.
const typed = fillBlankFields({ ...shown, position: 'Phó Giám đốc' }, blank.filter((field) => field !== 'position'), other, DEFAULTS);
assert.equal(typed.position, 'Phó Giám đốc');
// Mã số thuế mới không khớp ai: về mặc định, mã để trống để lúc lưu cấp mã mới.
assert.equal(fillBlankFields(shown, blank, undefined, DEFAULTS).code, '');

// Khách mới không có hồ sơ cũ.
assert.deepEqual(mergeImportedCustomer(undefined, { id: 'cust-2', name: 'Mới' }), { id: 'cust-2', name: 'Mới' });

console.log('customerImport.test.ts: all assertions passed');
