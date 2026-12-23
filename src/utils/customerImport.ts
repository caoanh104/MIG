/**
 * Nhập khách hàng từ Excel. Khách đã có (trùng mã số thuế) thì dòng Excel cập nhật hồ sơ đó:
 * ô để trống giữ giá trị đang lưu, và các phần tệp Excel không mang (người liên hệ, người phụ trách...) giữ nguyên.
 * Hàm thuần.
 */
type Text = string | number | null | undefined;

export interface ImportedContactFields {
  representative: string;
  position: string;
  address: string;
  phone: string;
  email: string;
  bankAccount: string;
}

const clean = (value: Text) => String(value ?? '').trim();

/** Ô trống lấy giá trị đang lưu của khách; khách mới thì lấy giá trị mặc định như trước. */
export function importedContactFields(
  row: Partial<Record<keyof ImportedContactFields, Text>>,
  existing?: Partial<Record<keyof ImportedContactFields, Text>>
): ImportedContactFields {
  const pick = (key: keyof ImportedContactFields, fallback = '') => clean(row[key]) || clean(existing?.[key]) || fallback;
  return {
    representative: pick('representative', 'Đại diện Pháp luật'),
    position: pick('position', 'Giám đốc'),
    address: pick('address', 'Việt Nam'),
    phone: pick('phone'),
    email: pick('email'),
    bankAccount: pick('bankAccount')
  };
}

/** Ô nhóm khách hàng, pháp nhân để trống: khách đã có giữ giá trị đang lưu, khách mới lấy giá trị mặc định. */
export function keepWhenBlank<T>(raw: Text, stored: T | null | undefined, fallback: () => T): T {
  return !clean(raw) && stored !== undefined && stored !== null && (stored as unknown) !== '' ? stored : fallback();
}

/** Hồ sơ ghi lên máy chủ: phần có trong Excel đè lên, phần còn lại của hồ sơ đang có giữ nguyên. */
export function mergeImportedCustomer<T extends { id: string }, E extends { id: string }>(existing: E | undefined, imported: T): E & T {
  return { ...(existing || ({} as E)), ...imported };
}
