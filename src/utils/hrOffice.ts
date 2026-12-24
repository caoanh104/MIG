/**
 * Tuyển dụng, quyết định nhân sự, đào tạo và KPI.
 * Collection erp_hr_office. kind và status là mã ngắn để rules gọn.
 * Mức lương chỉ nằm ở kind PAY (body đúng một khóa amount).
 */
import { buildApprovalRequest } from './approvals';
import { escapeHtmlStrict, getCompanyProfile } from '../config/company';
import type { ERPApprovalRequest, ERPEmployee } from '../types/erp';

export const HR_COLLECTION = 'erp_hr_office';
export const HR_MODULE = '25_TUYEN_DUNG_KPI';

export const HR_KINDS = ['REQ', 'CAN', 'INT', 'DEC', 'PAY', 'CAS', 'PLN', 'CRS', 'ENR', 'ONB', 'SET', 'REV'] as const;
export type HrKind = (typeof HR_KINDS)[number];
export type HrEntity = 'MIG' | 'MVN' | 'MSG';

const EMPTY_OWNER: ReadonlySet<HrKind> = new Set(['CAN', 'INT', 'PAY', 'CRS']);
const OFFICE_KINDS = ['REQ', 'CAN', 'INT', 'DEC', 'CAS', 'PLN', 'CRS', 'ENR', 'ONB', 'SET', 'REV'] as const;
const OWN_KINDS = ['REQ', 'ENR', 'ONB', 'REV', 'PLN', 'SET'] as const;
const DEC_BODY = ['title', 'note', 'code', 'seq', 'year', 'decisionType', 'employeeName', 'employeeEmail', 'employeeRecordId', 'fromDept', 'toDept', 'fromTitle', 'toTitle', 'effectiveDate', 'hasPay'] as const;
const SALARY_TEXT = /[0-9]{5,}/;
const TEXT_KEYS = ['note', 'title', 'conclusion', 'minutes', 'comment', 'reason', 'description'] as const;
const VIEWER_KINDS: ReadonlySet<HrKind> = new Set(['CAN', 'INT', 'CRS', 'REQ', 'REV']);
const BANNED_BODY = ['amount', 'salary', 'salaryAmount', 'luong'];

export interface HrDoc {
  id: string;
  kind: HrKind;
  entity: HrEntity;
  status: string;
  dept: string;
  owner: string;
  viewers: string[];
  body: Record<string, unknown>;
  by: string;
  at: string;
  up: string;
  ref?: string;
}

export interface HrActor {
  id?: string;
  role?: string;
  departmentCode?: string;
  entity?: string;
  status?: string;
  accountKind?: string;
}

export interface HrQuery {
  equals: Array<{ field: string; value: string | boolean }>;
  arrayContains?: { field: string; value: string };
  kindIn?: readonly string[];
  limit?: number;
}

export interface KpiCriterion {
  id: string;
  name: string;
  weight: number;
  target: string;
}

export interface KpiMark {
  id: string;
  score: number;
}

export const CANDIDATE_STAGES = [
  { id: 'N', label: 'Mới' },
  { id: 'F', label: 'Sàng lọc' },
  { id: 'V', label: 'Phỏng vấn' },
  { id: 'E', label: 'Đề nghị' },
  { id: 'H', label: 'Nhận việc' },
  { id: 'Z', label: 'Loại' }
] as const;

export const DECISION_TYPES = [
  { id: 'TIEP_NHAN', label: 'Tiếp nhận' },
  { id: 'DIEU_CHUYEN', label: 'Điều chuyển' },
  { id: 'BO_NHIEM', label: 'Bổ nhiệm' },
  { id: 'MIEN_NHIEM', label: 'Miễn nhiệm' },
  { id: 'TANG_LUONG', label: 'Tăng lương' },
  { id: 'KHEN_THUONG', label: 'Khen thưởng' },
  { id: 'KY_LUAT', label: 'Kỷ luật' },
  { id: 'CHAM_DUT', label: 'Chấm dứt hợp đồng' }
] as const;

export const ONBOARD_ITEMS = [
  { id: 'noi-quy', label: 'Phổ biến nội quy, an toàn lao động và giờ làm việc' },
  { id: 'phong-ban', label: 'Giới thiệu phòng ban và người hướng dẫn' },
  { id: 'tai-khoan', label: 'Cấp tài khoản làm việc và thư điện tử' },
  { id: 'tai-san', label: 'Lập đề nghị cấp phát tài sản ở Mục 17' },
  { id: 'cong-viec', label: 'Bàn giao công việc và kế hoạch tuần đầu' },
  { id: 'danh-gia', label: 'Hẹn mốc đánh giá hết thời gian hội nhập' }
] as const;

export const KPI_GRADES = ['Xuất sắc', 'Tốt', 'Hoàn thành', 'Chưa hoàn thành'] as const;

const STATUS_LABELS: Record<string, string> = {
  D: 'Nháp',
  P: 'Chờ duyệt',
  A: 'Đã duyệt',
  X: 'Từ chối',
  I: 'Đã ban hành',
  C: 'Đã đóng',
  Y: 'Đang dùng',
  O: 'Đang mở',
  N: 'Mới',
  S: 'Nhân viên tự đánh giá',
  M: 'Quản lý đã đánh giá',
  H: 'Nhận việc',
  F: 'Sàng lọc',
  V: 'Phỏng vấn',
  E: 'Đề nghị',
  Z: 'Loại',
  G: 'Đang diễn ra'
};

export function hrStatusLabel(kind: string, status: string): string {
  if (kind === 'REV' && status === 'H') return 'HC-NS đã xếp loại';
  if (kind === 'ONB' && status === 'N') return 'Hoàn tất';
  if (kind === 'CRS' && status === 'N') return 'Đã xong';
  if (kind === 'ENR' && status === 'N') return 'Đã xong';
  if (kind === 'ENR' && status === 'O') return 'Đã ghi danh';
  if (kind === 'CAN' && status === 'N') return 'Mới';
  if (kind === 'PLN' && status === 'Y') return 'Đang áp dụng';
  if (kind === 'SET' && status === 'Y') return 'Đang dùng';
  if (kind === 'PAY' && status === 'Y') return 'Đang dùng';
  if (kind === 'CRS' && status === 'D') return 'Kế hoạch';
  return STATUS_LABELS[status] || status;
}

export function decisionTypeLabel(type: string): string {
  return DECISION_TYPES.find((item) => item.id === type)?.label || type;
}

export function hrDocId(now = Date.now(), rand = Math.random()): string {
  return `hro-${now.toString(36)}-${Math.floor(rand * 1e9).toString(36)}`.slice(0, 80);
}

export function payDocId(decisionId: string): string {
  return `pay-${decisionId}`.slice(0, 120);
}

export function approvalIdFor(docId: string): string {
  return `apr-hro-${docId}`.slice(0, 120);
}

function activeStaff(user: HrActor | null | undefined): user is HrActor {
  return !!user && user.status === 'ACTIVE' && (!user.accountKind || user.accountKind === 'STAFF');
}

export function isHrManager(user: HrActor | null | undefined): boolean {
  if (!activeStaff(user)) return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC' || user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU';
}

/** Đọc lương: HC-NS, Kế toán, Ban Giám đốc, quản trị. Ghi vẫn là isHrManager. */
export function canSeePay(user: HrActor | null | undefined): boolean {
  if (!activeStaff(user)) return false;
  return user.role === 'SUPREME_ADMIN'
    || user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU'
    || user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN'
    || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

export function salaryEntities(user: HrActor | null | undefined): HrEntity[] {
  if (!user || !canSeePay(user)) return [];
  if (user.role === 'SUPREME_ADMIN' || user.entity === 'ALL') return ['MIG', 'MVN', 'MSG'];
  if (user.entity === 'MVN' || user.entity === 'MSG') return [user.entity];
  return ['MIG'];
}

export function isHrBroad(user: HrActor | null | undefined): boolean {
  if (!activeStaff(user)) return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC' || user.entity === 'ALL';
}

export function visibleEntities(user: HrActor | null | undefined): HrEntity[] {
  if (!activeStaff(user)) return [];
  if (isHrBroad(user)) return ['MIG', 'MVN', 'MSG'];
  if (user.entity === 'MVN' || user.entity === 'MSG') return [user.entity];
  return ['MIG'];
}

/** Truy vấn rules chứng minh được. Yêu cầu của cả phòng và phiếu KPI đồng nghiệp đi qua viewers. */
export function samePerson(id: string, uid: string, profileId = ''): boolean {
  return !!id && (id === uid || id === profileId);
}

export function hrQueries(user: HrActor | null | undefined, uid: string, authUid = uid): HrQuery[] {
  if (!activeStaff(user) || !uid) return [];
  const entities = visibleEntities(user);
  const queries: HrQuery[] = [];
  if (isHrManager(user)) {
    entities.forEach((entity) => {
      queries.push({ equals: [{ field: 'entity', value: entity }], kindIn: OFFICE_KINDS });
    });
  } else {
    queries.push({ equals: [{ field: 'owner', value: uid }], kindIn: OWN_KINDS });
    queries.push({ equals: [{ field: 'owner', value: uid }, { field: 'kind', value: 'DEC' }, { field: 'status', value: 'I' }] });
    queries.push({ equals: [{ field: 'owner', value: uid }, { field: 'kind', value: 'CAS' }, { field: 'status', value: 'C' }] });
    const dept = user.departmentCode || '';
    if (dept) {
      entities.forEach((entity) => {
        queries.push({
          equals: [
            { field: 'kind', value: 'SET' },
            { field: 'dept', value: dept },
            { field: 'entity', value: entity }
          ]
        });
      });
    }
  }
  salaryEntities(user).forEach((entity) => {
    queries.push({ equals: [{ field: 'kind', value: 'PAY' }, { field: 'entity', value: entity }] });
    if (user?.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN') {
      queries.push({ equals: [{ field: 'kind', value: 'DEC' }, { field: 'status', value: 'I' }, { field: 'entity', value: entity }, { field: 'body.hasPay', value: true }] });
    }
  });
  if (authUid && authUid === uid) {
    queries.push({ equals: [{ field: 'kind', value: 'PAY' }, { field: 'status', value: 'I' }, { field: 'body.subject', value: uid }] });
  }
  queries.push({ equals: [], arrayContains: { field: 'viewers', value: uid } });
  return queries;
}

export function salaryTextIssue(body: Record<string, unknown>): string | null {
  const hit = TEXT_KEYS.some((key) => typeof body[key] === 'string' && SALARY_TEXT.test(String(body[key])));
  return hit ? 'Không ghi số tiền vào nội dung. Mức lương chỉ lưu ở phiếu lương riêng.' : null;
}

export function cleanBody(kind: HrKind, body: Record<string, unknown>): Record<string, unknown> {
  if (kind === 'PAY') {
    const amount = typeof body.amount === 'number' && Number.isFinite(body.amount) ? body.amount : 0;
    const subject = typeof body.subject === 'string' ? body.subject.slice(0, 128) : '';
    return { amount, subject };
  }
  const allowed = kind === 'DEC' ? new Set<string>(DEC_BODY) : null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (BANNED_BODY.includes(key) || value === undefined) continue;
    if (allowed && !allowed.has(key)) continue;
    out[key] = value;
  }
  if (typeof out.note !== 'string') out.note = '';
  if (typeof out.title !== 'string') out.title = '';
  return out;
}

export function makeHrDoc(input: {
  id?: string;
  kind: HrKind;
  entity: HrEntity;
  status: string;
  dept?: string;
  owner?: string;
  viewers?: string[];
  title?: string;
  note?: string;
  body?: Record<string, unknown>;
  ref?: string;
  by: string;
  at?: string;
  up?: string;
  now?: string;
}): HrDoc {
  const now = input.now || input.up || new Date().toISOString();
  const viewers = VIEWER_KINDS.has(input.kind)
    ? Array.from(new Set((input.viewers || []).map((uid) => uid.trim()).filter(Boolean))).slice(0, 30)
    : [];
  const body = cleanBody(input.kind, {
    ...(input.body || {}),
    ...(input.kind === 'PAY' ? {} : { title: input.title ?? String(input.body?.title || ''), note: input.note ?? String(input.body?.note || '') })
  });
  return {
    id: input.id || hrDocId(),
    kind: input.kind,
    entity: input.entity,
    status: input.status,
    dept: (input.dept || '').trim(),
    owner: EMPTY_OWNER.has(input.kind) ? '' : (input.owner || '').trim(),
    viewers,
    body,
    by: input.by,
    at: input.at || now,
    up: now,
    ...(input.ref ? { ref: input.ref } : {})
  };
}

export function touchHrDoc(doc: HrDoc, patch: Partial<HrDoc>, now = new Date().toISOString()): HrDoc {
  return makeHrDoc({
    ...doc,
    ...patch,
    id: doc.id,
    kind: doc.kind,
    entity: doc.entity,
    by: doc.by,
    at: doc.at,
    owner: patch.owner ?? doc.owner,
    viewers: patch.viewers ?? doc.viewers,
    ref: patch.ref ?? doc.ref,
    body: patch.body ? { ...doc.body, ...patch.body } : doc.body,
    title: patch.body && typeof patch.body.title === 'string' ? String(patch.body.title) : String(doc.body.title || ''),
    note: patch.body && typeof patch.body.note === 'string' ? String(patch.body.note) : String(doc.body.note || ''),
    now
  });
}

export function hrTitle(doc: HrDoc): string {
  return String(doc.body.title || '');
}

export function hrNote(doc: HrDoc): string {
  return String(doc.body.note || '');
}

export function decisionCode(entity: string, year: number, seq: number): string {
  return `QĐ-${entity}-${year}-${String(seq).padStart(3, '0')}`;
}

/** Id cố định theo số, để lần tạo sau không ghi đè quyết định đã có. */
export function decisionDocId(entity: string, year: number, seq: number): string {
  return `qd-${entity}-${year}-${String(seq).padStart(3, '0')}`;
}

export function nextDecisionSeq(docs: HrDoc[], entity: string, year: number): number {
  const max = docs
    .filter((doc) => doc.kind === 'DEC' && doc.entity === entity && doc.body.year === year)
    .reduce((best, doc) => Math.max(best, typeof doc.body.seq === 'number' ? doc.body.seq : 0), 0);
  return max + 1;
}

export function statusAfterApproval(kind: string, approved: boolean): string {
  if (kind === 'DEC') return approved ? 'I' : 'X';
  if (kind === 'REQ') return approved ? 'A' : 'X';
  return '';
}

export function recruitIssue(title: string, qty: number, reason: string): string {
  if (title.trim().length < 2) return 'Nhập vị trí cần tuyển.';
  if (!Number.isInteger(qty) || qty < 1 || qty > 500) return 'Số lượng từ 1 đến 500.';
  if (reason.trim().length < 2) return 'Nhập lý do tuyển.';
  return '';
}

export function candidateIssue(name: string, contact: string, cvLink: string): string {
  if (name.trim().length < 2) return 'Nhập họ tên ứng viên.';
  if (contact.trim().length < 3) return 'Nhập thông tin liên hệ.';
  return cvLinkIssue(cvLink);
}

export function cvLinkIssue(link: string): string {
  const value = link.trim();
  if (!value) return '';
  if (value.length > 500) return 'Liên kết CV quá dài.';
  if (!/^https?:\/\//i.test(value)) return 'Liên kết CV phải bắt đầu bằng http:// hoặc https://.';
  return '';
}

export function scoreIssue(score: number): string {
  if (!Number.isFinite(score) || score < 0 || score > 10) return 'Điểm phỏng vấn từ 0 đến 10.';
  return '';
}

export function payIssue(amount: number | null): string {
  if (amount == null) return '';
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000_000) return 'Mức lương không hợp lệ.';
  return '';
}

export function weightIssue(criteria: KpiCriterion[]): string {
  if (!criteria.length) return 'Cần ít nhất một tiêu chí.';
  if (criteria.length > 20) return 'Tối đa 20 tiêu chí.';
  const ids = new Set<string>();
  let sum = 0;
  for (const item of criteria) {
    if (!item.name.trim()) return 'Mỗi tiêu chí cần tên.';
    if (!Number.isInteger(item.weight) || item.weight < 1 || item.weight > 100) return 'Trọng số là số nguyên từ 1 đến 100.';
    if (ids.has(item.id)) return 'Tiêu chí bị trùng.';
    ids.add(item.id);
    sum += item.weight;
  }
  if (sum !== 100) return `Tổng trọng số phải bằng 100 (đang là ${sum}).`;
  return '';
}

export function weightedScore(criteria: KpiCriterion[], marks: KpiMark[]): number | null {
  if (!criteria.length) return null;
  let total = 0;
  for (const item of criteria) {
    const mark = marks.find((row) => row.id === item.id);
    if (!mark || !Number.isFinite(mark.score) || mark.score < 0 || mark.score > 100) return null;
    total += (mark.score * item.weight) / 100;
  }
  return Math.round(total * 10) / 10;
}

export function gradeFromScore(score: number): string {
  if (score >= 90) return 'Xuất sắc';
  if (score >= 75) return 'Tốt';
  if (score >= 60) return 'Hoàn thành';
  return 'Chưa hoàn thành';
}

export function periodIssue(period: string, key: string): string {
  if (period === 'MONTH' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return '';
  if (period === 'QUARTER' && /^\d{4}-Q[1-4]$/.test(key)) return '';
  if (period === 'YEAR' && /^\d{4}$/.test(key)) return '';
  return 'Kỳ đánh giá chưa đúng dạng.';
}

export function weekRatePercent(rates: Array<number | null | undefined>): number | null {
  const nums = rates.filter((rate): rate is number => typeof rate === 'number' && rate >= 0 && rate <= 1);
  if (!nums.length) return null;
  const avg = nums.reduce((sum, rate) => sum + rate, 0) / nums.length;
  return Math.round(avg * 1000) / 10;
}

export function decisionUpdatesAssignment(type: string): boolean {
  return type === 'DIEU_CHUYEN' || type === 'BO_NHIEM';
}

export function postedAssignment(decision: HrDoc): { department: string; position: string } | null {
  if (decision.kind !== 'DEC' || decision.status !== 'I') return null;
  const type = String(decision.body.decisionType || '');
  if (!decisionUpdatesAssignment(type)) return null;
  const department = String(decision.body.toDept || '').trim();
  const position = String(decision.body.toTitle || '').trim();
  if (!department && !position) return null;
  return { department, position };
}

export function findEmployeeForDecision<T extends { id: string; email?: string }>(employees: T[], decision: HrDoc): T | undefined {
  const recordId = String(decision.body.employeeRecordId || '');
  if (recordId) {
    const byId = employees.find((employee) => employee.id === recordId);
    if (byId) return byId;
  }
  const email = String(decision.body.employeeEmail || '').trim().toLowerCase();
  if (!email) return undefined;
  return employees.find((employee) => (employee.email || '').trim().toLowerCase() === email);
}

export function applyAssignment<T extends { department: string; position: string }>(employee: T, decision: HrDoc): T | null {
  const patch = postedAssignment(decision);
  if (!patch) return null;
  return {
    ...employee,
    department: patch.department || employee.department,
    position: patch.position || employee.position
  };
}

export function buildHire(input: {
  fullName: string;
  degree: ERPEmployee['degree'];
  position: string;
  department: string;
  phone: string;
  email: string;
  entity: HrEntity;
  existingCount: number;
  requesterName: string;
  requesterUid?: string;
  deptName: string;
  now?: number;
  employeeId?: string;
}): { employee: ERPEmployee; approval: ERPApprovalRequest } {
  const stamp = input.now || Date.now();
  const employee: ERPEmployee = {
    id: input.employeeId || `emp-${stamp}`,
    code: `MIG-HR-${input.existingCount + 110}`,
    fullName: input.fullName.trim(),
    degree: input.degree,
    position: input.position.trim(),
    department: input.department.trim(),
    entity: input.entity,
    phone: input.phone.trim(),
    email: input.email.trim(),
    joinDate: new Date(stamp).toLocaleDateString('vi-VN'),
    skills: [],
    status: 'PENDING_APPROVAL',
    updatedAt: new Date(stamp).toISOString()
  };
  const approval = buildApprovalRequest({
    id: `apr-hr-${employee.id}`,
    title: `Trình duyệt hồ sơ nhân sự ${employee.fullName}`,
    dept: input.deptName,
    requester: input.requesterName,
    requesterUid: input.requesterUid,
    entity: input.entity,
    sourceType: 'erp_employees',
    sourceId: employee.id,
    moduleCode: '16_NHAN_SU'
  });
  return { employee, approval };
}

export function payAmount(docs: HrDoc[], decisionId: string): number | null {
  const row = docs.find((doc) => doc.id === payDocId(decisionId) && doc.kind === 'PAY');
  if (!row) return null;
  const amount = row.body.amount;
  return typeof amount === 'number' && Number.isFinite(amount) ? amount : null;
}

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(amount)} đồng`;
}

export function decisionPrintHtml(doc: HrDoc, amount: number | null): string {
  const company = getCompanyProfile(doc.entity);
  const e = escapeHtmlStrict;
  const type = decisionTypeLabel(String(doc.body.decisionType || ''));
  const pay = String(doc.body.decisionType || '') === 'TANG_LUONG' && amount != null
    ? `<p><strong>Mức lương:</strong> ${e(formatVnd(amount))}</p>`
    : '';
  return `
    <div class="a4-container">
      <p style="text-align:center;margin:0">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
      <p style="text-align:center;margin:0"><strong>Độc lập - Tự do - Hạnh phúc</strong></p>
      <p style="text-align:center;margin:12px 0 0"><strong>${e(company.upperName)}</strong></p>
      <p style="text-align:center;margin:0">Số: ${e(doc.body.code || '')}</p>
      <h1 style="text-align:center;font-size:16pt;margin:18px 0 8px">QUYẾT ĐỊNH</h1>
      <p style="text-align:center;margin:0 0 12px"><strong>Về việc ${e(type)}</strong></p>
      <p><strong>Họ và tên:</strong> ${e(doc.body.employeeName || doc.body.title || '')}</p>
      <p><strong>Hình thức:</strong> ${e(type)}</p>
      <p><strong>Từ phòng / chức danh:</strong> ${e(doc.body.fromDept || '')} — ${e(doc.body.fromTitle || '')}</p>
      <p><strong>Sang phòng / chức danh:</strong> ${e(doc.body.toDept || '')} — ${e(doc.body.toTitle || '')}</p>
      <p><strong>Hiệu lực:</strong> ${e(doc.body.effectiveDate || '')}</p>
      ${pay}
      <p><strong>Nội dung:</strong></p>
      <p>${e(doc.body.note || '').replace(/\n/g, '<br/>')}</p>
      <table style="margin-top:28px;border:none">
        <tr>
          <td style="border:none;width:50%;text-align:center"><strong>PHÒNG HÀNH CHÍNH - NHÂN SỰ</strong><br/>Ký và ghi rõ họ tên</td>
          <td style="border:none;width:50%;text-align:center"><strong>BAN GIÁM ĐỐC</strong><br/>Ký và ghi rõ họ tên</td>
        </tr>
      </table>
    </div>`;
}

export function marksOf(value: unknown): KpiMark[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      const row = item as { id?: unknown; score?: unknown };
      return { id: String(row.id || ''), score: typeof row.score === 'number' ? row.score : Number.NaN };
    })
    .filter((item) => item.id);
}

export function criteriaOf(doc: HrDoc | undefined): KpiCriterion[] {
  const raw = doc?.body.criteria;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const row = item as { id?: unknown; name?: unknown; weight?: unknown; target?: unknown };
      return {
        id: String(row.id || ''),
        name: String(row.name || ''),
        weight: typeof row.weight === 'number' ? row.weight : 0,
        target: String(row.target || '')
      };
    })
    .filter((item) => item.id);
}

export function kpiExportRows(reviews: HrDoc[], sets: HrDoc[]): Array<Array<string | number>> {
  const header = ['Nhân sự', 'Phòng', 'Kỳ', 'Tự đánh giá', 'Quản lý đánh giá', 'Tỷ lệ tuần (%)', 'Xếp loại', 'Nhận xét HC-NS'];
  const rows = reviews
    .filter((doc) => doc.kind === 'REV')
    .map((doc) => {
      const set = sets.find((item) => item.id === String(doc.body.setId || ''));
      const criteria = criteriaOf(set);
      const self = weightedScore(criteria, marksOf(doc.body.s));
      const mgr = weightedScore(criteria, marksOf(doc.body.m));
      const week = doc.body.weekRate;
      return [
        String(doc.body.employeeName || doc.body.title || ''),
        String(doc.body.deptName || doc.dept),
        String(doc.body.periodKey || ''),
        self == null ? '' : self,
        mgr == null ? '' : mgr,
        typeof week === 'number' ? week : '',
        String(doc.body.g || ''),
        String(doc.body.hn || '')
      ];
    });
  return [header, ...rows];
}

export function hrWriteError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/permission|PERMISSION_DENIED/i.test(message)) return 'Bạn không có quyền thực hiện thao tác này.';
  return 'Không lưu được. Thử lại sau.';
}

export function deptHeadIds(
  people: Array<{ id: string; role?: string; departmentCode?: string; status?: string; accountKind?: string }>,
  dept: string
): string[] {
  return people
    .filter((person) => person.status === 'ACTIVE' && person.accountKind !== 'CUSTOMER' && person.role === 'DEPT_HEAD' && person.departmentCode === dept)
    .map((person) => person.id)
    .slice(0, 7);
}
