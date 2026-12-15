import type { ERPUserAccount } from '../types/erp';
import { generateTempPassword } from '../../functions/src/policy';

/** Kết quả cấp mật khẩu tạm cho một nhân sự khi bàn giao tài khoản. */
export interface HandoverRow {
  account: ERPUserAccount;
  status: 'RESET' | 'CREATED' | 'FAILED';
  temporaryPassword?: string;
  note?: string;
}

/** Tài khoản được đưa vào đợt bàn giao: nhân sự đang hoạt động, không phải quản trị viên, không phải chính mình. */
export function handoverEligible(account: ERPUserAccount, currentUserId?: string): boolean {
  if (!account.email || !account.email.includes('@')) return false;
  if (account.accountKind === 'CUSTOMER') return false;
  if (account.role === 'SUPREME_ADMIN') return false;
  if ((account.status || 'ACTIVE') !== 'ACTIVE') return false;
  if (currentUserId && account.id === currentUserId) return false;
  return true;
}

/** Mỗi email chỉ lấy một hồ sơ, sắp theo phòng rồi theo tên. */
export function handoverCandidates(accounts: ERPUserAccount[], currentUserId?: string): ERPUserAccount[] {
  const seen = new Set<string>();
  return accounts
    .filter((account) => handoverEligible(account, currentUserId))
    .filter((account) => {
      const key = account.email.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        (a.departmentName || '').localeCompare(b.departmentName || '', 'vi') ||
        (a.fullName || '').localeCompare(b.fullName || '', 'vi')
    );
}

/** Lỗi "chưa có tài khoản đăng nhập": hồ sơ có nhưng chưa từng được tạo đăng nhập. */
export function isMissingLogin(error: unknown): boolean {
  const code = String((error as { code?: string })?.code || '');
  const message = String((error as { message?: string })?.message || '');
  return code.endsWith('not-found') && /Chưa có tài khoản MIG/i.test(message);
}

/** Lời nhắn lỗi gọn cho cột ghi chú trong file. */
export function handoverErrorNote(error: unknown): string {
  const message = String((error as { message?: string })?.message || 'Không cấp được mật khẩu tạm.');
  return message.replace(/^Firebase:\s*/i, '').slice(0, 200);
}

const FORMULA_START = /^[=+\-@]/;

/**
 * Mật khẩu tạm cho file bàn giao. Đúng luật của dịch vụ tài khoản, và không bắt đầu bằng ký tự
 * Excel hiểu là công thức, để người nhận chép từ file ra là đúng.
 */
export function handoverTempPassword(randomInt: (max: number) => number): string {
  let password = generateTempPassword(randomInt);
  for (let i = 0; i < password.length && FORMULA_START.test(password); i += 1) {
    password = password.slice(1) + password[0];
  }
  return password;
}

/** Số ngẫu nhiên an toàn từ trình duyệt hoặc Node. */
export function cryptoRandomInt(max: number): number {
  const buffer = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let value = 0;
  do {
    globalThis.crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return value % max;
}

const STATUS_LABEL: Record<HandoverRow['status'], string> = {
  RESET: 'Đã cấp mật khẩu tạm',
  CREATED: 'Đã tạo đăng nhập và cấp mật khẩu tạm',
  FAILED: 'Chưa cấp được'
};

/** Bảng Excel để quản trị viên giao mật khẩu tạm cho từng người. Mật khẩu ghi đúng ký tự, không thoát CSV. */
export function handoverSheetRows(rows: HandoverRow[], loginUrl: string, issuedAt: string): Array<Array<string | number>> {
  const header = ['STT', 'Họ và tên', 'Email đăng nhập', 'Mật khẩu tạm', 'Phòng', 'Chức danh', 'Kết quả', 'Ghi chú'];
  return [
    [`DANH SÁCH BÀN GIAO TÀI KHOẢN MIG, cấp lúc ${issuedAt}`],
    [
      `Đăng nhập tại ${loginUrl}: bấm "Đăng nhập", chọn "Email & Mật Khẩu". Lần đầu đăng nhập hệ thống bắt đổi mật khẩu riêng. Giao xong thì xóa file này.`
    ],
    [],
    header,
    ...rows.map((row, index) => [
      index + 1,
      row.account.fullName,
      row.account.email,
      row.temporaryPassword || '',
      row.account.departmentName,
      row.account.title,
      STATUS_LABEL[row.status],
      row.note || ''
    ])
  ];
}
