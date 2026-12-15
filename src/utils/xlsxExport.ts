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
 * Hàng tiêu đề: hàng đầu nếu có từ 2 cột, và mỗi hàng nhiều cột đứng ngay sau
 * một dòng trống hoặc một dòng tiêu đề mục (một ô). Dùng cho file nhiều bảng.
 */
function headerRowIndexes(rows: readonly XlsxRow[]): number[] {
  const indexes: number[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (filledCount(rows[i]) < 2) continue;
    if (i === 0 || filledCount(rows[i - 1]) <= 1) indexes.push(i);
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

/** Tải một bảng .xlsx. Tên file .csv cũ được đổi thành .xlsx. */
export async function downloadXlsx(filename: string, rows: readonly XlsxRow[], options: XlsxExportOptions = {}): Promise<void> {
  const bytes = await xlsxBytes(rows, options);
  if (typeof document === 'undefined') throw new Error('Không tạo được file Excel.');
  const blob = new Blob([bytes], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = xlsxFilename(filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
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

function importedText(value: CellValue, fallback: string): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (value instanceof Date) return formatImportedDate(value);
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('').trim();
    }
    if ('result' in value && value.result != null && typeof value.result !== 'object') {
      return importedText(value.result as CellValue, fallback);
    }
    if ('text' in value && typeof value.text === 'string') return value.text.trim();
    if ('error' in value) return '';
  }
  return fallback.trim();
}

/** Đọc sheet đầu của một file .xlsx thành bảng chữ, giữ đúng cột kể cả ô trống ở giữa. */
export async function readXlsxMatrix(data: ArrayBuffer | Uint8Array): Promise<string[][]> {
  const { Workbook } = await loadExcel();
  const workbook = new Workbook();
  await workbook.xlsx.load(data as unknown as Parameters<Workbook['xlsx']['load']>[0]);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const width = sheet.actualColumnCount;
  if (!width) return [];
  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let column = 1; column <= width; column += 1) {
      const cell = row.getCell(column);
      cells.push(importedText(cell.value, cell.text || ''));
    }
    while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
    if (cells.some((item) => item !== '')) matrix.push(cells);
  });
  return matrix;
}
