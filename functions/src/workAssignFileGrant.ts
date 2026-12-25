/**
 * Cấp quyền tải lên / mở tệp của việc được giao. Logic thuần; hàm grantAssignFile (workAssignCallables.ts) ký URL.
 * Ai mở được: người xem được việc (người giao, người phụ trách, người phối hợp, trưởng phòng của việc, Ban Tổng Giám đốc).
 * Ai tải lên được: những người đó, khi việc chưa hủy.
 */
import type { Caller, Reader } from './attendanceWrite';
import { CHAT_FILE_TTL_MS, normalizeContentType } from './chatFiles';
import { involved, resolveAssignActor, TASK_COLLECTION, type AssignCode } from './workAssign';
import { ASSIGN_FILES_PER_TASK, assignFileIssue, assignFilePath, parseAssignFilePath, taskFiles } from './workAssignFiles';

export type AssignFileDecision =
  | { ok: true; mode: 'upload'; path: string; contentType: string; size: number; expiresAt: number }
  | { ok: true; mode: 'download'; path: string; name: string; contentType: string; expiresAt: number }
  | { ok: false; code: AssignCode; message: string };

const no = (code: AssignCode, message: string): AssignFileDecision => ({ ok: false, code, message });
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

export async function planAssignFile(caller: Caller, raw: unknown, read: Reader, nonce: string, nowMs: number): Promise<AssignFileDecision> {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  if (input.mode !== 'upload' && input.mode !== 'download') return no('invalid-argument', 'Yêu cầu không hợp lệ.');
  if (!caller.emailVerified) return no('permission-denied', 'Email chưa được xác minh.');
  const me = await resolveAssignActor(caller, read, nowMs);
  if (!me) return no('permission-denied', 'Tài khoản không dùng được mục giao việc.');
  const id = text(input.id);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return no('invalid-argument', 'Thiếu mã việc.');
  const t = await read(`${TASK_COLLECTION}/${id}`);
  if (!t) return no('not-found', 'Không tìm thấy việc này.');
  if (t.assigned !== true) return no('failed-precondition', 'Việc này chưa giao chính thức nên chưa đính kèm tệp được.');
  if (!involved(me, t)) return no('permission-denied', 'Việc này không liên quan đến bạn.');
  const files = taskFiles(t.files);
  const expiresAt = nowMs + CHAT_FILE_TTL_MS;

  if (input.mode === 'download') {
    const parsed = parseAssignFilePath(input.path);
    const file = parsed && parsed.taskId === id ? files.find((f) => f.path === input.path) : undefined;
    if (!file) return no('not-found', 'Tệp không còn trong việc này.');
    return { ok: true, mode: 'download', path: file.path, name: file.name, contentType: normalizeContentType(file.contentType), expiresAt };
  }
  if (text(t.cancelledAt)) return no('failed-precondition', 'Việc này đã hủy.');
  if (files.length >= ASSIGN_FILES_PER_TASK) return no('failed-precondition', `Việc này đã có ${ASSIGN_FILES_PER_TASK} tệp, không thêm được nữa.`);
  const name = text(input.name);
  const size = typeof input.size === 'number' ? input.size : Number.NaN;
  const contentType = normalizeContentType(input.contentType);
  const issue = assignFileIssue(name, size, contentType);
  if (issue) return no('invalid-argument', issue);
  return { ok: true, mode: 'upload', path: assignFilePath(id, caller.uid, nonce, name), contentType, size, expiresAt };
}
