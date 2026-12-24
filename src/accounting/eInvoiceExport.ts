import { getCompanyProfile } from '../config/company';
import { createXlsxWorkbook } from '../utils/xlsxExport';
import { viFromIso } from './bankCatalogue';
import { TAX_RATE_LABELS, type OutputVatLedger } from './eInvoice';
import type { CompanyEntity } from './types';

const MONEY = '#,##0;(#,##0);"-"';

/** Sổ chi tiết thuế GTGT đầu ra (Excel): từng hóa đơn đã phát hành, tổng theo thuế suất. */
export async function buildOutputVatXlsx(ledger: OutputVatLedger, entity: CompanyEntity, periodText: string): Promise<Uint8Array> {
  const book = await createXlsxWorkbook();
  const sheet = book.addWorksheet('Thuế GTGT đầu ra');
  const profile = getCompanyProfile(entity);
  sheet.addRow([`Đơn vị: ${profile.name}`]);
  sheet.addRow([`Mã số thuế: ${profile.taxId}`]);
  sheet.addRow(['SỔ CHI TIẾT THUẾ GTGT ĐẦU RA (HÓA ĐƠN ĐÃ PHÁT HÀNH)']).font = { bold: true, size: 14 };
  sheet.addRow([`${periodText} (${viFromIso(ledger.period.from)} – ${viFromIso(ledger.period.to)})`]);
  sheet.addRow([]);
  sheet.columns = [{ width: 6 }, { width: 10 }, { width: 12 }, { width: 12 }, { width: 40 }, { width: 16 }, { width: 18 }, { width: 14 }, { width: 18 }, { width: 18 }];
  const header = sheet.addRow(['STT', 'Ký hiệu', 'Số', 'Ngày lập', 'Người mua', 'MST người mua', 'Doanh thu chưa thuế', 'Thuế suất', 'Thuế GTGT', 'Mã hợp đồng']);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  ledger.rows.forEach((row, index) => {
    const r = sheet.addRow([
      index + 1,
      row.invoice.series,
      row.invoice.number,
      viFromIso(row.invoice.issueDate),
      row.invoice.buyer.name || row.invoice.buyer.buyerName || '',
      row.invoice.buyer.taxId,
      row.net,
      row.rate,
      row.tax,
      row.invoice.contractCode
    ]);
    r.getCell(7).numFmt = MONEY;
    r.getCell(9).numFmt = MONEY;
  });
  sheet.addRow([]);
  for (const group of ledger.byRate) {
    const r = sheet.addRow(['', '', '', '', `Cộng ${TAX_RATE_LABELS[group.rate]}`, '', group.net, group.rate, group.tax]);
    r.font = { bold: true };
    r.getCell(7).numFmt = MONEY;
    r.getCell(9).numFmt = MONEY;
  }
  const total = sheet.addRow(['', '', '', '', 'Tổng cộng', '', ledger.net, '', ledger.tax]);
  total.font = { bold: true };
  total.getCell(7).numFmt = MONEY;
  total.getCell(9).numFmt = MONEY;
  if (ledger.notIssued.length) {
    sheet.addRow([]);
    sheet.addRow([`${ledger.notIssued.length} hóa đơn trong kỳ chưa phát hành, không đưa vào sổ.`]);
  }
  const raw = await book.xlsx.writeBuffer();
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  const view = raw as Uint8Array;
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}
