/** Giá trị ô chọn khi người dùng tự điền tên, không lấy hồ sơ trong danh bạ. */
export const OTHER_LEAD_CUSTOMER_ID = '__OTHER__';

export const LEAD_CUSTOMER_MISSING_ERROR =
  'Chọn khách hàng / đối tác, hoặc chọn “Khác (điền tên khách hàng)…” và nhập tên.';

export const LEAD_CUSTOMER_OTHER_EMPTY_ERROR = 'Nhập tên khách hàng / đối tác trước khi lưu.';

export type LeadCustomerOption = {
  id: string;
  name: string;
  entity?: string;
  representative?: string;
  phone?: string;
};

export type ResolvedLeadCustomer =
  | {
      ok: true;
      customerId: string;
      customerName: string;
      contactPerson: string;
      phone: string;
    }
  | { ok: false; error: string };

/** Danh sách trong ô chọn cơ hội: theo pháp nhân đang xem, không theo ô tìm kiếm của trang. */
export function customersForLeadSelect<T extends { entity?: string }>(
  customers: T[],
  selectedEntity: string
): T[] {
  return customers.filter((customer) => selectedEntity === 'ALL' || customer.entity === selectedEntity);
}

export function leadEntityLabel(entity: string): string {
  if (entity === 'MVN') return 'Meritronics Việt Nam';
  if (entity === 'MSG') return 'Meritronics Sài Gòn';
  if (entity === 'ALL') return 'Toàn Tập Đoàn';
  return 'MIG JSC';
}

/**
 * Khách gắn vào cơ hội mới.
 * Không bao giờ lấy customers[0] khi chưa chọn hoặc mã không còn trong pháp nhân đang xem.
 */
export function resolveLeadCustomer(input: {
  customers: LeadCustomerOption[];
  selectedEntity: string;
  leadCustomerId: string;
  leadCustomerNameOther: string;
}): ResolvedLeadCustomer {
  if (input.leadCustomerId === OTHER_LEAD_CUSTOMER_ID) {
    const customerName = input.leadCustomerNameOther.trim();
    if (!customerName) return { ok: false, error: LEAD_CUSTOMER_OTHER_EMPTY_ERROR };
    return { ok: true, customerId: '', customerName, contactPerson: '', phone: '' };
  }
  const chosen = customersForLeadSelect(input.customers, input.selectedEntity).find(
    (customer) => customer.id === input.leadCustomerId
  );
  if (!chosen || !input.leadCustomerId) {
    return { ok: false, error: LEAD_CUSTOMER_MISSING_ERROR };
  }
  return {
    ok: true,
    customerId: chosen.id,
    customerName: chosen.name,
    contactPerson: chosen.representative || '',
    phone: chosen.phone || ''
  };
}

/** Giữ “Khác” khi đổi pháp nhân. Mã hồ sơ không còn trong danh sách thì về chỗ trống. */
export function nextLeadCustomerId(
  customers: Array<{ id: string; entity?: string }>,
  selectedEntity: string,
  leadCustomerId: string
): string {
  if (leadCustomerId === OTHER_LEAD_CUSTOMER_ID) return leadCustomerId;
  const stillListed = customersForLeadSelect(customers, selectedEntity).some(
    (customer) => customer.id === leadCustomerId
  );
  return stillListed ? leadCustomerId : '';
}
