/**
 * Lưu đồ thực hiện đơn hàng MIG (V10.03): Ban Tổng Giám đốc phê duyệt chất lượng
 * - bước VI: hàng mẫu sau khi QA/KCS đạt, trước khi Kinh doanh gửi khách xác nhận;
 * - bước VII: lô hàng loạt có số lượng đạt, trước khi giữ lô và tạo lô hàng giao khách.
 *
 * Hiện hoặc ẩn nút. Quyết định thật ở firestore.rules (sampleBoardQualityOk, lotBoardQualityOk).
 */
import type { BoardQualityStamp, Gate, OrderAcceptance, OrderLot } from './orderFulfillment';
import { isExecutiveUser } from './dutyRoles';

type Actor = Parameters<typeof isExecutiveUser>[0];

const fail = (message: string): Gate<never> => ({ ok: false, message });

export function canApproveBoardQuality(user: Actor, entity: string): boolean {
  if (!isExecutiveUser(user) || !user) return false;
  const actorEntity = (user as { entity?: string }).entity;
  const role = (user as { role?: string }).role;
  return role === 'SUPREME_ADMIN' || !actorEntity || actorEntity === 'ALL' || actorEntity === entity;
}

function stampOf(by: string, byUid: string, note: string, now?: string): Gate<BoardQualityStamp> {
  if (!byUid) return fail('Phiên đăng nhập không hợp lệ.');
  const text = note.trim();
  if (text.length > 2000) return fail('Ý kiến tối đa 2000 ký tự.');
  return { ok: true, value: { by: (by || 'Ban Tổng Giám đốc').slice(0, 120), byUid, at: now || new Date().toISOString(), note: text } };
}

/** Bước VI: mẫu đã QA/KCS đạt và chưa có duyệt chất lượng của Ban TGĐ. */
export function approveSampleQuality(
  current: OrderAcceptance,
  by: string,
  byUid: string,
  note: string,
  now?: string
): Gate<OrderAcceptance> {
  if (current.sampleStatus !== 'QA_PASS') return fail('Ban TGĐ duyệt chất lượng mẫu sau khi QA/KCS ghi mẫu đạt.');
  if (current.boardQuality) return fail('Mẫu đã được Ban TGĐ duyệt chất lượng.');
  const stamp = stampOf(by, byUid, note, now);
  if (!stamp.ok) return stamp;
  return { ok: true, value: { ...current, boardQuality: stamp.value, updatedAt: stamp.value.at, updatedByUid: byUid } };
}

/** Bước VII: lô có số lượng đạt, chưa giữ cho lô hàng, chưa có duyệt chất lượng của Ban TGĐ. */
export function approveLotQuality(lot: OrderLot, by: string, byUid: string, note: string, now?: string): Gate<OrderLot> {
  if (lot.quantityAccepted <= 0) return fail('Chỉ duyệt chất lượng lô có số lượng đạt.');
  if (lot.linkedShipmentId) return fail('Lô đã giữ cho lô hàng.');
  if (lot.boardQuality) return fail('Lô đã được Ban TGĐ duyệt chất lượng.');
  const stamp = stampOf(by, byUid, note, now);
  if (!stamp.ok) return stamp;
  return { ok: true, value: { ...lot, boardQuality: stamp.value, updatedAt: stamp.value.at, updatedByUid: byUid } };
}
