import type { CustomerAssignmentLog, CustomerPointOfContact, ERPCustomer } from '../types/erp';

export const UNASSIGNED_ASSIGNEE_LABEL = 'Chưa gán';

export const CUSTOMER_CATEGORIES: ERPCustomer['category'][] = [
  'Cơ quan Nhà nước / An ninh',
  'Tập đoàn Viễn thông / Điện lực',
  'Doanh nghiệp B2B Nội địa',
  'Cá nhân',
  'Đối tác Quốc tế (FDI / Xuất khẩu)'
];

export interface CustomerProfileEditInput {
  name: string;
  taxId: string;
  address: string;
  representative: string;
  position: string;
  phone: string;
  email: string;
  bankAccount: string;
  category: ERPCustomer['category'];
  industry: string;
  leadSource: string;
  assignedTo: string;
  pointOfContact: CustomerPointOfContact;
  pmFullName: string;
  pmEmail: string;
}

export interface CustomerProfileEditMeta {
  updatedAt: string;
  updatedBy: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Cùng cách nhập Excel: MST trùng (không phân biệt hoa thường) thuộc hồ sơ khác.
 * Hồ sơ đang sửa được giữ nguyên MST của chính nó.
 */
export function otherCustomerWithTaxId<T extends { id: string; taxId?: string }>(
  customers: readonly T[],
  taxId: string,
  exceptId: string
): T | undefined {
  const key = taxId.trim().toLowerCase();
  if (!key) return undefined;
  return customers.find(
    (item) => item.id !== exceptId && (item.taxId || '').trim().toLowerCase() === key
  );
}

/** Định dạng email công ty. Không kiểm tra tên miền. */
export function isCompanyEmail(value: string): boolean {
  const email = value.trim();
  if (!email || email.length > 200) return false;
  if (/\s/.test(email)) return false;
  const at = email.indexOf('@');
  if (at <= 0 || email.indexOf('@', at + 1) !== -1) return false;
  const domain = email.slice(at + 1);
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return false;
  }
  return EMAIL_RE.test(email);
}

export function customerAssigneeLabel(assignedTo?: string | null): string {
  const value = (assignedTo ?? '').trim();
  return value || UNASSIGNED_ASSIGNEE_LABEL;
}

/** Giá trị hiển thị. Chuỗi rỗng khi chưa có — không thay bằng dữ liệu mẫu. */
export function customerPlainField(value?: string | null): string {
  return (value ?? '').trim();
}

/**
 * Lịch sử bàn giao ghi fromAssignee/toAssignee, một số chỗ đọc fromPerson/toPerson.
 * Đọc cả hai. Thiếu cả hai thì hiện "Chưa gán".
 */
export function assignmentHistoryParty(
  entry: Pick<CustomerAssignmentLog, 'fromPerson' | 'toPerson' | 'fromAssignee' | 'toAssignee'>,
  side: 'from' | 'to'
): string {
  const raw =
    side === 'from' ? entry.fromPerson || entry.fromAssignee : entry.toPerson || entry.toAssignee;
  return (raw ?? '').trim() || UNASSIGNED_ASSIGNEE_LABEL;
}

export function customerPointOfContactSummary(
  customer: Pick<ERPCustomer, 'pointOfContact' | 'pmContact' | 'assignedTo'>
): string {
  const pmName = customer.pmContact?.fullName?.trim() || '';
  const pmEmail = customer.pmContact?.email?.trim() || '';
  if (customer.pointOfContact === 'PM' && pmName) {
    return pmEmail ? `PM: ${pmName} (${pmEmail})` : `PM: ${pmName}`;
  }
  return `Người phụ trách: ${customerAssigneeLabel(customer.assignedTo)}`;
}

export function applyCustomerProfileEdit(
  current: ERPCustomer,
  input: CustomerProfileEditInput,
  meta: CustomerProfileEditMeta
): { ok: true; customer: ERPCustomer } | { ok: false; message: string } {
  const name = input.name.trim();
  const taxId = input.taxId.trim();
  const address = input.address.trim();
  const representative = input.representative.trim();
  const position = input.position.trim();
  const phone = input.phone.trim();
  const email = input.email.trim();
  const bankAccount = input.bankAccount.trim();
  const industry = input.industry.trim();
  const leadSource = input.leadSource.trim();
  const assignedTo = input.assignedTo.trim();
  const pmFullName = input.pmFullName.trim();
  const pmEmail = input.pmEmail.trim();

  if (!name) return { ok: false, message: 'Nhập tên pháp nhân khách hàng.' };
  if (name.length > 300) return { ok: false, message: 'Tên khách hàng tối đa 300 ký tự.' };
  if (!taxId) return { ok: false, message: 'Nhập mã số thuế.' };
  if (taxId.length > 64) return { ok: false, message: 'Mã số thuế tối đa 64 ký tự.' };
  if (!address) return { ok: false, message: 'Nhập địa chỉ trụ sở.' };
  if (address.length > 500) return { ok: false, message: 'Địa chỉ tối đa 500 ký tự.' };
  if (!representative) return { ok: false, message: 'Nhập người đại diện pháp luật.' };
  if (representative.length > 200) return { ok: false, message: 'Tên người đại diện tối đa 200 ký tự.' };
  if (!position) return { ok: false, message: 'Nhập chức vụ người đại diện.' };
  if (position.length > 120) return { ok: false, message: 'Chức vụ tối đa 120 ký tự.' };
  if (phone.length > 40) return { ok: false, message: 'Số điện thoại tối đa 40 ký tự.' };
  if (email && !isCompanyEmail(email)) return { ok: false, message: 'Email khách hàng không đúng định dạng.' };
  if (bankAccount.length > 200) return { ok: false, message: 'Tài khoản ngân hàng tối đa 200 ký tự.' };
  if (industry.length > 200) return { ok: false, message: 'Ngành nghề tối đa 200 ký tự.' };
  if (leadSource.length > 200) return { ok: false, message: 'Nguồn khách tối đa 200 ký tự.' };
  if (assignedTo.length > 200) return { ok: false, message: 'Tên người phụ trách tối đa 200 ký tự.' };
  if (!CUSTOMER_CATEGORIES.includes(input.category)) {
    return { ok: false, message: 'Nhóm khách hàng không hợp lệ.' };
  }

  let pointOfContact: CustomerPointOfContact = 'ASSIGNEE';
  let pmContact: ERPCustomer['pmContact'] = null;
  if (input.pointOfContact === 'PM') {
    if (!pmFullName) return { ok: false, message: 'Nhập họ và tên đầu mối PM.' };
    if (pmFullName.length > 200) return { ok: false, message: 'Họ tên đầu mối PM tối đa 200 ký tự.' };
    if (!pmEmail) return { ok: false, message: 'Nhập email công ty của đầu mối PM.' };
    if (!isCompanyEmail(pmEmail)) {
      return { ok: false, message: 'Email công ty của đầu mối PM không đúng định dạng.' };
    }
    pointOfContact = 'PM';
    pmContact = { fullName: pmFullName, email: pmEmail };
  }

  const updatedBy = meta.updatedBy.trim();
  return {
    ok: true,
    customer: {
      ...current,
      id: current.id,
      code: current.code,
      entity: current.entity,
      name,
      taxId,
      address,
      representative,
      position,
      phone,
      email,
      bankAccount,
      category: input.category,
      industry,
      leadSource,
      assignedTo,
      pointOfContact,
      pmContact,
      updatedAt: meta.updatedAt,
      updatedBy: updatedBy || undefined
    }
  };
}
