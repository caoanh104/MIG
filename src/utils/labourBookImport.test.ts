import assert from 'node:assert/strict';
import type { ERPEmployee } from '../types/erp';
import { blankHr } from './labourBook';
import { buildLabourBookWorkbook, workbookToBuffer } from './labourBookExport';
import { HR_FILE_DEPARTMENTS, mapFileContractType, matchingLabourDepartment, previewLabourBookFile } from './labourBookImport';

const employee: ERPEmployee = {
  id: 'emp-1',
  code: 'MIG-HR-1',
  fullName: 'Nguyễn Văn An',
  degree: 'Kỹ sư',
  position: 'Kỹ sư',
  department: 'Tài chính - Kế toán',
  entity: 'MIG',
  phone: '0901000001',
  email: 'an@example.test',
  joinDate: '01/01/2024',
  skills: [],
  status: 'ACTIVE',
  updatedAt: '2026-12-01T00:00:00.000Z'
};

const book = await buildLabourBookWorkbook([{
  employee,
  priv: null,
  hr: {
    ...blankHr(employee, 'hr'),
    contract1: { type: 'HĐLĐ 1 năm', no: 'HD-1', signDate: '2024-01-15', expiryDate: '2025-01-15' },
    contract2: { type: 'Tự động gia hạn HĐLĐ không XĐTH', no: 'HD-2', signDate: '2025-01-15', expiryDate: '' }
  }
}]);
const preview = await previewLabourBookFile(await workbookToBuffer(book));
assert.equal(preview.length, 1);
assert.equal(preview[0].headerFound, true);
assert.deepEqual(preview[0].missingColumns, []);
assert.equal(preview[0].rows.length, 1);
assert.equal(preview[0].rows[0].fullName, 'Nguyễn Văn An');
assert.equal(preview[0].rows[0].mappedContract1, 'Hợp đồng xác định thời hạn 12 tháng');
assert.equal(preview[0].rows[0].mappedContract2, 'Hợp đồng không xác định thời hạn');
assert.ok(preview[0].rows[0].warnings.some((item) => item.includes('Tự động gia hạn')));
assert.equal(preview[0].rows[0].departmentMatch, 'Tài chính – Kế toán');

assert.equal(mapFileContractType('HĐLĐ part time 3 năm').type, 'Hợp đồng bán thời gian (part-time) 36 tháng');
assert.equal(mapFileContractType('HĐLĐ không XĐTH').type, 'Hợp đồng không xác định thời hạn');
assert.equal(mapFileContractType('HĐLĐ 3 năm').type, 'Hợp đồng xác định thời hạn 36 tháng');

const matched = HR_FILE_DEPARTMENTS.filter((label) => matchingLabourDepartment(label));
const unmatched = HR_FILE_DEPARTMENTS.filter((label) => !matchingLabourDepartment(label));
assert.deepEqual(matched, ['Ban Giám đốc', 'Marketing & Sales', 'Tài chính - Kế toán']);
assert.equal(matchingLabourDepartment('Marketing & Sales'), 'Kinh doanh');
assert.deepEqual(unmatched, ['Công nghệ', 'Chi nhánh số 1', 'Kỹ thuật', 'Hành chính - Tổng hợp']);

const ExcelJS = await import('exceljs');
const Factory = ExcelJS.Workbook || ExcelJS.default.Workbook;
const foreign = new Factory();
foreign.addWorksheet('khac').getCell('A1').value = 'không phải sổ';
const foreignPreview = await previewLabourBookFile((await foreign.xlsx.writeBuffer()) as ArrayBuffer);
assert.equal(foreignPreview[0].headerFound, false);
assert.equal(foreignPreview[0].rows.length, 0);

console.log('labourBookImport.test: OK');
