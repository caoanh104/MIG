import { effectiveShipmentKind } from './shipmentKind';

/**
 * Lô giao TRONG NƯỚC mặc định không bắt buộc Incoterm và số booking/BL/AWB; người dùng tích ô
 * "Lô này cần Incoterm / vận đơn" khi cần. Lô XUẤT KHẨU luôn bắt buộc như cũ.
 * Trường `needsIncotermBooking` là tự chọn để tương thích dữ liệu cũ: firestore.rules coi lô thiếu trường là
 * ĐÃ TÍCH (chặt như trước). Giao diện suy ra bằng `needsIncotermBooking` rồi ghi giá trị rõ ràng khi lưu.
 */
interface TradeTermsSource {
  shipmentKind?: unknown;
  needsIncotermBooking?: unknown;
  incoterm?: string;
  bookingNo?: string;
  customsDeclarationNo?: string;
  customsStatus?: string;
  status?: string;
}

export const NEEDS_INCOTERM_BOOKING_LABEL = 'Lô này cần Incoterm / vận đơn (booking, BL, AWB)';

/**
 * Trạng thái ô tích. Có trường kiểu đúng thì dùng. Lô cũ chưa có trường: coi là ĐÃ TÍCH nếu là lô xuất khẩu,
 * đã điền Incoterm hoặc booking, hoặc đã rời nháp (trước đây vẫn bị đòi đủ, giữ nguyên cho an toàn).
 * Lô nháp mới chưa điền gì thì mặc định bỏ tích.
 */
export function needsIncotermBooking(shipment: TradeTermsSource): boolean {
  if (typeof shipment.needsIncotermBooking === 'boolean') return shipment.needsIncotermBooking;
  if (effectiveShipmentKind(shipment) === 'EXPORT') return true;
  if ((shipment.incoterm ?? '').trim() || (shipment.bookingNo ?? '').trim()) return true;
  return shipment.status !== undefined && shipment.status !== 'DRAFT' && shipment.status !== 'CANCELLED';
}

/** Incoterm và booking/BL/AWB có bắt buộc khi rời nháp không: lô xuất khẩu luôn có, lô trong nước theo ô tích. */
export function incotermBookingRequired(shipment: TradeTermsSource): boolean {
  return effectiveShipmentKind(shipment) === 'EXPORT' || needsIncotermBooking(shipment);
}
