import type { SerialTraceInfo } from '../types/mig';
import type { ERPAsset, ERPWarrantyTicket } from '../types/erp';
import { vietnamIso } from './vietnamYear';
import { toIsoDay } from './receivables';
import type { SerialOwner } from './serialOwner';

/**
 * Hồ sơ truy xuất dựng từ thẻ tài sản và phiếu bảo hành thật. Hai nguồn này không có lệnh sản xuất, firmware, lô linh kiện
 * hay kết quả kiểm tra: trước đây các ô đó được điền số bịa giống nhau cho mọi thiết bị, khách tra cũng thấy. Nay để trống.
 */
const NO_DATA = 'Chưa có dữ liệu';

function warrantyState(until: string, today = vietnamIso()): SerialTraceInfo['warrantyStatus'] {
  const end = toIsoDay(until);
  if (!end) return 'UNKNOWN';
  return end >= today ? 'ACTIVE' : 'EXPIRED';
}

export function safeText(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  const text = String(value).trim();
  return text || fallback;
}

export function traceRecordFromAsset(asset: ERPAsset): SerialTraceInfo | null {
  const serialNumber = safeText(asset?.serialNumber);
  if (!serialNumber) return null;
  const purchaseDate = safeText(asset.purchaseDate, NO_DATA);
  const holderDept = safeText(asset.holderDept, 'Chưa rõ bộ phận');
  const location = safeText(asset.location, 'Chưa rõ vị trí');
  const warrantyUntil = safeText(asset.warrantyUntil, 'Chưa cập nhật');
  const assetCode = safeText(asset.assetCode, 'TAI-SAN');
  return {
    serialNumber,
    productCode: assetCode,
    productName: safeText(asset.name, 'Thiết bị MIG'),
    manufacturingOrder: NO_DATA,
    factory: 'Tài sản công ty',
    productionDate: NO_DATA,
    firmwareVersion: NO_DATA,
    gitCommit: NO_DATA,
    bomVersion: NO_DATA,
    contractCode: NO_DATA,
    customerName: `${holderDept} (${safeText(asset.entity, 'MIG')})`,
    installationSite: location,
    deliveryDate: purchaseDate,
    warrantyExpireDate: warrantyUntil,
    warrantyStatus: warrantyState(warrantyUntil),
    supportTicketsCount: 0,
    lotComponents: [],
    processHistory: [],
  };
}

export function traceRecordFromWarranty(ticket: ERPWarrantyTicket): SerialTraceInfo | null {
  const serialNumber = safeText(ticket?.serialNumber);
  if (!serialNumber) return null;
  const received = safeText(ticket.receivedDate, 'Chưa cập nhật');
  const handover = safeText(ticket.handoverDate);
  return {
    serialNumber,
    productCode: safeText(ticket.productCode, NO_DATA),
    productName: safeText(ticket.productName || ticket.modelOrSoftwareName, 'Thiết bị MIG'),
    manufacturingOrder: NO_DATA,
    factory: 'Theo phiếu bảo hành',
    productionDate: NO_DATA,
    firmwareVersion: safeText(ticket.softwareVersion, NO_DATA),
    gitCommit: NO_DATA,
    bomVersion: NO_DATA,
    contractCode: safeText(ticket.contractCode),
    customerName: safeText(ticket.customerName, 'Khách hàng'),
    installationSite: safeText(ticket.installationSite, 'Hiện trường Khách hàng'),
    deliveryDate: handover || 'Chưa có ngày bàn giao',
    warrantyExpireDate: safeText(ticket.warrantyExpireDate, 'Chưa cập nhật'),
    warrantyStatus: ticket.warrantyStatus === 'OUT_OF_WARRANTY' ? 'EXPIRED' : warrantyState(safeText(ticket.warrantyExpireDate)),
    supportTicketsCount: 1,
    lotComponents: [],
    processHistory: [
      {
        stepIndex: 1,
        stepName: `Phiếu bảo hành ${safeText(ticket.code, 'BH')}: ${safeText(ticket.issueDescription)}`,
        timestamp: received,
        operator: safeText(ticket.assignedEngineer, 'Kỹ thuật MIG'),
        lineName: 'Trung tâm Bảo hành MIG',
        notes: safeText(ticket.solution || ticket.technicalDiagnosis),
      },
    ],
  };
}

/** Serial đã bàn giao theo biên bản nghiệm thu mà chưa có phiếu bảo hành hay thẻ tài sản. */
export function traceRecordFromOwner(owner: SerialOwner): SerialTraceInfo {
  return {
    serialNumber: owner.serialNumber,
    productCode: NO_DATA,
    productName: owner.productName,
    manufacturingOrder: NO_DATA,
    factory: 'Theo biên bản bàn giao',
    productionDate: NO_DATA,
    firmwareVersion: NO_DATA,
    gitCommit: NO_DATA,
    bomVersion: NO_DATA,
    contractCode: owner.contractCode,
    customerName: owner.customerName,
    installationSite: owner.installationSite || 'Chưa rõ vị trí',
    deliveryDate: owner.handoverDate || 'Chưa có ngày bàn giao',
    warrantyExpireDate: owner.warrantyExpireDate
      ? `${owner.warrantyExpireDate}${owner.warrantyMonthsAssumed ? ' (đã tạm tính 12 tháng)' : ''}`
      : 'Chưa cập nhật',
    warrantyStatus: !owner.warrantyKnown ? 'UNKNOWN' : owner.warrantyActive ? 'ACTIVE' : 'EXPIRED',
    supportTicketsCount: 0,
    lotComponents: [],
    processHistory: [],
  };
}
