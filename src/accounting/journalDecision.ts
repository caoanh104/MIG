/**
 * Kiểm tra lúc duyệt, từ chối chứng từ tổng hợp lập từ tab Mua hàng, phải trả. Dùng chung cho tab đó và danh sách
 * Chứng từ tổng hợp, để duyệt ở đâu cũng qua cùng một kiểm tra.
 */
import type { GeneralLedger, StoredJournalDoc } from './generalLedger';
import { findDuplicate, INPUT_INVOICE_DIFF_PURPOSE, INPUT_INVOICE_KIND, INPUT_INVOICE_PURPOSE, invoiceLabel, readInputInvoices } from './inputInvoice';
import { VAT_OFFSET_PURPOSE, vatOffsetOverrun } from './inputVat';

/** Lý do không duyệt được; '' nếu duyệt được. `ledger` chỉ dựng khi cần. */
export function purchaseApprovalBlock(entries: readonly StoredJournalDoc[], doc: StoredJournalDoc, ledger: () => GeneralLedger): string {
  if (doc.purpose === VAT_OFFSET_PURPOSE) {
    return vatOffsetOverrun(ledger(), doc) ? 'Không duyệt được: thuế đầu vào, đầu ra của kỳ đã đổi từ lúc lập bút toán này. Từ chối rồi lập lại.' : '';
  }
  if (doc.purpose === INPUT_INVOICE_DIFF_PURPOSE) {
    const invoice = entries.find((entry) => entry.id === doc.sourceRef);
    return !invoice || invoice.status === 'REJECTED' ? 'Không duyệt được: hóa đơn của chứng từ chênh lệch này đã bị từ chối hoặc hủy ghi sổ. Từ chối chứng từ này.' : '';
  }
  if (doc.purpose === INPUT_INVOICE_PURPOSE || doc.kind === INPUT_INVOICE_KIND) {
    const [item] = readInputInvoices([doc]);
    const other = item && findDuplicate(entries, item.invoice, item.id);
    return other && !other.invoice.waiting ? `Không duyệt được: hóa đơn ${invoiceLabel(item.invoice)} của người bán này đã có chứng từ khác. Từ chối một trong hai.` : '';
  }
  return '';
}

/** Chứng từ phải từ chối cùng hóa đơn đầu vào: chênh lệch tiền hàng ghi sau hết hiệu lực theo hóa đơn. */
export function rejectedTogether(entries: readonly StoredJournalDoc[], doc: StoredJournalDoc): StoredJournalDoc[] {
  if (doc.purpose !== INPUT_INVOICE_PURPOSE && doc.kind !== INPUT_INVOICE_KIND) return [];
  return entries.filter((entry) => entry.purpose === INPUT_INVOICE_DIFF_PURPOSE && entry.sourceRef === doc.id && entry.status !== 'REJECTED');
}
