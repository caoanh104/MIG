/**
 * Tệp đính kèm của việc được giao (phiếu GY-0024): tệp kết quả, tệp trao đổi.
 * Tệp nằm ở viec/{mã việc}/{uid người tải}/{tên} trên bucket mig-enterprise-support; danh sách tệp nằm trong bản ghi việc.
 * Trình duyệt không đọc/ghi thẳng vào Storage (rules chặn), mọi lần tải lên và mở đều qua URL ký do grantAssignFile cấp.
 * Logic thuần, dùng chung máy chủ và giao diện.
 */
import { CHAT_MAX_FILE_BYTES, chatFileIssue, chatFileLeaf, normalizeContentType } from './chatFiles';

export const ASSIGN_FILE_BYTES = CHAT_MAX_FILE_BYTES;
export const ASSIGN_FILES_PER_SEND = 10;
export const ASSIGN_FILES_PER_TASK = 50;

export interface AssignFile {
  path: string;
  name: string;
  size: number;
  contentType: string;
  at: string;
  by: string;
  byUid: string;
  /** Tải lên lúc: Báo hoàn thành, Cập nhật tiến độ, Trao đổi. */
  act: string;
}

const TASK_ID = /^[A-Za-z0-9_-]{1,128}$/;
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const LEAF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

export function assignFilePath(taskId: string, uid: string, nonce: string, name: string): string {
  return `viec/${taskId}/${uid}/${chatFileLeaf(nonce, name)}`;
}

/** Tách viec/{mã việc}/{uid}/{tên}. Sai dạng trả null. */
export function parseAssignFilePath(path: unknown): { taskId: string; uid: string; leaf: string } | null {
  if (typeof path !== 'string') return null;
  const parts = path.split('/');
  if (parts.length !== 4 || parts[0] !== 'viec') return null;
  const [, taskId, uid, leaf] = parts;
  if (!TASK_ID.test(taskId) || !UID.test(uid) || !LEAF.test(leaf) || leaf.includes('..')) return null;
  return { taskId, uid, leaf };
}

/** Lý do không nhận tệp, hoặc '' nếu nhận được. */
export function assignFileIssue(name: string, size: number, contentType: string): string {
  return chatFileIssue(name, size, normalizeContentType(contentType)) || '';
}

/** Danh sách tệp đã lưu trong bản ghi việc; bỏ phần tử hỏng. */
export function taskFiles(raw: unknown): AssignFile[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((f): f is AssignFile => !!f && typeof f === 'object' && !!parseAssignFilePath((f as AssignFile).path)).map((f) => ({
    path: f.path,
    name: typeof f.name === 'string' && f.name ? f.name : 'Tệp',
    size: typeof f.size === 'number' ? f.size : 0,
    contentType: typeof f.contentType === 'string' ? f.contentType : '',
    at: typeof f.at === 'string' ? f.at : '',
    by: typeof f.by === 'string' ? f.by : '',
    byUid: typeof f.byUid === 'string' ? f.byUid : '',
    act: typeof f.act === 'string' ? f.act : '',
  }));
}

export interface IncomingFile { path: string; name: string }

/**
 * Tệp người dùng gửi kèm một thao tác: đúng thư mục của việc này và của chính người gọi.
 * Trả về chuỗi báo lỗi nếu có tệp sai. Dung lượng, loại tệp lấy từ Storage chứ không lấy theo lời trình duyệt.
 */
export function readIncomingFiles(raw: unknown, taskId: string, uids: readonly string[]): IncomingFile[] | string {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return 'Danh sách tệp không hợp lệ.';
  if (raw.length > ASSIGN_FILES_PER_SEND) return `Mỗi lần gửi tối đa ${ASSIGN_FILES_PER_SEND} tệp.`;
  const out = new Map<string, IncomingFile>();
  for (const f of raw) {
    const path = f && typeof f === 'object' ? (f as Record<string, unknown>).path : undefined;
    const name = f && typeof f === 'object' ? (f as Record<string, unknown>).name : undefined;
    const parsed = parseAssignFilePath(path);
    if (!parsed || parsed.taskId !== taskId || !uids.includes(parsed.uid)) return 'Tệp đính kèm không thuộc việc này. Chọn lại tệp.';
    out.set(path as string, { path: path as string, name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 255) : parsed.leaf });
  }
  return [...out.values()];
}
