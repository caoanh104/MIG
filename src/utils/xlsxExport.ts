import type { Cell, CellValue, Workbook } from 'exceljs';

/** Ô trong bảng tính xuất ra. Số giữ nguyên số; ngày ISO được ghi thành ngày Excel. */
export type XlsxCell = string | number | boolean | Date | null | undefined;
export type XlsxRow = readonly XlsxCell[];

export interface XlsxExportOptions {
  /** Tên sheet, tối đa 31 ký tự. Mặc định: Dữ liệu. */
  sheetName?: string;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MIN_WIDTH = 10;
const MAX_WIDTH = 45;
/** Danh bạ khách hàng: chặn file nén nhỏ nhưng bung thành bảng khổng lồ. */
const MAX_IMPORT_ROWS = 5000;
const MAX_IMPORT_COLS = 64;
const MAX_ZIP_ENTRIES = 2000;
const MAX_UNCOMPRESSED_BYTES = 12 * 1024 * 1024;
const RETRY_DOWNLOAD = 'Trình duyệt chưa cho tải ngay. Bấm lại nút xuất để lưu file.';
/** Chuỗi do người dùng nhập, Excel/CSV sẽ chạy nếu ghi thành công thức. */
const FORMULA_LOOKING = /^[=+\-@\t\r]/;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)$/;

interface ExcelModule {
  Workbook: new () => Workbook;
}

async function loadExcel(): Promise<ExcelModule> {
  const mod = await import('exceljs');
  const bag = mod as typeof mod & { default?: ExcelModule };
  const Ctor = bag.default?.Workbook || mod.Workbook;
  if (!Ctor) throw new Error('Không tạo được file Excel.');
  return { Workbook: Ctor };
}

function filledCount(row: XlsxRow | undefined): number {
  if (!row) return 0;
  let count = 0;
  for (const cell of row) {
    if (cell !== null && cell !== undefined && cell !== '') count += 1;
  }
  return count;
}

/**
 * Hàng tiêu đề: hàng đầu của bảng, hoặc hàng nhiều cột đứng sau một dòng trống
 * (bảng mới) hoặc sau đúng một dòng tiêu đề mục mà dòng đó lại đứng sau chỗ ngắt.
 * Một dòng dữ liệu thưa không làm đậm dòng kế tiếp.
 */
function headerRowIndexes(rows: readonly XlsxRow[]): number[] {
  const indexes: number[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (filledCount(rows[i]) < 2) continue;
    if (i === 0) {
      indexes.push(i);
      continue;
    }
    const previous = filledCount(rows[i - 1]);
    if (previous === 0) {
      indexes.push(i);
      continue;
    }
    if (previous === 1 && filledCount(rows[i - 2]) === 0) indexes.push(i);
  }
  return indexes;
}

/** Excel lưu serial theo UTC. Đưa lịch local vào UTC để ô ngày không lùi một ngày. */
function asExcelDate(date: Date): Date {
  return new Date(Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds()
  ));
}

function dateOnly(text: string): Date | null {
  const match = DATE_ONLY.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

function dateTime(text: string): Date | null {
  if (!DATE_TIME.test(text)) return null;
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return asExcelDate(parsed);
}

function writeCell(cell: Cell, value: XlsxCell): void {
  if (value === null || value === undefined || value === '') {
    cell.value = null;
    return;
  }
  if (typeof value === 'number') {
    cell.value = Number.isFinite(value) ? value : null;
    return;
  }
  if (typeof value === 'boolean') {
    cell.value = value;
    return;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      cell.value = null;
      return;
    }
    cell.value = asExcelDate(value);
    cell.numFmt = 'dd/mm/yyyy hh:mm';
    return;
  }
  const text = String(value);
  const only = dateOnly(text);
  if (only) {
    cell.value = only;
    cell.numFmt = 'dd/mm/yyyy';
    return;
  }
  const stamp = dateTime(text);
  if (stamp) {
    cell.value = stamp;
    cell.numFmt = 'dd/mm/yyyy hh:mm';
    return;
  }
  cell.value = text;
  if (FORMULA_LOOKING.test(text)) cell.numFmt = '@';
}

function displayLength(value: XlsxCell): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return String(value).length;
  if (typeof value === 'boolean') return 5;
  if (value instanceof Date || (typeof value === 'string' && (dateOnly(value) || dateTime(value)))) {
    return typeof value === 'string' && dateOnly(value) ? 12 : 16;
  }
  return Math.min(String(value).length, 80);
}

export function xlsxFilename(filename: string): string {
  const base = filename.trim().replace(/\.csv$/i, '').replace(/\.xlsx$/i, '');
  const safe = base.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'du-lieu';
  return `${safe}.xlsx`;
}

function sheetNameOf(name: string | undefined): string {
  const raw = (name || 'Dữ liệu').replace(/[:\\/?*[\]]/g, ' ').trim() || 'Dữ liệu';
  return raw.slice(0, 31);
}

/** Dựng workbook trong bộ nhớ. Hàng tiêu đề in đậm, độ rộng cột theo nội dung. */
export async function buildXlsxWorkbook(rows: readonly XlsxRow[], options: XlsxExportOptions = {}): Promise<Workbook> {
  const { Workbook } = await loadExcel();
  const workbook = new Workbook();
  workbook.creator = 'MIG';
  const sheet = workbook.addWorksheet(sheetNameOf(options.sheetName));
  const headers = new Set(headerRowIndexes(rows));
  let columns = 0;
  rows.forEach((row, rowIndex) => {
    columns = Math.max(columns, row.length);
    row.forEach((value, columnIndex) => {
      writeCell(sheet.getCell(rowIndex + 1, columnIndex + 1), value);
    });
    if (headers.has(rowIndex)) sheet.getRow(rowIndex + 1).font = { bold: true };
  });
  for (let column = 0; column < columns; column += 1) {
    let longest = 0;
    for (const row of rows) longest = Math.max(longest, displayLength(row[column]));
    sheet.getColumn(column + 1).width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, longest + 2));
  }
  return workbook;
}

export async function xlsxBytes(rows: readonly XlsxRow[], options: XlsxExportOptions = {}): Promise<Uint8Array> {
  const workbook = await buildXlsxWorkbook(rows, options);
  const raw = await workbook.xlsx.writeBuffer();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  const view = raw as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

interface PendingDownload {
  key: string;
  filename: string;
  bytes: Uint8Array;
}

let pendingDownload: PendingDownload | null = null;

function sheetKey(filename: string, rows: readonly XlsxRow[], sheetName: string | undefined): string {
  let hash = 2166136261;
  const mix = (text: string) => {
    for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    hash = Math.imul(hash ^ 0xff, 16777619);
  };
  mix(filename);
  mix(sheetName || '');
  for (const row of rows) {
    for (const cell of row) {
      if (cell instanceof Date) mix(cell.toISOString());
      else mix(String(cell ?? ''));
    }
    hash = Math.imul(hash ^ 0xfe, 16777619);
  }
  return `${filename}:${rows.length}:${hash >>> 0}`;
}

export function xlsxFailureMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Không tạo được file Excel.';
}

function gestureStillActive(): boolean {
  if (typeof navigator === 'undefined') return true;
  const activation = navigator.userActivation;
  if (!activation) return true;
  return activation.isActive;
}

function clickBytes(filename: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Tải một bảng .xlsx. Tên file .csv cũ được đổi thành .xlsx.
 * Nếu trình duyệt đã hết lượt bấm (file dựng xong sau lúc bấm), lần bấm lại tải ngay, không dựng lại.
 */
export async function downloadXlsx(filename: string, rows: readonly XlsxRow[], options: XlsxExportOptions = {}): Promise<void> {
  if (typeof document === 'undefined') throw new Error('Không tạo được file Excel.');
  const filenameOut = xlsxFilename(filename);
  const key = sheetKey(filenameOut, rows, options.sheetName);
  if (pendingDownload && pendingDownload.key === key && gestureStillActive()) {
    clickBytes(pendingDownload.filename, pendingDownload.bytes);
    pendingDownload = null;
    return;
  }
  const bytes = await xlsxBytes(rows, options);
  clickBytes(filenameOut, bytes);
  if (!gestureStillActive()) {
    pendingDownload = { key, filename: filenameOut, bytes };
    throw new Error(RETRY_DOWNLOAD);
  }
  pendingDownload = null;
}

function formatImportedDate(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  const hours = value.getUTCHours();
  const minutes = value.getUTCMinutes();
  const seconds = value.getUTCSeconds();
  if (hours === 0 && minutes === 0 && seconds === 0) return `${year}-${month}-${day}`;
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  if (seconds === 0) return `${year}-${month}-${day} ${hh}:${mm}`;
  return `${year}-${month}-${day} ${hh}:${mm}:${String(seconds).padStart(2, '0')}`;
}

function importedNumber(value: number, numFmt: string, shown: string): string {
  if (!Number.isFinite(value)) return '';
  if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
    throw new Error('Có ô số dài hơn 15 chữ số. Excel đã làm tròn nên không nhập được. Hãy ghi mã số thuế, điện thoại và số tài khoản dạng chữ.');
  }
  const format = numFmt.trim();
  if (/^0+$/.test(format)) {
    const digits = String(Math.abs(Math.trunc(value)));
    if (format.length > digits.length) {
      const sign = value < 0 ? '-' : '';
      return sign + digits.padStart(format.length, '0');
    }
  }
  const compact = shown.trim().replace(/[\s,]/g, '');
  if (/^0\d+$/.test(compact)) return compact;
  return String(value);
}

function importedText(value: CellValue, numFmt: string, fallback: string): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return importedNumber(value, numFmt, fallback);
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (value instanceof Date) return formatImportedDate(value);
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('').trim();
    }
    if ('result' in value && value.result != null && typeof value.result !== 'object') {
      return importedText(value.result as CellValue, numFmt, fallback);
    }
    if ('text' in value && typeof value.text === 'string') return value.text.trim();
    if ('error' in value) return '';
  }
  return fallback.trim();
}

export interface XlsxReadOptions {
  maxRows?: number;
  maxCols?: number;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

const ZIP_TOO_BIG = 'File Excel quá lớn để nhập trên trình duyệt.';

interface ZipPayload {
  method: number;
  compressed: Uint8Array;
}

function listZipPayloads(data: Uint8Array): ZipPayload[] {
  let eocd = -1;
  const start = Math.max(0, data.length - 22 - 65535);
  for (let i = data.length - 22; i >= start; i -= 1) {
    if (data[i] === 0x50 && data[i + 1] === 0x4b && data[i + 2] === 0x05 && data[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Không đọc được file Excel.');
  const entries = data[eocd + 10] | (data[eocd + 11] << 8);
  const cdOffset = readU32(data, eocd + 16);
  if (entries > MAX_ZIP_ENTRIES) throw new Error('File Excel có quá nhiều thành phần để nhập.');
  const payloads: ZipPayload[] = [];
  let pos = cdOffset;
  for (let index = 0; index < entries; index += 1) {
    if (pos + 46 > data.length) throw new Error('Không đọc được file Excel.');
    if (data[pos] !== 0x50 || data[pos + 1] !== 0x4b || data[pos + 2] !== 0x01 || data[pos + 3] !== 0x02) {
      throw new Error('Không đọc được file Excel.');
    }
    const method = data[pos + 10] | (data[pos + 11] << 8);
    const compressedSize = readU32(data, pos + 20);
    const uncompressed = readU32(data, pos + 24);
    const nameLen = data[pos + 28] | (data[pos + 29] << 8);
    const extraLen = data[pos + 30] | (data[pos + 31] << 8);
    const commentLen = data[pos + 32] | (data[pos + 33] << 8);
    const localOffset = readU32(data, pos + 42);
    if (compressedSize === 0xffffffff || uncompressed === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error(ZIP_TOO_BIG);
    }
    if (localOffset + 30 > data.length) throw new Error('Không đọc được file Excel.');
    const localName = data[localOffset + 26] | (data[localOffset + 27] << 8);
    const localExtra = data[localOffset + 28] | (data[localOffset + 29] << 8);
    const payloadStart = localOffset + 30 + localName + localExtra;
    const payloadEnd = payloadStart + compressedSize;
    if (payloadEnd > data.length) throw new Error('Không đọc được file Excel.');
    payloads.push({ method, compressed: data.subarray(payloadStart, payloadEnd) });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return payloads;
}

async function inflatedByteLength(payload: Uint8Array, room: number): Promise<number> {
  if (typeof DecompressionStream !== 'function') throw new Error('Không đọc được file Excel.');
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const writing = writer.write(payload).then(() => writer.close()).catch(() => undefined);
  let total = 0;
  let tooBig = false;
  try {
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      total += step.value.byteLength;
      if (total > room) {
        tooBig = true;
        break;
      }
    }
  } catch {
    if (!tooBig) throw new Error('Không đọc được file Excel.');
  } finally {
    await reader.cancel().catch(() => undefined);
    await writing;
  }
  if (tooBig) throw new Error(ZIP_TOO_BIG);
  return total;
}

/** Giải nén từng thành phần và dừng khi tổng dung lượng thật vượt mức cho phép. */
async function assertZipWithinLimit(data: Uint8Array): Promise<void> {
  const payloads = listZipPayloads(data);
  let total = 0;
  for (const entry of payloads) {
    const room = MAX_UNCOMPRESSED_BYTES - total;
    if (entry.method === 0) {
      if (entry.compressed.byteLength > room) throw new Error(ZIP_TOO_BIG);
      total += entry.compressed.byteLength;
      continue;
    }
    if (entry.method !== 8) throw new Error('Không đọc được file Excel.');
    total += await inflatedByteLength(entry.compressed, room);
  }
}

function asBytes(data: ArrayBuffer | Uint8Array): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function snapshotPrototype(obj: object): Map<string, PropertyDescriptor | undefined> {
  const snap = new Map<string, PropertyDescriptor | undefined>();
  for (const key of Object.getOwnPropertyNames(obj)) {
    snap.set(key, Object.getOwnPropertyDescriptor(obj, key));
  }
  return snap;
}

function descriptorsEqual(before?: PropertyDescriptor, after?: PropertyDescriptor): boolean {
  if (!before || !after) return before === after;
  return before.value === after.value
    && before.get === after.get
    && before.set === after.set
    && before.writable === after.writable
    && before.enumerable === after.enumerable
    && before.configurable === after.configurable;
}

/** ExcelJS 4.4.0 có thể ghi lên Object.prototype khi đọc file lạ. Khôi phục ngay sau khi đọc. */
export async function withPrototypeGuard<T>(fn: () => Promise<T>): Promise<T> {
  const prototypes = [Object.prototype, Array.prototype].map((obj) => ({ obj, snap: snapshotPrototype(obj) }));
  try {
    return await fn();
  } finally {
    for (const item of prototypes) restorePrototype(item.obj, item.snap);
  }
}

function restorePrototype(obj: object, snap: Map<string, PropertyDescriptor | undefined>): void {
  for (const key of Object.getOwnPropertyNames(obj)) {
    const before = snap.get(key);
    if (!snap.has(key)) {
      Reflect.deleteProperty(obj, key);
      continue;
    }
    const after = Object.getOwnPropertyDescriptor(obj, key);
    if (!descriptorsEqual(before, after) && before) {
      Object.defineProperty(obj, key, before);
    }
  }
}

/** Đọc sheet đầu của một file .xlsx thành bảng chữ, giữ đúng cột kể cả ô trống ở giữa. */
export async function readXlsxMatrix(data: ArrayBuffer | Uint8Array, options: XlsxReadOptions = {}): Promise<string[][]> {
  const bytes = asBytes(data);
  await assertZipWithinLimit(bytes);
  const maxRows = options.maxRows ?? MAX_IMPORT_ROWS;
  const maxCols = options.maxCols ?? MAX_IMPORT_COLS;
  return withPrototypeGuard(async () => {
    const { Workbook } = await loadExcel();
    const workbook = new Workbook();
    await workbook.xlsx.load(bytes as unknown as Parameters<Workbook['xlsx']['load']>[0]);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];
    const width = Math.min(sheet.actualColumnCount, maxCols);
    if (!width) return [];
    const matrix: string[][] = [];
    const tooBig = `File Excel vượt quá ${maxRows} dòng hoặc ${maxCols} cột.`;
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (matrix.length >= maxRows) throw new Error(tooBig);
      const cells: string[] = [];
      for (let column = 1; column <= width; column += 1) {
        const cell = row.getCell(column);
        cells.push(importedText(cell.value, cell.numFmt || '', cell.text || ''));
      }
      while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
      if (cells.some((item) => item !== '')) matrix.push(cells);
    });
    return matrix;
  });
}
