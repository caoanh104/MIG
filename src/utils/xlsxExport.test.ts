import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { buildXlsxWorkbook, readXlsxMatrix, withPrototypeGuard, xlsxBytes, xlsxFilename } from './xlsxExport';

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

const sparse = await buildXlsxWorkbook([
  ['Mã', 'Tên', 'Giá'],
  ['A', 'Một', 1],
  ['B'],
  ['C', 'Ba', 3]
]);
const sparseSheet = sparse.worksheets[0];
assert.equal(sparseSheet.getRow(1).font?.bold, true);
assert.notEqual(sparseSheet.getRow(4).font?.bold, true);

const handoverLike = await buildXlsxWorkbook([
  ['Tiêu đề bàn giao'],
  ['Hướng dẫn đăng nhập'],
  [],
  ['STT', 'Tên'],
  [1, 'An']
]);
const handoverSheet = handoverLike.worksheets[0];
assert.equal(handoverSheet.getRow(4).font?.bold, true);
assert.notEqual(handoverSheet.getRow(5).font?.bold, true);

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

const paddedBook = new Workbook();
const paddedSheet = paddedBook.addWorksheet('So');
paddedSheet.getCell(1, 1).value = 'MST';
const padded = paddedSheet.getCell(2, 1);
padded.value = 101245918;
padded.numFmt = '0000000000';
const paddedBytes = await paddedBook.xlsx.writeBuffer();
const paddedMatrix = await readXlsxMatrix(paddedBytes as never);
assert.equal(paddedMatrix[1][0], '0101245918');

const huge = new Workbook();
const hugeSheet = huge.addWorksheet('Dai');
hugeSheet.getCell(1, 1).value = 'STK';
hugeSheet.getCell(2, 1).value = Number.MAX_SAFE_INTEGER + 3;
const hugeBytes = await huge.xlsx.writeBuffer();
await assert.rejects(() => readXlsxMatrix(hugeBytes as never), /15 chữ số/);

await assert.rejects(() => readXlsxMatrix(bytes as never, { maxRows: 2 }), /vượt quá 2 dòng/);

const bomb = new Uint8Array(128);
const eocd = 80;
bomb.set([0x50, 0x4b, 0x05, 0x06], eocd);
const view = new DataView(bomb.buffer);
view.setUint16(eocd + 10, 1, true);
view.setUint32(eocd + 16, 0, true);
bomb.set([0x50, 0x4b, 0x01, 0x02], 0);
view.setUint32(24, 0xffffffff, true);
await assert.rejects(() => readXlsxMatrix(bomb), /quá lớn/);

const originalToString = Object.prototype.toString;
await withPrototypeGuard(async () => {
  Object.defineProperty(Object.prototype, 'direction', { value: 'rtl', configurable: true, writable: true });
  Object.prototype.toString = () => 'hacked';
  assert.equal(({} as { direction?: string }).direction, 'rtl');
});
assert.equal(({} as { direction?: string }).direction, undefined);
assert.equal(Object.prototype.toString, originalToString);

function storedZip(count: number): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (let index = 0; index < count; index += 1) {
    const name = new TextEncoder().encode(`p${index}.xml`);
    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    locals.push(local);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const directorySize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, count, true);
  endView.setUint16(10, count, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);
  const out = new Uint8Array(offset + directorySize + end.length);
  let cursor = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

try {
  await readXlsxMatrix(storedZip(41));
} catch (error) {
  assert.ok(error instanceof Error);
  assert.doesNotMatch(error.message, /quá nhiều thành phần/);
}

const expanded = Buffer.alloc(13 * 1024 * 1024);
const packed = deflateRawSync(expanded);
const name = new TextEncoder().encode('xl/worksheets/sheet1.xml');
const local = new Uint8Array(30 + name.length + packed.length);
const localView = new DataView(local.buffer);
localView.setUint32(0, 0x04034b50, true);
localView.setUint16(8, 8, true);
localView.setUint32(18, packed.length, true);
localView.setUint32(22, 100, true);
localView.setUint16(26, name.length, true);
local.set(name, 30);
local.set(packed, 30 + name.length);
const central = new Uint8Array(46 + name.length);
const centralView = new DataView(central.buffer);
centralView.setUint32(0, 0x02014b50, true);
centralView.setUint16(10, 8, true);
centralView.setUint32(20, packed.length, true);
centralView.setUint32(24, 100, true);
centralView.setUint16(28, name.length, true);
central.set(name, 46);
const tail = new Uint8Array(22);
const tailView = new DataView(tail.buffer);
tailView.setUint32(0, 0x06054b50, true);
tailView.setUint16(8, 1, true);
tailView.setUint16(10, 1, true);
tailView.setUint32(12, central.length, true);
tailView.setUint32(16, local.length, true);
const bombZip = new Uint8Array(local.length + central.length + tail.length);
bombZip.set(local, 0);
bombZip.set(central, local.length);
bombZip.set(tail, local.length + central.length);
await assert.rejects(() => readXlsxMatrix(bombZip), /quá lớn/);

const wide = new Workbook();
const wideSheet = wide.addWorksheet('Rong');
wideSheet.getCell(1, 1).value = 'Mã';
wideSheet.getCell(1, 2).value = 'Tên';
wideSheet.getCell(2, 1).value = 'KH-01';
wideSheet.getCell(2, 2).value = 'Công ty';
wideSheet.getCell(2, 70).value = 'ghi chú lệch';
const wideBytes = await wide.xlsx.writeBuffer();
const wideMatrix = await readXlsxMatrix(wideBytes as never, { maxCols: 64 });
assert.deepEqual(wideMatrix[1], ['KH-01', 'Công ty']);

const middle = new Workbook();
const middleSheet = middle.addWorksheet('Giua');
middleSheet.getCell(1, 1).value = 'Mã';
middleSheet.getCell(1, 3).value = 'Tên';
middleSheet.getCell(2, 1).value = 'KH-01';
middleSheet.getCell(2, 3).value = 'Công ty';
const middleBytes = await middle.xlsx.writeBuffer();
const middleMatrix = await readXlsxMatrix(middleBytes as never);
assert.deepEqual(middleMatrix[0], ['Mã', '', 'Tên']);
assert.deepEqual(middleMatrix[1], ['KH-01', '', 'Công ty']);

const leading = new Workbook();
const leadingSheet = leading.addWorksheet('CotA');
leadingSheet.getCell(1, 2).value = 'Mã';
leadingSheet.getCell(1, 3).value = 'Tên';
leadingSheet.getCell(2, 2).value = 'KH-01';
leadingSheet.getCell(2, 3).value = 'Công ty';
const leadingBytes = await leading.xlsx.writeBuffer();
const leadingMatrix = await readXlsxMatrix(leadingBytes as never);
assert.deepEqual(leadingMatrix[0], ['', 'Mã', 'Tên']);
assert.deepEqual(leadingMatrix[1], ['', 'KH-01', 'Công ty']);

console.log('xlsxExport: OK');
