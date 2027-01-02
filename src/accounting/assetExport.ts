/** Excel tài sản: bảng tính khấu hao, phân bổ của tháng; danh sách thẻ; đối chiếu với sổ cái. */
import { getCompanyProfile } from '../config/company';
import { createXlsxWorkbook } from '../utils/xlsxExport';
import type { AssetCheckRow } from './assetChecks';
import { viFromIso } from './bankCatalogue';
import { ASSET_TYPE_LABELS, creditAccountOf, groupOf, lastChargeMonth, monthText, type AssetCard, type AssetMonthRow } from './depreciation';
import type { CompanyEntity } from './types';

const MONEY = '#,##0;(#,##0);"-"';
type Sheet = import('exceljs').Worksheet;

function header(sheet: Sheet, values: string[]) {
  const row = sheet.addRow(values);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  row.alignment = { vertical: 'middle', wrapText: true };
}

function moneyRow(sheet: Sheet, values: Array<string | number | null>, from: number, to: number, bold = false) {
  const row = sheet.addRow(values);
  for (let c = from; c <= to; c += 1) row.getCell(c).numFmt = MONEY;
  if (bold) row.font = { bold: true };
}

export async function buildAssetXlsx(input: {
  entity: CompanyEntity;
  month: string;
  rows: readonly AssetMonthRow[];
  cards: readonly AssetCard[];
  checks: readonly AssetCheckRow[];
}): Promise<Uint8Array> {
  const book = await createXlsxWorkbook();
  book.creator = 'MIG Enterprise Platform';
  const profile = getCompanyProfile(input.entity);
  const month = monthText(input.month);

  for (const [group, name, title] of [
    ['DEPRECIATION', 'Khấu hao TSCĐ', `BẢNG TÍNH KHẤU HAO TÀI SẢN CỐ ĐỊNH THÁNG ${month}`],
    ['PREPAID_ALLOCATION', 'Phân bổ TK 242', `BẢNG PHÂN BỔ CÔNG CỤ DỤNG CỤ, CHI PHÍ CHỜ PHÂN BỔ THÁNG ${month}`]
  ] as const) {
    const sheet = book.addWorksheet(name);
    sheet.columns = [16, 36, 24, 20, 10, 10, 16, 18, 18, 18, 18, 18].map((width) => ({ width }));
    sheet.addRow([profile.name]);
    sheet.addRow([title]).font = { bold: true, size: 14 };
    sheet.addRow(['Đơn vị tính: Đồng Việt Nam']);
    sheet.addRow([]);
    header(sheet, ['Mã', 'Tên', 'Loại', 'Bộ phận dùng', 'TK Nợ', 'TK Có', 'Mã đơn', 'Nguyên giá', 'Lũy kế đầu tháng', 'Trích trong tháng', 'Lũy kế cuối tháng', 'Còn lại']);
    const rows = input.rows.filter((row) => groupOf(row.card) === group);
    for (const row of rows) {
      const { card } = row;
      moneyRow(
        sheet,
        [card.assetCode, card.assetName, ASSET_TYPE_LABELS[card.assetType], card.department, card.expenseAccount, creditAccountOf(card), card.contractCode, row.cost, row.opening, row.charge, row.accumulated, row.remaining],
        8,
        12
      );
    }
    const sum = (pick: (row: AssetMonthRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
    moneyRow(sheet, ['', 'Tổng cộng', '', '', '', '', '', sum((r) => r.cost), sum((r) => r.opening), sum((r) => r.charge), sum((r) => r.accumulated), sum((r) => r.remaining)], 8, 12, true);
  }

  const list = book.addWorksheet('Danh sách thẻ');
  list.columns = [16, 36, 24, 12, 12, 12, 18, 18, 14, 14, 12, 14, 20, 16, 16, 14, 30].map((width) => ({ width }));
  header(list, [
    'Mã', 'Tên', 'Loại', 'TK nguyên giá', 'TK hao mòn', 'TK chi phí', 'Nguyên giá ban đầu', 'Đã trích trước đó', 'Ngày ghi tăng', 'Bắt đầu trích', 'Số tháng', 'Tháng trích cuối',
    'Bộ phận dùng', 'Mã đơn', 'Chứng từ mua', 'Ngày ghi giảm', 'Lý do ghi giảm'
  ]);
  for (const card of input.cards) {
    const last = lastChargeMonth(card);
    moneyRow(
      list,
      [
        card.assetCode, card.assetName, ASSET_TYPE_LABELS[card.assetType], card.costAccount, card.wearAccount, card.expenseAccount, card.originalCost, card.openingAccumulated,
        card.increaseDate ? viFromIso(card.increaseDate) : '', monthText(card.startMonth), card.months, last ? monthText(last) : 'Không trích', card.department, card.contractCode, card.sourceCode,
        card.disposalDate ? viFromIso(card.disposalDate) : '', card.disposalReason
      ],
      7,
      8
    );
  }

  const check = book.addWorksheet('Đối chiếu sổ cái');
  check.columns = [48, 20, 20, 20, 90].map((width) => ({ width }));
  header(check, [`Đến hết tháng ${month}`, 'Theo thẻ', 'Theo sổ cái', 'Chênh lệch', 'Vì sao']);
  for (const row of input.checks) moneyRow(check, [row.label, row.cards, row.ledger, row.diff, row.reasons.join(' ')], 2, 4);

  const raw = await book.xlsx.writeBuffer();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  const view = raw as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

export function assetFileName(entity: CompanyEntity, month: string): string {
  return `Khau-hao-${entity}-${month}.xlsx`;
}
