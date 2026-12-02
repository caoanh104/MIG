import type { DigitalSignatureInfo, ERPContract } from '../types/erp';

/** Câu hiển thị khi hợp đồng đã có xác nhận ký số và không còn được sửa. */
export const CONTRACT_SIGNED_LOCK_NOTE = 'Hợp đồng đã ký số, không thể chỉnh sửa';

/**
 * Trạng thái mà firestore.rules `contractIsExecuted` coi là hợp đồng đã thực hiện.
 * `active` thường (chữ thường) không nằm trong danh sách này.
 */
const EXECUTED_STATUS = new Set(['SIGNED', 'signed', 'ACTIVE', 'completed']);

export type ContractSignSignals = {
  status?: string;
  quoteId?: string;
  convertedFromQuoteId?: string;
  partyASignature?: Pick<DigitalSignatureInfo, 'signed' | 'hasRedSeal' | 'signatureDataUrl'> | null;
  partyBSignature?: Pick<DigitalSignatureInfo, 'signed' | 'hasRedSeal' | 'signatureDataUrl'> | null;
};

function sideConfirmed(
  sig?: ContractSignSignals['partyASignature']
): boolean {
  if (!sig) return false;
  return sig.signed === true || sig.hasRedSeal === true || Boolean(sig.signatureDataUrl);
}

/**
 * Khóa sửa khi đã có xác nhận ký số, cùng tín hiệu với rules `contractValueLocked`
 * (`contractIsExecuted`: trạng thái SIGNED/signed/ACTIVE/completed hoặc Bên B đã ký)
 * và giao diện (ảnh chữ ký, dấu đỏ, một trong hai bên đã ký).
 *
 * Ngoại lệ: hợp đồng vừa chuyển từ báo giá luôn mang chữ ký Bên A của báo giá nhưng
 * ngày ký vẫn phải sửa được cho đến khi hợp đồng được ký / đóng dấu. Rules cũng
 * vẫn cho cập nhật khi mới chỉ có chữ ký Bên A.
 */
export function contractEditLocked(contract: ContractSignSignals): boolean {
  if (EXECUTED_STATUS.has(contract.status || '')) return true;
  if (contract.partyASignature?.hasRedSeal || contract.partyBSignature?.hasRedSeal) return true;
  if (sideConfirmed(contract.partyBSignature)) return true;
  if (!sideConfirmed(contract.partyASignature)) return false;
  const carriedFromQuote = Boolean(contract.quoteId || contract.convertedFromQuoteId);
  return !carriedFromQuote;
}

/** Ngày ký lưu đúng chuỗi vi-VN mà `ERPContract.signDate` đang dùng. Trống thì lấy hôm nay. */
export function contractSignDateValue(input: string, now = new Date()): string {
  const trimmed = input.trim();
  return trimmed || now.toLocaleDateString('vi-VN');
}

/** `d/m/yyyy` hoặc `dd/mm/yyyy` là một ngày dương lịch thật. */
export function isContractSignDate(value: string): boolean {
  const match = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return false;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const DUPLICATE_CONTRACT_CODE_MESSAGE = 'Số hợp đồng đã tồn tại, vui lòng chọn số khác';

/** Số hợp đồng đã thuộc một hồ sơ khác (so sau khi cắt khoảng trắng). */
export function contractCodeTaken(
  contracts: ReadonlyArray<{ id?: string; code?: string }>,
  code: string,
  exceptId?: string
): boolean {
  const next = code.trim();
  if (!next) return false;
  return contracts.some((item) => item.id !== exceptId && (item.code || '').trim() === next);
}

/** Nếu thời hạn mở đầu bằng ngày ký cũ thì đổi đúng phần đầu đó sang ngày ký mới. */
export function contractPeriodForSignDate(period: string, previousSignDate: string, nextSignDate: string): string {
  const previous = previousSignDate.trim();
  const next = nextSignDate.trim();
  if (!previous || previous === next || !period.startsWith(previous)) return period;
  return next + period.slice(previous.length);
}

export type ContractFormCustomer = {
  id: string;
  name: string;
  taxId: string;
  address: string;
  representative: string;
  position: string;
  phone: string;
  email?: string;
  bankAccount?: string;
};

export type ContractFormValues = {
  code: string;
  signDate: string;
  description: string;
  value: number;
  paymentTerms: string;
  customer: ContractFormCustomer;
};

/**
 * Ghi các ô của form tạo/sửa lên hợp đồng đang có. Giữ nguyên chữ ký, trạng thái,
 * tiền đã thu và hồ sơ pháp lý — chỉ đổi những gì form cho sửa.
 */
export function applyContractForm(
  current: ERPContract,
  form: ContractFormValues,
  now = new Date()
): ERPContract {
  const sameCustomer = Boolean(form.customer.id) && form.customer.id === current.customerId;
  const signDate = contractSignDateValue(form.signDate, now);
  const partnerBank =
    form.customer.bankAccount ||
    (sameCustomer ? current.partnerBank : '') ||
    'Tài khoản Ngân hàng Bên A';
  return {
    ...current,
    code: form.code.trim() || current.code,
    signDate,
    period: contractPeriodForSignDate(current.period, current.signDate, signDate),
    customerId: form.customer.id || current.customerId,
    customerEmail: form.customer.email || (sameCustomer ? current.customerEmail : undefined),
    // Đổi khách thì bỏ email cổng của bên cũ. upsertContract gộp viewerEmails sẵn có,
    // nên để nguyên thì khách trước vẫn mở được hợp đồng.
    viewerEmails: sameCustomer ? current.viewerEmails : undefined,
    partnerName: form.customer.name,
    partnerTaxId: form.customer.taxId,
    partnerAddress: form.customer.address,
    partnerRep: form.customer.representative,
    partnerPosition: form.customer.position,
    partnerPhone: form.customer.phone,
    partnerBank,
    description: form.description,
    value: Number(form.value) || 0,
    paymentTerms: form.paymentTerms,
    updatedAt: now.toISOString()
  };
}
