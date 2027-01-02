/** Số liệu thật hiện trên khung quản trị: phiếu bảo hành còn việc và serial đã bàn giao theo biên bản nghiệm thu. */
import type { ERPContract, ERPWarrantyTicket } from '../types/erp';
import { expandSerialRange } from './serials';
import { addMonthsToViDate } from './viDate';

/** Sửa xong mà chưa trả khách thì vẫn còn việc. */
const DONE: readonly string[] = ['DELIVERED', 'RESOLVED', 'CLOSED'];

/** Phiếu còn phải làm. Phiếu có bước xử lý thì tính theo bước, phiếu cũ thì theo trạng thái. */
export function isOpenWarrantyTicket(ticket: Pick<ERPWarrantyTicket, 'step' | 'status'>): boolean {
  return ticket.status !== 'CLOSED' && !DONE.includes(ticket.step || ticket.status || '');
}

export interface ContractSerialRow {
  serialNumber: string;
  productName: string;
  /** Số biên bản nghiệm thu, bàn giao. */
  manufacturingOrder: string;
  /** Số hợp đồng. */
  firmwareVersion: string;
  customerName: string;
  warrantyExpireDate: string;
}

function warrantyEnd(date: string | undefined, months: unknown): string {
  const start = (date || '').trim();
  if (!start) return 'Chưa có ngày';
  const raw = Number(months);
  const assumed = !Number.isFinite(raw) || raw <= 0;
  const end = addMonthsToViDate(start, assumed ? 12 : raw);
  if (!end) return 'Chưa có ngày';
  return assumed ? `${end} (đã tạm tính 12 tháng)` : end;
}

export function contractSerialRows(
  contracts: readonly Pick<ERPContract, 'code' | 'partnerName' | 'warrantyMonths' | 'acceptances'>[]
): ContractSerialRow[] {
  return contracts.flatMap((contract) =>
    (contract.acceptances || []).flatMap((acceptance) =>
      (acceptance.items || []).flatMap((item) =>
        expandSerialRange(item.serialRange).map((serialNumber) => ({
          serialNumber,
          productName: item.name,
          manufacturingOrder: acceptance.code,
          firmwareVersion: contract.code,
          customerName: contract.partnerName,
          warrantyExpireDate: warrantyEnd(acceptance.date, contract.warrantyMonths)
        }))
      )
    )
  );
}

/** Bảng serial đã bàn giao khi xuất Excel: tên cột là chữ người dùng đọc. */
export function serialExportRows(rows: readonly ContractSerialRow[]): Record<string, string>[] {
  return rows.map((row) => ({
    'Số serial': row.serialNumber,
    'Sản phẩm': row.productName,
    'Biên bản bàn giao': row.manufacturingOrder,
    'Số hợp đồng': row.firmwareVersion,
    'Khách hàng': row.customerName,
    'Hạn bảo hành': row.warrantyExpireDate
  }));
}
