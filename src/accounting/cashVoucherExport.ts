import { createXlsxWorkbook, xlsxFilename } from '../utils/xlsxExport';
import { VOUCHER_FORM_CITATION, cashVoucherFileName, type CashVoucher } from './cashVoucher';
import type { LedgerCurrency } from './types';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const THIN = { style: 'thin' as const, color: { argb: 'FF000000' } };
const FORMULA_LOOKING = /^[=+\-@\t\r]/;

type Sheet = import('exceljs').Worksheet;
type Align = 'left' | 'center' | 'right';

interface Paint {
  bold?: boolean;
  italic?: boolean;
  size?: number;
  align?: Align;
  border?: boolean;
  wrap?: boolean;
}

function numFmt(currency: LedgerCurrency): string {
  return currency === 'USD' ? '#,##0.00' : '#,##0';
}

function paint(sheet: Sheet, row: number, col: number, style: Paint) {
  const cell = sheet.getCell(row, col);
  cell.font = {
    name: 'Times New Roman',
    size: style.size || 12,
    bold: Boolean(style.bold),
    italic: Boolean(style.italic)
  };
  cell.alignment = {
    vertical: 'middle',
    horizontal: style.align || 'left',
    wrapText: style.wrap !== false
  };
  if (style.border) cell.border = { top: THIN, left: THIN, bottom: THIN, right: THIN };
}

function put(sheet: Sheet, row: number, col: number, value: string | null, style: Paint = {}) {
  const cell = sheet.getCell(row, col);
  if (value == null || value === '') {
    cell.value = null;
  } else {
    cell.value = value;
    if (FORMULA_LOOKING.test(value)) cell.numFmt = '@';
  }
  paint(sheet, row, col, style);
}

function putAmount(sheet: Sheet, row: number, col: number, amount: number, currency: LedgerCurrency, style: Paint) {
  const cell = sheet.getCell(row, col);
  cell.value = Number.isFinite(amount) ? amount : null;
  cell.numFmt = numFmt(currency);
  paint(sheet, row, col, style);
}

function mergeWrite(sheet: Sheet, row: number, from: number, to: number, value: string | null, style: Paint = {}) {
  if (to > from) sheet.mergeCells(row, from, row, to);
  put(sheet, row, from, value, style);
  for (let col = from + 1; col <= to; col += 1) paint(sheet, row, col, style);
}

function accountText(code: string, name: string): string {
  if (!code) return 'Chưa định khoản';
  return name ? `${code} — ${name}` : code;
}

/** File .xlsx một phiếu, cùng các mục với bản in A4. */
export async function buildCashVoucherXlsx(voucher: CashVoucher): Promise<Uint8Array> {
  const workbook = await createXlsxWorkbook();
  const sheet = workbook.addWorksheet(voucher.kind === 'PHIEU_THU' ? 'Phiếu thu' : 'Phiếu chi', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    }
  });
  sheet.columns = [
    { width: 24 },
    { width: 18 },
    { width: 22 },
    { width: 16 },
    { width: 22 },
    { width: 16 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 16 }
  ];

  mergeWrite(sheet, 1, 1, 6, voucher.companyName, { bold: true, size: 13 });
  mergeWrite(sheet, 1, 7, 10, `Mẫu số: ${voucher.formCode}`, { bold: true, align: 'right' });
  mergeWrite(sheet, 2, 1, 6, `Địa chỉ: ${voucher.companyAddress}`, { wrap: true });
  mergeWrite(sheet, 2, 7, 10, VOUCHER_FORM_CITATION, { italic: true, size: 10, align: 'right', wrap: true });
  sheet.getRow(2).height = 32;
  mergeWrite(sheet, 3, 1, 6, `Mã số thuế: ${voucher.taxId} · Pháp nhân: ${voucher.entity}`);
  mergeWrite(sheet, 5, 1, 10, voucher.title, { bold: true, size: 20, align: 'center' });
  sheet.getRow(5).height = 28;
  mergeWrite(sheet, 6, 1, 10, voucher.dateText, { italic: true, align: 'center' });
  mergeWrite(sheet, 7, 1, 10, `Số: ${voucher.voucherNo}`, { bold: true, align: 'center' });

  let row = 9;
  for (const line of voucher.lines) {
    put(sheet, row, 1, line.label, { bold: true });
    mergeWrite(sheet, row, 2, 10, line.value, { wrap: true });
    if (line.value.length > 90) sheet.getRow(row).height = 32;
    row += 1;
  }

  row += 1;
  const headers = ['TK Nợ', 'Tên TK Nợ', 'TK Có', 'Tên TK Có', 'Số tiền', 'Loại tiền', 'Tỷ giá'];
  headers.forEach((header, index) => put(sheet, row, index + 1, header, { bold: true, align: 'center', border: true }));
  row += 1;
  const posting = voucher.posting;
  put(sheet, row, 1, accountText(posting.debitAccount, ''), { align: 'center', border: true });
  put(sheet, row, 2, posting.debitAccount ? posting.debitName : '', { border: true, wrap: true });
  put(sheet, row, 3, accountText(posting.creditAccount, ''), { align: 'center', border: true });
  put(sheet, row, 4, posting.creditAccount ? posting.creditName : '', { border: true, wrap: true });
  putAmount(sheet, row, 5, posting.amount, posting.currency, { align: 'right', border: true });
  put(sheet, row, 6, posting.currency, { align: 'center', border: true });
  if (posting.exchangeRate > 0) {
    const rateCell = sheet.getCell(row, 7);
    rateCell.value = posting.exchangeRate;
    rateCell.numFmt = '#,##0.####';
    paint(sheet, row, 7, { align: 'right', border: true });
  } else {
    put(sheet, row, 7, 'Chưa có tỷ giá', { align: 'center', border: true });
  }
  row += 2;
  mergeWrite(sheet, row, 1, 10, voucher.receivedLine, { wrap: true });
  row += 1;
  mergeWrite(sheet, row, 1, 10, voucher.dateText, { italic: true, align: 'right' });
  row += 2;
  voucher.signatures.forEach((sign, index) => {
    const from = index * 2 + 1;
    mergeWrite(sheet, row, from, from + 1, sign.title, { bold: true, align: 'center' });
  });
  row += 1;
  voucher.signatures.forEach((_, index) => {
    const from = index * 2 + 1;
    mergeWrite(sheet, row, from, from + 1, '(Ký, họ tên)', { italic: true, align: 'center', size: 11 });
  });
  sheet.getRow(row + 1).height = 48;
  row += 2;
  voucher.signatures.forEach((sign, index) => {
    const from = index * 2 + 1;
    mergeWrite(sheet, row, from, from + 1, sign.name, { bold: true, align: 'center', wrap: true });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
  const view = buffer as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

export async function downloadCashVoucherXlsx(voucher: CashVoucher): Promise<void> {
  if (typeof document === 'undefined') throw new Error('Không tạo được file Excel.');
  const bytes = await buildCashVoucherXlsx(voucher);
  const blob = new Blob([bytes], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = xlsxFilename(cashVoucherFileName(voucher));
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
