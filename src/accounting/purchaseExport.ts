/** Excel: công nợ phải trả theo nhà cung cấp (tổng hợp, chi tiết) và bảng kê hóa đơn mua vào. */
import { getCompanyProfile } from '../config/company';
import { createXlsxWorkbook } from '../utils/xlsxExport';
import { viFromIso } from './bankCatalogue';
import { INPUT_RATE_LABELS } from './inputInvoice';
import type { InputVatLedger } from './inputVat';
import { PAYABLE_BUCKET_LABELS, PAYABLE_BUCKETS, type PayableReport } from './payables';
import type { CompanyEntity } from './types';

type Sheet = import('exceljs').Worksheet;
type Row = import('exceljs').Row;
const MONEY = '#,##0;(#,##0);"-"';

function heading(sheet: Sheet, entity: CompanyEntity, title: string, lines: string[]) {
  const profile = getCompanyProfile(entity);
  sheet.addRow([`Đơn vị: ${profile.name}`]);
  sheet.addRow([`Mã số thuế: ${profile.taxId}`]);
  sheet.addRow([title]).font = { bold: true, size: 14 };
  for (const line of lines) sheet.addRow([line]);
  sheet.addRow([]);
}

function header(sheet: Sheet, values: string[], widths: number[]) {
  sheet.columns = widths.map((width) => ({ width }));
  const row = sheet.addRow(values);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  row.alignment = { vertical: 'middle', wrapText: true };
}

function money(row: Row, from: number, to: number, bold = false) {
  for (let c = from; c <= to; c += 1) row.getCell(c).numFmt = MONEY;
  if (bold) row.font = { bold: true };
}

async function bytesOf(book: import('exceljs').Workbook): Promise<Uint8Array> {
  const raw = await book.xlsx.writeBuffer();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  const view = raw as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

export async function buildPayablesXlsx(report: PayableReport, entity: CompanyEntity, periodText: string): Promise<Uint8Array> {
  const book = await createXlsxWorkbook();
  const range = `${periodText} (${viFromIso(report.period.from)} – ${viFromIso(report.period.to)})`;
  const sum = book.addWorksheet('Tổng hợp phải trả');
  heading(sum, entity, 'TỔNG HỢP CÔNG NỢ PHẢI TRẢ NGƯỜI BÁN (TK 331)', [range, `Tuổi nợ tính đến ${viFromIso(report.asOf)}, theo hạn trả nếu có, không thì theo ngày chứng từ`]);
  header(
    sum,
    ['STT', 'Nhà cung cấp', 'Phải trả đầu kỳ', 'Trả trước đầu kỳ', 'Phát sinh tăng', 'Đã trả, giảm', 'Còn phải trả', 'Trả trước cuối kỳ', ...PAYABLE_BUCKETS.map((b) => PAYABLE_BUCKET_LABELS[b])],
    [6, 44, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18]
  );
  report.suppliers.forEach((s, i) => {
    money(sum.addRow([i + 1, s.name, s.openingPayable, s.openingPrepaid, s.increase, s.decrease, s.closingPayable, s.closingPrepaid, ...PAYABLE_BUCKETS.map((b) => s.buckets[b])]), 3, 13);
  });
  const t = report.totals;
  money(sum.addRow(['', 'Tổng cộng', t.openingPayable, t.openingPrepaid, t.increase, t.decrease, t.closingPayable, t.closingPrepaid, ...PAYABLE_BUCKETS.map((b) => t.buckets[b])]), 3, 13, true);

  const detail = book.addWorksheet('Chi tiết chứng từ');
  heading(detail, entity, 'SỔ CHI TIẾT THANH TOÁN VỚI NGƯỜI BÁN (TK 331)', [range]);
  header(detail, ['Ngày', 'Số chứng từ', 'Diễn giải', 'TK đối ứng', 'Phải trả tăng', 'Đã trả, giảm', 'Còn phải trả (âm: trả trước)'], [12, 24, 60, 12, 18, 18, 22]);
  for (const s of report.suppliers) {
    detail.addRow([s.name]).font = { bold: true };
    money(detail.addRow(['', '', 'Số dư đầu kỳ', '', null, null, s.openingPayable - s.openingPrepaid]), 5, 7);
    for (const line of s.lines) money(detail.addRow([viFromIso(line.date), line.voucherNo, line.description, line.contraAccount, line.increase, line.decrease, line.balance]), 5, 7);
    money(detail.addRow(['', '', 'Cộng phát sinh, số dư cuối kỳ', '', s.increase, s.decrease, s.closingPayable - s.closingPrepaid]), 5, 7, true);
  }
  return bytesOf(book);
}

export async function buildInputVatXlsx(ledger: InputVatLedger, entity: CompanyEntity, periodText: string): Promise<Uint8Array> {
  const book = await createXlsxWorkbook();
  const sheet = book.addWorksheet('Hóa đơn mua vào');
  heading(sheet, entity, 'BẢNG KÊ HÓA ĐƠN, CHỨNG TỪ HÀNG HÓA, DỊCH VỤ MUA VÀO', [`${periodText} (${viFromIso(ledger.period.from)} – ${viFromIso(ledger.period.to)}), theo ngày hạch toán`]);
  header(
    sheet,
    ['STT', 'Ký hiệu', 'Số hóa đơn', 'Ngày hóa đơn', 'Ngày hạch toán', 'Tên người bán', 'MST người bán', 'Tiền hàng chưa thuế', 'Thuế suất', 'Thuế GTGT', 'Thuế được khấu trừ', 'Số chứng từ'],
    [6, 12, 16, 13, 13, 42, 17, 20, 18, 18, 18, 24]
  );
  let n = 0;
  for (const group of ledger.byRate) {
    for (const row of ledger.rows.filter((r) => r.rate === group.rate)) {
      n += 1;
      const inv = row.item.invoice;
      const line = sheet.addRow([
        n, inv.kind === 'IMPORT' ? 'Tờ khai HQ' : inv.series, inv.number, viFromIso(inv.invoiceDate), viFromIso(row.item.entryDate), inv.sellerName || inv.supplier, inv.taxId,
        row.net, INPUT_RATE_LABELS[row.rate], row.tax, row.deductibleTax, row.item.code
      ]);
      for (const c of [8, 10, 11]) line.getCell(c).numFmt = MONEY;
    }
    const total = sheet.addRow(['', '', '', '', '', `Cộng thuế suất ${INPUT_RATE_LABELS[group.rate]}`, '', group.net, '', group.tax, group.deductibleTax]);
    total.font = { bold: true };
    for (const c of [8, 10, 11]) total.getCell(c).numFmt = MONEY;
  }
  const total = sheet.addRow(['', '', '', '', '', 'Tổng cộng', '', ledger.net, '', ledger.tax, ledger.deductibleTax]);
  total.font = { bold: true };
  for (const c of [8, 10, 11]) total.getCell(c).numFmt = MONEY;
  sheet.addRow([]);
  const check = (label: string, value: number) => {
    sheet.addRow(['', '', '', '', '', label, '', '', '', '', value]).getCell(11).numFmt = MONEY;
  };
  check('Phát sinh Nợ TK 133 trên sổ cái', ledger.ledgerDebit);
  check('Trong đó ghi thẳng, không qua hóa đơn đầu vào', ledger.othersTotal);
  check('Chênh lệch', ledger.difference);
  if (ledger.pending.length) sheet.addRow([`${ledger.pending.length} hóa đơn hạch toán trong kỳ chưa duyệt, không đưa vào bảng kê.`]);
  return bytesOf(book);
}
