import assert from 'node:assert/strict';
import type { ERPEmployee } from '../types/erp';
import { getCompanyProfile } from '../config/company';
import { EXPIRY_EXPORT_COLUMNS, LABOUR_COLUMNS, assessContract, blankHr, labourBookColumnTitles, summarizeAssessments } from './labourBook';
import { LABOUR_DATA_START_ROW, buildExpiryWorkbook, buildLabourBookWorkbook, workbookToBuffer } from './labourBookExport';

const employee: ERPEmployee = {
  id: 'emp-1',
  code: 'MIG-HR-1',
  fullName: 'Nguyễn Văn An',
  degree: 'Kỹ sư',
  position: 'Kỹ sư',
  department: 'Sản xuất',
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
  hr: { ...blankHr(employee, 'hr'), contract1: { type: '', no: '', signDate: '2024-01-15', expiryDate: '' } }
}]);
const buffer = await workbookToBuffer(book);
const ExcelJS = await import('exceljs');
const Factory = ExcelJS.Workbook || ExcelJS.default.Workbook;
const read = new Factory();
await read.xlsx.load(buffer);
const sheet = read.worksheets[0];
const mig = getCompanyProfile('MIG');
assert.equal(sheet.getCell('A1').value, mig.upperName);
assert.equal(sheet.getCell('A2').value, `Mã số thuế: ${mig.taxId}`);
assert.equal(sheet.getCell('A3').value, `Địa chỉ: ${mig.address}`);
assert.equal(sheet.getCell('A4').value, 'SỔ QUẢN LÝ LAO ĐỘNG');
const titles = labourBookColumnTitles();
titles.forEach((title, index) => {
  assert.equal(sheet.getRow(6).getCell(index + 1).value, title);
});
assert.equal(sheet.getRow(5).getCell(1).value, 'STT');
assert.equal(sheet.getRow(LABOUR_DATA_START_ROW).getCell(1).value, 1);
assert.equal(sheet.getRow(LABOUR_DATA_START_ROW).getCell(2).value, 'Nguyễn Văn An');
const signColumn = LABOUR_COLUMNS.findIndex((column) => column.key === 'contract1Sign') + 1;
const signCell = sheet.getRow(LABOUR_DATA_START_ROW).getCell(signColumn).value;
assert.ok(signCell instanceof Date);
assert.equal(signCell.getUTCFullYear(), 2024);
assert.equal(signCell.getUTCMonth(), 0);
assert.equal(signCell.getUTCDate(), 15);

const repeated = await buildLabourBookWorkbook([{
  employee,
  priv: null,
  hr: {
    ...blankHr(employee, 'hr'),
    annexes: [
      { no: 'PL-1', signDate: '2024-01-01', content: 'một' },
      { no: 'PL-2', signDate: '2025-01-01', content: 'hai' }
    ],
    raises: [{ amount: 1000, decision: 'QĐ-1' }]
  }
}]);
const repeatedBuffer = await workbookToBuffer(repeated);
const repeatedBook = new Factory();
await repeatedBook.xlsx.load(repeatedBuffer);
const repeatedSheet = repeatedBook.worksheets[0];
assert.equal(repeatedSheet.getRow(LABOUR_DATA_START_ROW).getCell(1).value, 1);
assert.equal(repeatedSheet.getRow(LABOUR_DATA_START_ROW + 1).getCell(1).value, 2);
assert.equal(repeatedSheet.getRow(LABOUR_DATA_START_ROW + 1).getCell(2).value, 'Nguyễn Văn An');

const row = assessContract(employee, blankHr(employee, 'hr'), '2026-12-11');
const expiry = await buildExpiryWorkbook([row], summarizeAssessments([row]), 'Pháp nhân: MIG', '2026-12-11');
const expiryBuffer = await workbookToBuffer(expiry);
const expiryBook = new Factory();
await expiryBook.xlsx.load(expiryBuffer);
const expirySheet = expiryBook.worksheets[0];
assert.equal(expirySheet.getCell('A1').value, 'Nhân viên hết hạn hợp đồng');
EXPIRY_EXPORT_COLUMNS.forEach((title, index) => {
  assert.equal(expirySheet.getRow(8).getCell(index + 1).value, title);
});

console.log('labourBookExport.test: OK');
