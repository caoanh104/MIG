import assert from 'node:assert/strict';
import { buildXlsxWorkbook, readXlsxMatrix, xlsxBytes, xlsxFilename } from './xlsxExport';

assert.equal(xlsxFilename('danh-ba.csv'), 'danh-ba.xlsx');
assert.equal(xlsxFilename('Bao cao'), 'Bao cao.xlsx');
assert.equal(xlsxFilename('a/b:c?.csv'), 'a-b-c-.xlsx');

const rows = [
  ['Mã', 'Tên đơn vị', 'Số tiền', 'Ngày', 'Lúc', 'Ghi chú'],
  ['KH-01', 'Công ty TNHH Điện Máy — Đà Nẵng', 1250000, '2026-12-15', '2026-12-15T03:30:00.000Z', '=HYPERLINK("x")'],
  ['KH-02', 'Lê, Hà', 0, '2026-02-31', '', '@SUM(A1)']
];

const workbook = await buildXlsxWorkbook(rows, { sheetName: 'Khách hàng' });
const sheet = workbook.getWorksheet('Khách hàng');
assert.ok(sheet);
assert.equal(sheet.getRow(1).font?.bold, true);
assert.notEqual(sheet.getRow(2).font?.bold, true);
assert.equal(sheet.getCell(2, 2).value, 'Công ty TNHH Điện Máy — Đà Nẵng');
assert.equal(sheet.getCell(2, 3).value, 1250000);
assert.equal(typeof sheet.getCell(2, 3).value, 'number');
assert.equal(sheet.getCell(3, 3).value, 0);

const opened = sheet.getCell(2, 4).value;
assert.ok(opened instanceof Date);
assert.equal(opened.getUTCFullYear(), 2026);
assert.equal(opened.getUTCMonth(), 11);
assert.equal(opened.getUTCDate(), 15);
assert.equal(sheet.getCell(2, 4).numFmt, 'dd/mm/yyyy');

const stamped = new Date('2026-12-15T03:30:00.000Z');
const writtenStamp = sheet.getCell(2, 5).value;
assert.ok(writtenStamp instanceof Date);
assert.equal(writtenStamp.getUTCFullYear(), stamped.getFullYear());
assert.equal(writtenStamp.getUTCMonth(), stamped.getMonth());
assert.equal(writtenStamp.getUTCDate(), stamped.getDate());
assert.equal(writtenStamp.getUTCHours(), stamped.getHours());
assert.equal(writtenStamp.getUTCMinutes(), stamped.getMinutes());
assert.equal(sheet.getCell(2, 5).numFmt, 'dd/mm/yyyy hh:mm');

assert.equal(sheet.getCell(3, 4).value, '2026-02-31');
assert.equal(sheet.getCell(2, 6).value, '=HYPERLINK("x")');
assert.equal(sheet.getCell(2, 6).numFmt, '@');
assert.equal(sheet.getCell(2, 6).formula, undefined);
assert.equal(sheet.getCell(3, 6).value, '@SUM(A1)');
assert.ok((sheet.getColumn(2).width || 0) >= 10);
assert.ok((sheet.getColumn(2).width || 0) <= 45);

const sections = await buildXlsxWorkbook([
  ['Hợp đồng (1 bản ghi)'],
  ['Mã', 'Giá trị'],
  ['HD-01', 10],
  [],
  ['Báo giá (1 bản ghi)'],
  ['Số', 'Tiền'],
  ['BG-01', 20]
]);
const sectionSheet = sections.worksheets[0];
assert.equal(sectionSheet.getRow(2).font?.bold, true);
assert.notEqual(sectionSheet.getRow(3).font?.bold, true);
assert.equal(sectionSheet.getRow(6).font?.bold, true);
assert.notEqual(sectionSheet.getRow(7).font?.bold, true);

const bytes = await xlsxBytes(rows, { sheetName: 'Khách hàng' });
const matrix = await readXlsxMatrix(bytes);
assert.equal(matrix[0][1], 'Tên đơn vị');
assert.equal(matrix[1][1], 'Công ty TNHH Điện Máy — Đà Nẵng');
assert.equal(matrix[1][2], '1250000');
assert.equal(matrix[1][3], '2026-12-15');
assert.equal(matrix[1][5], '=HYPERLINK("x")');
assert.equal(matrix[2][1], 'Lê, Hà');

const withGap = await xlsxBytes([
  ['Mã', 'Bỏ trống', 'Tên'],
  ['A', '', 'Công ty']
]);
const gapped = await readXlsxMatrix(withGap);
assert.deepEqual(gapped[1], ['A', '', 'Công ty']);

const excel = await import('exceljs');
const loaded = excel as typeof excel & { default?: { Workbook: typeof excel.Workbook } };
const Workbook = loaded.default?.Workbook || excel.Workbook;
const again = new Workbook();
await again.xlsx.load(bytes as never);
const roundTrip = again.getWorksheet('Khách hàng');
assert.ok(roundTrip);
assert.equal(roundTrip.getRow(1).font?.bold, true);
assert.equal(roundTrip.getCell(2, 2).value, 'Công ty TNHH Điện Máy — Đà Nẵng');
assert.equal(roundTrip.getCell(2, 3).value, 1250000);
assert.equal(roundTrip.getCell(2, 6).value, '=HYPERLINK("x")');

console.log('xlsxExport: OK');
