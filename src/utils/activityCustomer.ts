/**
 * Chọn khách hàng cho form hoạt động bán hàng.
 * Chỉ nhận khách đang có trong danh sách đã lọc theo pháp nhân đang xem.
 */

export const ACTIVITY_CUSTOMER_REQUIRED_TOAST =
  'Chọn khách hàng / đơn vị làm việc trước khi lưu.';

const OPERATING_ENTITY_LABELS: Record<string, string> = {
  ALL: 'Toàn Tập Đoàn (ALL)',
  MIG: 'MIG JSC',
  MVN: 'Meritronics Việt Nam',
  MSG: 'Meritronics Sài Gòn'
};

/** Tên pháp nhân trên bộ chọn ở đầu màn hình. */
export function operatingEntityLabel(entity: string): string {
  return OPERATING_ENTITY_LABELS[entity] ?? entity;
}

export function emptyEntityCustomerNote(entity: string): string {
  const name = operatingEntityLabel(entity);
  return `Pháp nhân ${name} chưa có hồ sơ khách hàng nào. Thêm khách hàng ở mục “1. Khách Hàng & Khách Tiềm Năng” trước, hoặc chọn đúng pháp nhân ở góc trên màn hình.`;
}

export function pickActivityCustomer<T extends { id: string }>(
  entCustomers: readonly T[],
  customerId: string
): T | null {
  const id = customerId.trim();
  if (!id) return null;
  return entCustomers.find((customer) => customer.id === id) ?? null;
}
