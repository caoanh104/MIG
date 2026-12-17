/**
 * Lưu đồ V10.03 bước II: tệp báo giá của nhà cung cấp (báo giá đầu vào) gắn với cơ hội erp_leads/{leadId}.
 * Quyết định cấp URL ký sẵn v4 (10 phút) để tải lên / mở tệp squote/{entity}/{leadId}/{leaf}
 * trên bucket mig-enterprise-support. Storage rules chặn đọc/ghi trực tiếp đường dẫn này (khối cuối);
 * mọi lần tải lên và mở đều qua hàm grantSupplierQuoteFile. Logic thuần, có test.
 *
 * Ai được dùng: nhân sự nội bộ đang làm việc, cùng pháp nhân với cơ hội (hoặc toàn tập đoàn, Ban TGĐ,
 * quản trị) — cùng nhóm đọc/ghi được cơ hội trong firestore.rules (mayRead / isInternalStaff).
 * Mở tệp: đường dẫn phải nằm trong inputQuotes[].file.path của chính cơ hội đó.
 */
import { chatFileIssue, normalizeContentType, sanitizeFileName } from './chatFiles';

export const SUPPLIER_QUOTE_TTL_MS = 10 * 60 * 1000;
export const SUPPLIER_QUOTE_MAX_BYTES = 20 * 1024 * 1024;
const ENTITIES = ['MIG', 'MVN', 'MSG'];
const LEAD_ID = /^[A-Za-z0-9_-]{1,128}$/;
const NONCE = /^[a-z0-9]{8,24}$/;

export type SupplierQuoteCode = 'unauthenticated' | 'permission-denied' | 'not-found' | 'invalid-argument';

export interface SupplierQuoteActor {
  accountKind: string;
  status: string;
  role: string;
  departmentCode: string;
  entity: string;
  passwordResetRequired: boolean;
}

export interface SupplierQuoteLead {
  exists: boolean;
  entity: string;
  /** Đường dẫn tệp đã gắn trên inputQuotes của cơ hội. */
  filePaths: string[];
}

export const MISSING_LEAD: SupplierQuoteLead = { exists: false, entity: '', filePaths: [] };

export interface SupplierQuoteGrantInput {
  uid: string;
  emailVerified: boolean;
  lockedClaim: boolean;
  actor: SupplierQuoteActor | null;
  mode: 'upload' | 'download' | '';
  leadId: string;
  /** upload */
  nonce: string;
  name: string;
  size: number;
  contentType: string;
  /** download */
  path: string;
  lead: SupplierQuoteLead;
  nowMs: number;
}

export type SupplierQuoteDecision =
  | { ok: true; mode: 'upload'; path: string; contentType: string; size: number; expiresAt: number }
  | { ok: true; mode: 'download'; path: string; name: string; expiresAt: number }
  | { ok: false; code: SupplierQuoteCode; message: string };

function deny(code: SupplierQuoteCode, message: string): SupplierQuoteDecision {
  return { ok: false, code, message };
}

export function isActiveStaff(actor: SupplierQuoteActor | null): actor is SupplierQuoteActor {
  if (!actor) return false;
  if (actor.accountKind !== '' && actor.accountKind !== 'STAFF') return false;
  if (actor.status !== 'ACTIVE') return false;
  return !actor.passwordResetRequired;
}

export function canUseLeadFiles(actor: SupplierQuoteActor | null, leadEntity: string): boolean {
  if (!isActiveStaff(actor)) return false;
  if (actor.role === 'SUPREME_ADMIN' || actor.departmentCode === 'BAN_TONG_GIAM_DOC') return true;
  const entity = ENTITIES.includes(leadEntity) ? leadEntity : 'MIG';
  return actor.entity === 'ALL' || (actor.entity || 'MIG') === entity;
}

export function supplierQuotePath(entity: string, leadId: string, nonce: string, name: string): string {
  return `squote/${entity}/${leadId}/${nonce}-${sanitizeFileName(name, 100)}`;
}

export function decideSupplierQuoteGrant(input: SupplierQuoteGrantInput): SupplierQuoteDecision {
  if (!input.uid) return deny('unauthenticated', 'Cần đăng nhập để mở hoặc tải tệp báo giá.');
  if (!input.emailVerified || input.lockedClaim) return deny('permission-denied', 'Tài khoản chưa xác minh email hoặc đang bị khóa.');
  if (!isActiveStaff(input.actor)) return deny('permission-denied', 'Chỉ nhân sự đang làm việc mới dùng được tệp báo giá nhà cung cấp.');
  if (!LEAD_ID.test(input.leadId)) return deny('invalid-argument', 'Mã cơ hội không hợp lệ.');
  if (!input.lead.exists) return deny('not-found', 'Không tìm thấy cơ hội.');
  const entity = ENTITIES.includes(input.lead.entity) ? input.lead.entity : 'MIG';
  if (!canUseLeadFiles(input.actor, entity)) return deny('permission-denied', 'Bạn không thuộc pháp nhân của cơ hội này.');
  const expiresAt = input.nowMs + SUPPLIER_QUOTE_TTL_MS;
  const prefix = `squote/${entity}/${input.leadId}/`;

  if (input.mode === 'download') {
    if (!input.path.startsWith(prefix) || input.path.includes('..') || !input.lead.filePaths.includes(input.path)) {
      return deny('not-found', 'Tệp báo giá không còn gắn với cơ hội này.');
    }
    const leaf = input.path.slice(prefix.length);
    const name = leaf.replace(/^[a-z0-9]{8,24}-/, '');
    return { ok: true, mode: 'download', path: input.path, name, expiresAt };
  }

  if (input.mode !== 'upload') return deny('invalid-argument', 'Yêu cầu không hợp lệ.');
  if (!NONCE.test(input.nonce)) return deny('invalid-argument', 'Mã tệp không hợp lệ.');
  const contentType = normalizeContentType(input.contentType);
  const issue = chatFileIssue(input.name, input.size, contentType);
  if (issue) return deny('invalid-argument', issue);
  if (input.size > SUPPLIER_QUOTE_MAX_BYTES) return deny('invalid-argument', 'Tệp báo giá vượt quá 20 MB.');
  return {
    ok: true,
    mode: 'upload',
    path: supplierQuotePath(entity, input.leadId, input.nonce, input.name),
    contentType,
    size: input.size,
    expiresAt
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Đọc cơ hội Firestore thành SupplierQuoteLead (chỉ lấy đường dẫn tệp hợp lệ). */
export function toSupplierQuoteLead(data: Record<string, unknown> | undefined): SupplierQuoteLead {
  if (!data) return MISSING_LEAD;
  const rows = Array.isArray(data.inputQuotes) ? data.inputQuotes : [];
  const filePaths = rows
    .map((row) => (row && typeof row === 'object' ? (row as Record<string, unknown>).file : null))
    .map((file) => (file && typeof file === 'object' ? text((file as Record<string, unknown>).path) : ''))
    .filter((path) => path !== '');
  return { exists: true, entity: text(data.entity) || 'MIG', filePaths };
}
