import type { SerialTraceInfo } from '../types/mig';
import type { ERPAsset, ERPWarrantyTicket } from '../types/erp';

export function safeText(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  const text = String(value).trim();
  return text || fallback;
}

export function traceRecordFromAsset(asset: ERPAsset): SerialTraceInfo | null {
  const serialNumber = safeText(asset?.serialNumber);
  if (!serialNumber) return null;
  const purchaseDate = safeText(asset.purchaseDate, '01/01/2026');
  const holderDept = safeText(asset.holderDept, 'Chưa rõ bộ phận');
  const location = safeText(asset.location, 'Chưa rõ vị trí');
  const warrantyUntil = safeText(asset.warrantyUntil, 'Chưa cập nhật');
  const model = safeText(asset.model, 'STD');
  const assetCode = safeText(asset.assetCode, 'TAI-SAN');
  const digits = purchaseDate.replace(/\D/g, '').slice(0, 6) || '202601';
  return {
    serialNumber,
    productCode: assetCode,
    productName: safeText(asset.name, 'Thiết bị MIG'),
    manufacturingOrder: `MO-${digits}`,
    factory:
      asset.entity === 'MSG'
        ? 'Nhà máy Meritronics Sài Gòn (Đồng Nai)'
        : ' Trung tâm R&D & Sản xuất MIG Hà Nội',
    productionDate: purchaseDate,
    firmwareVersion: 'v4.2.0-MIG-Signed',
    gitCommit: '8f91c4e2',
    bomVersion: `BOM-${model}`,
    contractCode: 'HĐ-MIG-ASSET',
    customerName: `${holderDept} (${safeText(asset.entity, 'MIG')})`,
    installationSite: location,
    deliveryDate: purchaseDate,
    warrantyExpireDate: warrantyUntil,
    warrantyStatus: 'ACTIVE',
    supportTicketsCount: 0,
    lotComponents: [
      {
        partName: model === 'STD' ? 'Mainboard MCU' : model,
        lotCode: `LOT-${assetCode}`,
        supplier: 'MIG / Meritronics',
        origin: 'Tự chủ Thiết kế Việt Nam',
      },
    ],
    processHistory: [
      {
        stepIndex: 1,
        stepName: 'Kiểm tra xuất xưởng OQC & Cấp mã QR định danh',
        timestamp: purchaseDate,
        operator: 'Phòng QA/QC MIG',
        lineName: 'Line 01',
        result: 'PASS',
        notes: safeText(asset.specsSummary),
      },
    ],
  };
}

export function traceRecordFromWarranty(ticket: ERPWarrantyTicket): SerialTraceInfo | null {
  const serialNumber = safeText(ticket?.serialNumber);
  if (!serialNumber) return null;
  const received = safeText(ticket.receivedDate, 'Chưa cập nhật');
  const handover = safeText(ticket.handoverDate);
  return {
    serialNumber,
    productCode: safeText(ticket.productCode, 'MIG-IOT'),
    productName: safeText(ticket.productName, 'Thiết bị Điện tử Chuyên dụng MIG'),
    manufacturingOrder: 'MO-2026-WARRANTY',
    factory: 'Nhà máy Meritronics Sài Gòn (Đồng Nai)',
    productionDate: 'Chưa cập nhật',
    firmwareVersion: safeText(ticket.softwareVersion, 'v4.1.8-OTA'),
    gitCommit: 'a42b901c',
    bomVersion: 'BOM-REV3.2',
    contractCode: safeText(ticket.contractCode),
    customerName: safeText(ticket.customerName, 'Khách hàng'),
    installationSite: safeText(ticket.installationSite, 'Hiện trường Khách hàng'),
    deliveryDate: handover || 'Chưa có ngày bàn giao',
    warrantyExpireDate: safeText(ticket.warrantyExpireDate, 'Chưa cập nhật'),
    warrantyStatus: ticket.warrantyStatus === 'OUT_OF_WARRANTY' ? 'EXPIRED' : 'ACTIVE',
    supportTicketsCount: 1,
    lotComponents: [
      {
        partName: 'Bo mạch chính SMT',
        lotCode: 'LOT-2026-MIG',
        supplier: 'Meritronics VN',
        origin: 'Sản xuất tại Việt Nam',
      },
    ],
    processHistory: [
      {
        stepIndex: 1,
        stepName: `Phiếu bảo hành ${safeText(ticket.code, 'BH')}: ${safeText(ticket.issueDescription)}`,
        timestamp: received,
        operator: safeText(ticket.assignedEngineer, 'Kỹ thuật MIG'),
        lineName: 'Trung tâm Bảo hành MIG',
        result: 'PASS',
        notes: safeText(ticket.solution || ticket.technicalDiagnosis),
      },
    ],
  };
}
