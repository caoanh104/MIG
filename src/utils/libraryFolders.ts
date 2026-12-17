/**
 * Văn thư & Lưu trữ: sắp xếp thư mục của thư viện tài liệu (erp_library_files).
 * Thư mục chỉ là trường `folder` trên từng tài liệu, phân cấp bằng " / ".
 * - Chuyển một tài liệu sang thư mục khác: đổi trường folder của tài liệu đó.
 * - Đổi tên thư mục (kể cả đổi đường dẫn): đổi folder của mọi tài liệu trong nhánh, giữ phần thư mục con.
 * - Phát hiện thư mục gần giống (khác hoa/thường, dấu, khoảng trắng) để không gõ nhầm thành thư mục mới.
 * Quyền thật nằm ở firestore.rules (libWriter); ở đây chỉ kiểm tra trước để không làm nửa chừng.
 */
import { normalizeFolder, type LibraryFile } from './library';
import { rootFolderIssue } from './capabilityLibrary';

export const FOLDER_MAX_DEPTH = 5;
export const FOLDER_MAX_LENGTH = 200;
/** Số tài liệu mỗi lô ghi (Firestore cho tối đa 500 thao tác một lô). */
export const FOLDER_BATCH_SIZE = 200;

type FolderFile = Pick<LibraryFile, 'id' | 'title' | 'folder'>;

/** Tách đường dẫn thành các cấp, đã bỏ khoảng trắng thừa, KHÔNG cắt bớt cấp. */
export function folderParts(input: string): string[] {
  return String(input || '')
    .split('/')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Khóa so sánh lỏng: không phân biệt hoa/thường, dấu tiếng Việt, khoảng trắng. */
export function folderKey(input: string): string {
  return folderParts(input)
    .map((part) => part
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase())
    .join('/');
}

/** Lỗi của đường dẫn thư mục người dùng gõ. Rỗng = hợp lệ. */
export function folderInputIssue(input: string): string {
  const parts = folderParts(input);
  if (!parts.length) return 'Chọn hoặc gõ thư mục.';
  if (parts.length > FOLDER_MAX_DEPTH) return `Thư mục chỉ được tối đa ${FOLDER_MAX_DEPTH} cấp.`;
  if (parts.join(' / ').length > FOLDER_MAX_LENGTH) return `Đường dẫn thư mục dài quá ${FOLDER_MAX_LENGTH} ký tự.`;
  return '';
}

export interface FolderLookalike {
  /** Phần người dùng gõ (đến cấp bị trùng gần giống). */
  typed: string;
  /** Thư mục đã có, viết khác một chút. */
  existing: string;
}

/**
 * So đường dẫn gõ vào với các thư mục đã có, từng cấp một.
 * Cấp nào khớp khóa lỏng với thư mục có sẵn nhưng viết khác thì đề xuất dùng cách viết có sẵn.
 * Trả về đường dẫn đề xuất (đã thay) và danh sách chỗ gần giống. Không gần giống = danh sách rỗng.
 */
export function findLookalikeFolder(input: string, existing: string[]): { suggestion: string; lookalikes: FolderLookalike[] } {
  const parts = folderParts(input);
  const known = new Set<string>();
  for (const raw of existing) {
    const p = folderParts(raw);
    for (let i = 1; i <= p.length; i += 1) known.add(p.slice(0, i).join(' / '));
  }
  const byKey = new Map<string, string>();
  for (const path of Array.from(known).sort((a, b) => a.localeCompare(b, 'vi'))) {
    const key = folderKey(path);
    if (!byKey.has(key)) byKey.set(key, path);
  }
  const fixed: string[] = [];
  const lookalikes: FolderLookalike[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const typed = [...fixed, parts[i]].join(' / ');
    if (known.has(typed)) {
      fixed.push(parts[i]);
      continue;
    }
    const hit = byKey.get(folderKey(typed));
    if (hit) {
      lookalikes.push({ typed, existing: hit });
      fixed.splice(0, fixed.length, ...folderParts(hit));
    } else {
      fixed.push(parts[i]);
    }
  }
  return { suggestion: fixed.join(' / '), lookalikes };
}

/** Lỗi khi chuyển một tài liệu sang thư mục khác. Rỗng = được chuyển. */
export function moveFileIssue(file: FolderFile, target: string, root = ''): string {
  const issue = folderInputIssue(target) || rootFolderIssue(target, root);
  if (issue) return issue;
  if (normalizeFolder(target) === normalizeFolder(file.folder)) return 'Tài liệu đã nằm trong thư mục này.';
  return '';
}

export interface FolderChange {
  id: string;
  title: string;
  from: string;
  to: string;
}

export interface FolderBlocked {
  id: string;
  title: string;
  reason: string;
}

export interface FolderRenamePlan {
  from: string;
  to: string;
  /** Lỗi chung: có lỗi thì không ghi gì. */
  issue: string;
  changes: FolderChange[];
  /** Tài liệu trong nhánh không chuyển được (thiếu quyền, quá sâu...). Có thì không ghi gì. */
  blocked: FolderBlocked[];
  /** Thư mục đích đã có tài liệu khác (ngoài nhánh đang đổi): tài liệu sẽ được gộp vào đó. */
  mergesInto: boolean;
}

/** Tài liệu có nằm trong nhánh thư mục (chính nó hoặc thư mục con) không, so sau khi chuẩn hóa. */
export function inFolderBranch(folder: string, branch: string): boolean {
  const f = normalizeFolder(folder);
  const b = normalizeFolder(branch);
  return !!b && (f === b || f.startsWith(`${b} / `));
}

/**
 * Lập kế hoạch đổi tên / đổi đường dẫn một thư mục: mọi tài liệu có folder bằng hoặc bắt đầu bằng
 * đường dẫn cũ được đổi sang đường dẫn mới, giữ nguyên phần thư mục con phía sau.
 * Chỉ ghi khi KHÔNG có tài liệu nào bị chặn (không làm nửa chừng).
 */
export function planFolderRename<F extends FolderFile>(
  files: F[],
  fromRaw: string,
  toRaw: string,
  canWrite: (file: F) => boolean,
  root = '',
): FolderRenamePlan {
  const from = normalizeFolder(fromRaw);
  const to = folderParts(toRaw).join(' / ');
  const plan: FolderRenamePlan = { from, to, issue: '', changes: [], blocked: [], mergesInto: false };
  if (!from) return { ...plan, issue: 'Chọn thư mục cần đổi tên.' };
  const inputIssue = folderInputIssue(toRaw);
  if (inputIssue) return { ...plan, issue: inputIssue };
  if (to === from) return { ...plan, issue: 'Tên mới giống hệt tên cũ.' };
  if (root && from === normalizeFolder(root)) {
    return { ...plan, issue: `Không đổi tên thư mục gốc "${normalizeFolder(root)}" ở màn hình này.` };
  }
  const rootIssue = rootFolderIssue(to, root);
  if (rootIssue) return { ...plan, issue: rootIssue };

  for (const file of files) {
    if (!inFolderBranch(file.folder, from)) continue;
    const current = normalizeFolder(file.folder);
    const next = `${to}${current.slice(from.length)}`;
    const parts = folderParts(next);
    if (!canWrite(file)) {
      plan.blocked.push({ id: file.id, title: file.title, reason: 'Bạn không có quyền sửa tài liệu này.' });
    } else if (parts.length > FOLDER_MAX_DEPTH) {
      plan.blocked.push({ id: file.id, title: file.title, reason: `Sau khi đổi sẽ sâu quá ${FOLDER_MAX_DEPTH} cấp (${next}).` });
    } else if (next.length > FOLDER_MAX_LENGTH) {
      plan.blocked.push({ id: file.id, title: file.title, reason: `Sau khi đổi đường dẫn dài quá ${FOLDER_MAX_LENGTH} ký tự.` });
    } else {
      plan.changes.push({ id: file.id, title: file.title, from: file.folder, to: next });
    }
  }
  plan.mergesInto = files.some((f) => !inFolderBranch(f.folder, from) && inFolderBranch(f.folder, to));
  if (!plan.changes.length && !plan.blocked.length) {
    return { ...plan, issue: 'Thư mục này chưa có tài liệu nào bạn xem được nên không có gì để đổi. Thư mục chỉ thật sự có khi chứa tài liệu.' };
  }
  if (plan.blocked.length) {
    return { ...plan, issue: `Có ${plan.blocked.length} tài liệu trong thư mục không chuyển được. Chưa đổi gì; nhờ Văn thư (Hành chính - Nhân sự) hoặc Ban TGĐ làm, hoặc chuyển riêng các tài liệu đó trước.` };
  }
  return plan;
}

/** Chia danh sách thành các lô để ghi. */
export function chunkChanges<T>(items: T[], size = FOLDER_BATCH_SIZE): T[][] {
  const n = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

/** Câu báo kết quả sau khi ghi theo lô. */
export function renameResultMessage(done: number, failedTitles: string[]): string {
  if (!failedTitles.length) return `Đã chuyển ${done} tài liệu sang thư mục mới.`;
  const list = failedTitles.slice(0, 10).map((t) => `"${t}"`).join(', ');
  const more = failedTitles.length > 10 ? ` và ${failedTitles.length - 10} tài liệu khác` : '';
  return `Đã chuyển ${done} tài liệu. Còn ${failedTitles.length} tài liệu CHƯA chuyển (vẫn ở thư mục cũ): ${list}${more}. Bấm đổi tên lại để chuyển nốt.`;
}
