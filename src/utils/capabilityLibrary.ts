/**
 * Mục 18: tệp hồ sơ năng lực dùng chung kho Thư viện (erp_library_files), chỉ khác thư mục gốc.
 * Quyền xem, tải lên, thay bản mới giữ nguyên như Thư viện (firestore.rules, storage.rules, grantLibraryFile).
 */
import { normalizeFolder } from './library';

export const CAPABILITY_ROOT = 'Hồ sơ năng lực';

export const CAPABILITY_FOLDERS = [
  `${CAPABILITY_ROOT} / Chứng nhận ISO`,
  `${CAPABILITY_ROOT} / Hợp chuẩn, hợp quy`,
  `${CAPABILITY_ROOT} / Bản quyền phần mềm`,
  `${CAPABILITY_ROOT} / Hồ sơ dự thầu`,
  `${CAPABILITY_ROOT} / Giới thiệu công ty`,
];

/** Thư mục có nằm trong gốc không (kể cả chính gốc). Gốc rỗng = mọi thư mục. */
export function underRoot(folder: string, root: string): boolean {
  if (!root) return true;
  const f = normalizeFolder(folder);
  const r = normalizeFolder(root);
  return f === r || f.startsWith(`${r} / `);
}

/** Báo lỗi khi người dùng gõ thư mục ra ngoài gốc của màn hình đang mở. */
export function rootFolderIssue(folder: string, root: string): string {
  if (!root || underRoot(folder, root)) return '';
  return `Thư mục phải bắt đầu bằng "${normalizeFolder(root)}". Ví dụ: ${normalizeFolder(root)} / Chứng nhận ISO`;
}
