/**
 * Lớp kết nối nhà cung cấp hóa đơn điện tử (Viettel S-Invoice, VNPT Invoice, MISA meInvoice…). HIỆN ĐỂ TRỐNG.
 *
 * Chưa có hợp đồng với nhà cung cấp nên hệ thống KHÔNG ký số và KHÔNG gửi dữ liệu lên cơ quan thuế. Kế toán xuất file
 * XML (eInvoice.ts → invoiceXml) để nạp vào phần mềm của nhà cung cấp, rồi nhập tay số hóa đơn đã phát hành.
 *
 * Khi có hợp đồng:
 *  1. Viết một hàm máy chủ (Cloud Functions, `functions/src/`) giữ tài khoản / khóa API của nhà cung cấp trong Secret
 *     Manager. KHÔNG đặt khóa ở trình duyệt.
 *  2. Cài một `EInvoiceProvider` gọi hàm máy chủ đó, đăng ký bằng `registerEInvoiceProvider`.
 *  3. Kế toán trưởng chọn nhà cung cấp trong cấu hình hóa đơn (trường `providerId`).
 * Giao diện tự hiện nút "Phát hành qua nhà cung cấp" khi `providerFor(settings)` trả về một nhà cung cấp.
 */
import type { EInvoice, InvoiceSettings } from './eInvoice';

export interface ProviderIssueResult {
  /** Số hóa đơn do hệ thống nhà cung cấp cấp. */
  number: number;
  /** Mã của cơ quan thuế (hóa đơn có mã). */
  taxAuthorityCode: string;
  /** Mã tra cứu cho người mua. */
  lookupCode: string;
  issuedAt: string;
}

export interface EInvoiceProvider {
  id: string;
  name: string;
  /** Gửi dữ liệu hóa đơn để ký và cấp mã. */
  issue(invoice: EInvoice, xml: string): Promise<ProviderIssueResult>;
  /** Tra trạng thái hóa đơn trên hệ thống nhà cung cấp / cơ quan thuế. */
  status(invoice: EInvoice): Promise<'PENDING' | 'ISSUED' | 'REJECTED'>;
}

const registry = new Map<string, EInvoiceProvider>();

export function registerEInvoiceProvider(provider: EInvoiceProvider): void {
  registry.set(provider.id, provider);
}

/** Nhà cung cấp đã cắm theo cấu hình; null = chưa kết nối (hiện tại luôn null). */
export function providerFor(settings: Pick<InvoiceSettings, 'providerId'>): EInvoiceProvider | null {
  if (!settings.providerId) return null;
  return registry.get(settings.providerId) || null;
}

/** Tên gợi ý trong ô cấu hình. Chỉ là nhãn, chưa có kết nối nào. */
export const KNOWN_PROVIDERS: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'viettel', name: 'Viettel S-Invoice' },
  { id: 'vnpt', name: 'VNPT Invoice' },
  { id: 'misa', name: 'MISA meInvoice' }
];
