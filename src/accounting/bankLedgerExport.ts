import { bankAccountLabel, viFromIso } from './bankCatalogue';
import { balanceSide, formatMoney } from './bankLedger';
import type { BankDetailLedger, BankSummary, LedgerCurrency } from './types';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function numFmt(currency: LedgerCurrency): string {
  return currency === 'USD' ? '#,##0.00' : '#,##0';
}

async function workbook(): Promise<import('exceljs').Workbook> {
  const excel = (await import('exceljs')) as {
    Workbook?: new () => import('exceljs').Workbook;
    default?: { Workbook: new () => import('exceljs').Workbook };
  };
  const Book = excel.Workbook || excel.default?.Workbook;
  if (!Book) throw new Error('Không tải được thư viện Excel.');
  const book = new Book();
  book.creator = 'MIG Enterprise Platform';
  book.created = new Date();
  return book;
}

function styleHeader(row: import('exceljs').Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  row.alignment = { vertical: 'middle' };
}

function paintAmount(cell: import('exceljs').Cell, value: number, currency: LedgerCurrency) {
  cell.value = value;
  cell.numFmt = numFmt(currency);
}

export async function buildDetailXlsx(ledger: BankDetailLedger, periodText: string): Promise<Uint8Array> {
  const book = await workbook();
  const sheet = book.addWorksheet('Sổ chi tiết', {
    views: [{ state: 'frozen', ySplit: 5 }]
  });
  const currency = ledger.account.currency;
  sheet.columns = [
    { width: 14 },
    { width: 22 },
    { width: 42 },
    { width: 36 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 12 }
  ];
  sheet.addRow(['Sổ chi tiết tiền gửi ngân hàng']);
  sheet.getRow(1).font = { bold: true, size: 16 };
  sheet.addRow([bankAccountLabel(ledger.account)]);
  sheet.addRow([`TK sổ cái ${ledger.account.ledgerAccount} · ${periodText}`]);
  sheet.addRow([`Ngày đầu kỳ danh mục: ${viFromIso(ledger.account.openingDate)}`]);
  const header = sheet.addRow(['Ngày', 'Số chứng từ', 'Diễn giải', 'TK đối ứng', 'Nợ', 'Có', 'Số dư', 'Dư']);
  styleHeader(header);
  const opening = sheet.addRow(['Số dư đầu kỳ', '', '', '', null, null, ledger.opening, balanceSide(ledger.opening)]);
  opening.font = { bold: true };
  paintAmount(opening.getCell(7), ledger.opening, currency);
  for (const line of ledger.lines) {
    const row = sheet.addRow([
      line.dateLabel,
      line.voucherNo,
      line.description,
      line.contraAccount,
      line.debit || null,
      line.credit || null,
      line.balance,
      balanceSide(line.balance)
    ]);
    if (line.debit) paintAmount(row.getCell(5), line.debit, currency);
    if (line.credit) paintAmount(row.getCell(6), line.credit, currency);
    paintAmount(row.getCell(7), line.balance, currency);
  }
  const totals = sheet.addRow(['Cộng phát sinh', '', '', '', ledger.periodDebit, ledger.periodCredit, null, '']);
  totals.font = { bold: true };
  paintAmount(totals.getCell(5), ledger.periodDebit, currency);
  paintAmount(totals.getCell(6), ledger.periodCredit, currency);
  const closing = sheet.addRow(['Số dư cuối kỳ', '', '', '', null, null, ledger.closing, balanceSide(ledger.closing)]);
  closing.font = { bold: true };
  paintAmount(closing.getCell(7), ledger.closing, currency);
  const buffer = await book.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function buildSummaryXlsx(summary: BankSummary, periodText: string, scopeLabel: string): Promise<Uint8Array> {
  const book = await workbook();
  const sheet = book.addWorksheet('Tổng hợp');
  sheet.columns = [
    { width: 12 },
    { width: 14 },
    { width: 22 },
    { width: 12 },
    { width: 10 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 10 }
  ];
  sheet.addRow(['Bảng tổng hợp tiền gửi ngân hàng']);
  sheet.getRow(1).font = { bold: true, size: 16 };
  sheet.addRow([`${scopeLabel} · ${periodText}`]);
  sheet.addRow([]);
  if (summary.byCurrency.length === 0) {
    sheet.addRow(['Chưa có tài khoản ngân hàng trong phạm vi đã chọn.']);
  }
  for (const group of summary.byCurrency) {
    const title = sheet.addRow([`Loại tiền ${group.currency}`]);
    title.font = { bold: true, size: 13 };
    const header = sheet.addRow(['Pháp nhân', 'Ngân hàng', 'Số tài khoản', 'TK sổ cái', 'Tiền', 'Số dư đầu kỳ', 'Nợ', 'Có', 'Số dư cuối kỳ', 'Dư']);
    styleHeader(header);
    for (const row of group.rows) {
      const line = sheet.addRow([
        row.account.entity,
        row.account.bank,
        row.account.accountNumber,
        row.account.ledgerAccount,
        row.account.currency,
        row.opening,
        row.debit,
        row.credit,
        row.closing,
        balanceSide(row.closing)
      ]);
      paintAmount(line.getCell(6), row.opening, group.currency);
      paintAmount(line.getCell(7), row.debit, group.currency);
      paintAmount(line.getCell(8), row.credit, group.currency);
      paintAmount(line.getCell(9), row.closing, group.currency);
    }
    const total = sheet.addRow(['Cộng', '', '', '', group.currency, group.opening, group.debit, group.credit, group.closing, balanceSide(group.closing)]);
    total.font = { bold: true };
    paintAmount(total.getCell(6), group.opening, group.currency);
    paintAmount(total.getCell(7), group.debit, group.currency);
    paintAmount(total.getCell(8), group.credit, group.currency);
    paintAmount(total.getCell(9), group.closing, group.currency);
    sheet.addRow([]);
  }
  if (summary.unassigned.length) {
    const title = sheet.addRow(['Chứng từ chưa xác định được tài khoản ngân hàng, chưa lên sổ nào (tính đến cuối kỳ)']);
    title.font = { bold: true, size: 13 };
    styleHeader(sheet.addRow(['Pháp nhân', 'Ngày', 'Số chứng từ', 'Bên', 'TK', 'Số tiền VNĐ']));
    for (const item of summary.unassigned) {
      const line = sheet.addRow([item.entity, item.dateLabel, item.voucherNo, item.side, item.code, item.amount]);
      paintAmount(line.getCell(6), item.amount, 'VND');
    }
  }
  const buffer = await book.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export function downloadXlsx(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes], { type: XLSX_TYPE });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function detailFileName(ledger: BankDetailLedger): string {
  const account = ledger.account;
  const bank = account.origin === 'CHART' ? account.ledgerAccount : account.bank;
  return `So-chi-tiet-tien-gui-${account.entity}-${bank}-${account.currency}-${ledger.period.from}_${ledger.period.to}.xlsx`;
}

export function summaryFileName(summary: BankSummary, scope: string): string {
  return `Bang-tong-hop-tien-gui-${scope}-${summary.period.from}_${summary.period.to}.xlsx`;
}

export function moneyText(value: number, currency: LedgerCurrency): string {
  return formatMoney(value, currency);
}
