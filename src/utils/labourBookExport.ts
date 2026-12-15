import { getCompanyProfile } from '../config/company';
import type { ERPEmployee } from '../types/erp';
import {
  ContractAssessment,
  EXPIRY_EXPORT_COLUMNS,
  EmployeeHr,
  EmployeePrivate,
  ExpirySummary,
  LABOUR_COLUMNS,
  LabourCell,
  excelDate,
  formatVnDate,
  labourBookCells,
  labourBookOccurrenceCount,
  vietnamToday
} from './labourBook';

const HEADER_FILL = 'FF83E28E';
const TITLE_RED = 'FFFF0000';

type Workbook = import('exceljs').Workbook;
type Worksheet = import('exceljs').Worksheet;

async function workbook(): Promise<Workbook> {
  const ExcelJS = await import('exceljs');
  const Factory = ExcelJS.Workbook || ExcelJS.default?.Workbook;
  return new Factory();
}

function paintHeader(cell: import('exceljs').Cell, value: string) {
  cell.value = value;
  cell.font = { bold: true, color: { argb: 'FF000000' }, name: 'Calibri', size: 11 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cell.border = {
    top: { style: 'thin' },
    left: { style: 'thin' },
    bottom: { style: 'thin' },
    right: { style: 'thin' }
  };
}

function paintBody(cell: import('exceljs').Cell, value: LabourCell) {
  cell.value = value === '' ? null : value;
  if (value instanceof Date) cell.numFmt = 'dd/mm/yyyy';
  if (typeof value === 'number') cell.numFmt = '#,##0';
  cell.alignment = { vertical: 'middle', wrapText: true };
  cell.border = {
    top: { style: 'dashed' },
    left: { style: 'dashed' },
    bottom: { style: 'dashed' },
    right: { style: 'dashed' }
  };
}

const GROUP_ROW = 5;
const TITLE_ROW = 6;
export const LABOUR_DATA_START_ROW = 7;

function writeGroupRow(sheet: Worksheet) {
  let column = 1;
  while (column <= LABOUR_COLUMNS.length) {
    const group = LABOUR_COLUMNS[column - 1].group;
    let end = column;
    if (group) {
      while (end < LABOUR_COLUMNS.length && LABOUR_COLUMNS[end].group === group) end += 1;
    }
    if (end > column) sheet.mergeCells(GROUP_ROW, column, GROUP_ROW, end);
    paintHeader(sheet.getCell(GROUP_ROW, column), group || LABOUR_COLUMNS[column - 1].title);
    column = end + 1;
  }
}

function writeLegalHeader(sheet: Worksheet, entity: 'MIG' | 'MVN' | 'MSG') {
  const profile = getCompanyProfile(entity);
  const lines = [
    profile.upperName,
    `Mã số thuế: ${profile.taxId}`,
    `Địa chỉ: ${profile.address}`,
    'SỔ QUẢN LÝ LAO ĐỘNG'
  ];
  lines.forEach((text, index) => {
    const row = index + 1;
    sheet.mergeCells(row, 1, row, LABOUR_COLUMNS.length);
    const cell = sheet.getCell(row, 1);
    cell.value = text;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = index === 3
      ? { bold: true, color: { argb: TITLE_RED }, size: 16, name: 'Calibri' }
      : { bold: index === 0, size: index === 0 ? 14 : 11, name: 'Calibri' };
  });
  sheet.getRow(4).height = 28;
}

function writeLabourSheet(
  book: Workbook,
  name: string,
  entity: 'MIG' | 'MVN' | 'MSG',
  rows: Array<{ employee: ERPEmployee; priv: EmployeePrivate | null; hr: EmployeeHr | null }>
) {
  const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: TITLE_ROW }] });
  writeLegalHeader(sheet, entity);
  writeGroupRow(sheet);
  LABOUR_COLUMNS.forEach((column, index) => {
    paintHeader(sheet.getCell(TITLE_ROW, index + 1), column.title);
    sheet.getColumn(index + 1).width = column.width;
  });
  sheet.getRow(GROUP_ROW).height = 22;
  sheet.getRow(TITLE_ROW).height = 30;
  sheet.autoFilter = { from: { row: TITLE_ROW, column: 1 }, to: { row: TITLE_ROW, column: LABOUR_COLUMNS.length } };
  let line = 0;
  rows.forEach((row) => {
    const count = labourBookOccurrenceCount(row.hr);
    for (let occurrence = 0; occurrence < count; occurrence += 1) {
      line += 1;
      const values = labourBookCells(line, row.employee, row.priv, row.hr, occurrence);
      values.forEach((value, column) => paintBody(sheet.getCell(line + LABOUR_DATA_START_ROW - 1, column + 1), value));
    }
  });
}

export async function buildLabourBookWorkbook(
  rows: Array<{ employee: ERPEmployee; priv: EmployeePrivate | null; hr: EmployeeHr | null }>
): Promise<Workbook> {
  const book = await workbook();
  const entities = (['MIG', 'MVN', 'MSG'] as const).filter((entity) => rows.some((row) => row.employee.entity === entity));
  const sheets = entities.length > 0 ? entities : (['MIG'] as const);
  sheets.forEach((entity) => {
    const scoped = rows.filter((row) => row.employee.entity === entity);
    writeLabourSheet(book, sheets.length === 1 ? 'So quan ly lao dong' : entity, entity, scoped);
  });
  return book;
}

export async function buildExpiryWorkbook(
  rows: ContractAssessment[],
  summary: ExpirySummary,
  filterText: string,
  today = vietnamToday()
): Promise<Workbook> {
  const book = await workbook();
  const sheet = book.addWorksheet('Hop dong het han', {
    views: [{ state: 'frozen', ySplit: 8 }]
  });
  sheet.mergeCells('A1:H1');
  sheet.getCell('A1').value = 'Nhân viên hết hạn hợp đồng';
  sheet.getCell('A1').font = { bold: true, size: 16, color: { argb: TITLE_RED } };
  sheet.getCell('A2').value = `Ngày lập: ${formatVnDate(today)}`;
  sheet.mergeCells('A3:H3');
  sheet.getCell('A3').value = filterText;
  const labels = ['Đã hết hạn', 'Hết hạn trong 30 ngày', 'Hết hạn trong 60 ngày', 'Tổng số hợp đồng'];
  const numbers = [summary.expired, summary.within30, summary.within60, summary.active];
  labels.forEach((label, index) => paintHeader(sheet.getCell(5, index + 1), label));
  numbers.forEach((value, index) => {
    const cell = sheet.getCell(6, index + 1);
    cell.value = value;
    cell.font = { bold: true, size: 14 };
    cell.alignment = { horizontal: 'center' };
  });
  EXPIRY_EXPORT_COLUMNS.forEach((title, index) => paintHeader(sheet.getCell(8, index + 1), title));
  sheet.autoFilter = 'A8:H8';
  rows.forEach((row, index) => {
    const line = index + 9;
    const values: LabourCell[] = [
      row.fullName,
      row.entity,
      row.department,
      row.position,
      row.contractNo,
      row.contractKind,
      excelDate(row.expiryDate),
      row.statusLabel
    ];
    values.forEach((value, column) => paintBody(sheet.getCell(line, column + 1), value));
  });
  [28, 14, 22, 22, 18, 28, 16, 24].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  return book;
}

export async function workbookToBuffer(book: Workbook): Promise<ArrayBuffer> {
  const data = await book.xlsx.writeBuffer();
  return data as ArrayBuffer;
}

export async function downloadWorkbook(book: Workbook, filename: string): Promise<void> {
  const buffer = await workbookToBuffer(book);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
