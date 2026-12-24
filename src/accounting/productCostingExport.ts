import { getCompanyProfile } from '../config/company';
import { createXlsxWorkbook } from '../utils/xlsxExport';
import { BASIS_LABELS, WIP_METHOD_LABELS, type CostingConfig, type CostingResult } from './productCosting';
import type { CompanyEntity } from './types';

const MONEY = '#,##0;(#,##0);"-"';

/** Bảng tính giá thành theo đơn (Excel): chi phí theo khoản mục, dở dang, thành phẩm, giá đơn vị. */
export async function buildCostingXlsx(result: CostingResult, entity: CompanyEntity, periodText: string, config: CostingConfig): Promise<Uint8Array> {
  const book = await createXlsxWorkbook();
  const sheet = book.addWorksheet('Giá thành');
  const profile = getCompanyProfile(entity);
  sheet.addRow([profile.name]);
  sheet.addRow(['BẢNG TÍNH GIÁ THÀNH THEO ĐƠN HÀNG']).font = { bold: true, size: 14 };
  sheet.addRow([periodText]);
  sheet.addRow([`Phân bổ chi phí chung theo: ${BASIS_LABELS[config.basis]}. Dở dang: ${WIP_METHOD_LABELS[config.wipMethod]}.`]);
  sheet.addRow([]);
  const header = sheet.addRow([
    'Mã đơn',
    'Dở dang đầu kỳ',
    'NVL trực tiếp (621)',
    'Nhân công trực tiếp (622)',
    'Nhân công phân bổ',
    'Chung trực tiếp (627)',
    'Chung phân bổ',
    'Tổng chi phí',
    'Dở dang cuối kỳ',
    'Giá thành hoàn thành',
    'Giá đơn vị',
    'Kết chuyển vào TK'
  ]);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  header.alignment = { wrapText: true, vertical: 'middle' };
  sheet.columns = [{ width: 16 }, ...Array.from({ length: 10 }, () => ({ width: 17 })), { width: 14 }];
  const add = (o: CostingResult['orders'][number]) => {
    const opening = o.openingWip.material + o.openingWip.labour + o.openingWip.overhead;
    const total = o.total.material + o.total.labour + o.total.overhead;
    const wip = o.wipEnd.material + o.wipEnd.labour + o.wipEnd.overhead;
    const row = sheet.addRow([
      o.contractCode,
      opening,
      o.direct.material,
      o.direct.labour,
      o.allocated.labour,
      o.direct.overhead,
      o.allocated.overhead,
      total,
      wip,
      o.finishedTotal,
      o.unitCost ?? null,
      o.finishedAccount
    ]);
    for (let c = 2; c <= 11; c += 1) row.getCell(c).numFmt = MONEY;
  };
  result.orders.forEach(add);
  sheet.addRow([]);
  for (const issue of result.issues) sheet.addRow([issue.message]);

  const journal = book.addWorksheet('Bút toán kết chuyển');
  journal.columns = [{ width: 10 }, { width: 10 }, { width: 18 }, { width: 16 }, { width: 60 }];
  const jh = journal.addRow(['TK Nợ', 'TK Có', 'Số tiền', 'Mã đơn', 'Diễn giải']);
  jh.font = { bold: true };
  for (const line of result.lines) {
    const row = journal.addRow([line.debitAccount, line.creditAccount, line.amount, line.contractCode || '', line.note || '']);
    row.getCell(3).numFmt = MONEY;
  }

  const raw = await book.xlsx.writeBuffer();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  const view = raw as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}
