/**
 * Loại lô giao: trong nước hay xuất khẩu.
 * Chỉ lô XUẤT KHẨU mới bắt buộc tờ khai hải quan. Trường `shipmentKind` là tự chọn để tương thích dữ liệu cũ.
 * firestore.rules coi lô không có trường này là XUẤT KHẨU (chặt như cũ); phía giao diện suy ra thận trọng bằng
 * `effectiveShipmentKind` rồi ghi giá trị rõ ràng khi người dùng lưu.
 */
export type ShipmentKind = 'DOMESTIC' | 'EXPORT';

export const SHIPMENT_KINDS: ShipmentKind[] = ['DOMESTIC', 'EXPORT'];

export const SHIPMENT_KIND_LABELS: Record<ShipmentKind, string> = {
  DOMESTIC: 'Giao trong nước (không cần hải quan)',
  EXPORT: 'Xuất khẩu (cần tờ khai hải quan)'
};

export function isShipmentKind(value: unknown): value is ShipmentKind {
  return value === 'DOMESTIC' || value === 'EXPORT';
}

interface KindSource {
  shipmentKind?: unknown;
  customsDeclarationNo?: string;
  customsStatus?: string;
  status?: string;
}

/**
 * Loại lô dùng để kiểm tra. Có trường hợp lệ thì dùng. Lô cũ chưa có trường:
 * đã có số tờ khai, trạng thái hải quan khác "Chưa có", hoặc đã qua bước "Đã khai báo" thì coi là XUẤT KHẨU
 * (giữ nguyên hành vi cũ, không làm hỏng lô đang chạy). Còn lại coi là TRONG NƯỚC.
 */
export function effectiveShipmentKind(shipment: KindSource): ShipmentKind {
  if (isShipmentKind(shipment.shipmentKind)) return shipment.shipmentKind;
  if ((shipment.customsDeclarationNo ?? '').trim()) return 'EXPORT';
  if (shipment.customsStatus && shipment.customsStatus !== 'NONE') return 'EXPORT';
  if (shipment.status === 'DECLARED' || shipment.status === 'SHIPPED' || shipment.status === 'DELIVERED') return 'EXPORT';
  return 'DOMESTIC';
}
