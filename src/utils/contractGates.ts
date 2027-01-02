/**
 * Lưu đồ V10.03, giai đoạn IV (chuẩn bị hợp đồng) và V (lập kế hoạch), dùng chung cho đơn MIG và đơn R&D.
 * Logic thuần, không gọi Firebase.
 *
 * - Hợp đồng phải được Ban TGĐ duyệt (approvalStatus APPROVED) rồi mới lập/trình kế hoạch thực hiện (MIG)
 *   hay kế hoạch sản xuất (MVN). Chặn lại ở firestore.rules (planCtOk) và lúc Ban TGĐ duyệt kế hoạch.
 * - Yêu cầu đặt cọc: số tiền hoặc %, hạn nộp. "Đã nhận cọc" tính từ phiếu thu của hợp đồng đã được Kế toán
 *   xác nhận (erp_payments, rules chỉ cho Kế toán / Ban TGĐ xác nhận), không phải một ô ai cũng sửa được.
 * - Chặn mềm: hợp đồng chọn "chưa nhận cọc chưa bắt đầu" thì nút mở sản xuất bị khóa, cảnh báo đỏ;
 *   Ban TGĐ ghi "cho phép bắt đầu khi chưa nhận cọc" để mở.
 * - Khi Ban TGĐ duyệt hợp đồng: báo Ban Công nghệ (chuẩn bị BOM, tài liệu) và Kế toán (theo dõi cọc, công nợ).
 * - Kế hoạch: khách đã đồng ý tiến độ, tổng dự toán chi phí, leadtime Mua hàng / Công nghệ / nhà cung cấp.
 */
import { vietnamIso } from './vietnamYear';
import type {
  ContractDepositRequirement,
  ContractFile,
  ContractGateStamp,
  ERPContract,
  ERPTask,
  ERPUserAccount,
  PlanCostEstimate,
  PlanCustomerAgreement,
  PlanLeadtimes
} from '../types/erp';
import { isAccountActive, isExecutiveUser } from './dutyRoles';
import { isDeptMember } from './extraDepartments';
import { isConfirmedReceipt, type ReceiptStatus } from './financeReceipt';

type Gate<T> = { ok: true; value: T } | { ok: false; message: string };
type Actor = Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'> & {
  id?: string;
  fullName?: string;
  extraDeptUntil?: Record<string, number>;
};

const fail = (message: string): Gate<never> => ({ ok: false, message });
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const cut = (text: string, max: number) => (text.length > max ? text.slice(0, max) : text);
const money = (value: number) => `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;

export const TECH_DEPT = 'KHOI_RD_CONG_NGHE';
export const ACCOUNTING_DEPT = 'PHONG_TAI_CHINH_KE_TOAN';
export const SALES_DEPT = 'PHONG_KINH_DOANH';
export const PURCHASE_DEPT = 'PHONG_MUA_HANG_KHO';

// ---------------- Bước IV: Ban TGĐ duyệt hợp đồng ----------------

/** Hợp đồng đã được Ban TGĐ duyệt. Chữ ký Bên B hay trạng thái "active" không thay được bước này. */
export function contractBoardApproved(contract: Pick<ERPContract, 'approvalStatus'> | null | undefined): boolean {
  return contract?.approvalStatus === 'APPROVED';
}

/** Lý do chưa được lập/trình kế hoạch, hoặc '' nếu được. */
export function planContractIssue(contract: Pick<ERPContract, 'approvalStatus' | 'code'> | null | undefined): string {
  if (!contract) return 'Kế hoạch phải gắn với một hợp đồng.';
  if (contractBoardApproved(contract)) return '';
  if (contract.approvalStatus === 'REJECTED') {
    return `Hợp đồng ${contract.code || ''} đã bị Ban Tổng Giám đốc trả lại. Sửa hợp đồng, trình duyệt lại rồi mới trình kế hoạch.`.replace('  ', ' ');
  }
  return `Hợp đồng ${contract.code || ''} chưa được Ban Tổng Giám đốc duyệt. Trình duyệt hợp đồng và chờ Ban TGĐ duyệt rồi mới trình kế hoạch.`.replace('  ', ' ');
}

export function contractApprovalLabel(contract: Pick<ERPContract, 'approvalStatus'>): string {
  if (contract.approvalStatus === 'APPROVED') return 'Ban TGĐ đã duyệt hợp đồng';
  if (contract.approvalStatus === 'REJECTED') return 'Ban TGĐ trả lại hợp đồng';
  if (contract.approvalStatus === 'PENDING') return 'Hợp đồng chờ Ban TGĐ duyệt';
  return 'Hợp đồng chưa trình Ban TGĐ duyệt';
}

export const contractApprovalId = (contractId: string) => `apr-contract-${contractId}`;

// ---------------- Bước IV: đặt cọc ----------------

export function canEditDeposit(user: Actor | null | undefined, entity: string): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  if (user.entity !== 'ALL' && user.entity !== entity) return false;
  return isDeptMember(user, SALES_DEPT);
}

export function canWaiveDeposit(user: Actor | null | undefined): boolean {
  return isExecutiveUser(user);
}

export function buildDepositRequirement(
  input: { mode: string; value: number; dueDate: string; blockStart: boolean; note: string },
  contractValueVnd: number,
  actor: { uid: string; name: string },
  now: string = new Date().toISOString()
): Gate<ContractDepositRequirement> {
  const mode = input.mode === 'PERCENT' ? 'PERCENT' : input.mode === 'AMOUNT' ? 'AMOUNT' : '';
  if (!mode) return fail('Chọn cọc theo số tiền hoặc theo %.');
  const value = Number(input.value);
  if (!Number.isFinite(value) || value <= 0) return fail('Mức cọc phải lớn hơn 0.');
  if (mode === 'PERCENT' && value > 100) return fail('Cọc theo % không vượt quá 100%.');
  const base = Math.max(0, Math.round(Number(contractValueVnd) || 0));
  if (mode === 'PERCENT' && base <= 0) return fail('Hợp đồng chưa có giá trị nên không tính được cọc theo %.');
  const amountVnd = mode === 'PERCENT' ? Math.round((base * value) / 100) : Math.round(value);
  if (amountVnd <= 0) return fail('Số tiền cọc phải lớn hơn 0.');
  if (base > 0 && amountVnd > base) return fail('Số tiền cọc không vượt quá giá trị hợp đồng.');
  if (!DAY_RE.test(input.dueDate || '')) return fail('Chọn hạn nộp cọc.');
  if (!actor.uid) return fail('Cần đăng nhập lại.');
  return {
    ok: true,
    value: {
      mode,
      value: mode === 'PERCENT' ? Math.round(value * 100) / 100 : Math.round(value),
      amountVnd,
      dueDate: input.dueDate,
      blockStart: Boolean(input.blockStart),
      note: cut((input.note || '').trim(), 1000),
      by: cut(actor.name || 'Kinh doanh', 120),
      byUid: actor.uid,
      at: now
    }
  };
}

export function buildDepositWaiver(
  user: Actor | null | undefined,
  uid: string,
  note: string,
  now: string = new Date().toISOString()
): Gate<ContractGateStamp> {
  if (!canWaiveDeposit(user)) return fail('Chỉ Ban Tổng Giám đốc cho phép bắt đầu khi chưa nhận cọc.');
  const text = (note || '').trim();
  if (text.length < 5) return fail('Ghi lý do cho phép bắt đầu khi chưa nhận cọc.');
  if (!uid) return fail('Cần đăng nhập lại.');
  return { ok: true, value: { by: cut(user?.fullName || 'Ban Tổng Giám đốc', 120), byUid: uid, at: now, note: cut(text, 1000) } };
}

type Payment = ReceiptStatus & { id?: string; code?: string; contractId?: string; amount?: number; paymentType?: string; receiptCode?: string };

export interface DepositStatus {
  required: boolean;
  amountVnd: number;
  receivedVnd: number;
  received: boolean;
  dueDate: string;
  overdue: boolean;
  blockStart: boolean;
  /** Phiếu thu đã xác nhận được tính vào cọc. */
  receipts: string[];
  waived: boolean;
}

/**
 * Tiền đã nhận của hợp đồng: phiếu thu Kế toán đã xác nhận (kể cả phiếu cũ không trạng thái), trừ phiếu hoàn tiền,
 * bỏ phiếu điều chỉnh. Cọc coi là đã nhận khi tổng này đạt mức cọc.
 */
export function depositStatus(
  contract: Pick<ERPContract, 'id' | 'depositRequirement' | 'depositWaiver'>,
  payments: readonly Payment[],
  today: string = vietnamIso(),
  waiverOk: (stamp: ContractGateStamp) => boolean = () => true
): DepositStatus {
  const req = contract.depositRequirement || null;
  let sum = 0;
  const receipts: string[] = [];
  for (const payment of payments) {
    if (payment.contractId !== contract.id || !isConfirmedReceipt(payment)) continue;
    if (payment.paymentType === 'ADJUSTMENT') continue;
    const amount = Number(payment.amount) || 0;
    sum += payment.paymentType === 'REFUND' ? -Math.abs(amount) : amount;
    const code = payment.code || payment.receiptCode || payment.id || '';
    if (code && payment.paymentType !== 'REFUND' && receipts.length < 20) receipts.push(code);
  }
  const receivedVnd = Math.max(0, Math.round(sum));
  const required = Boolean(req && req.amountVnd > 0);
  const amountVnd = required ? Math.round(req!.amountVnd) : 0;
  const received = required ? receivedVnd >= amountVnd : true;
  const waived = Boolean(contract.depositWaiver && contract.depositWaiver.byUid && waiverOk(contract.depositWaiver));
  return {
    required,
    amountVnd,
    receivedVnd,
    received,
    dueDate: req?.dueDate || '',
    overdue: required && !received && Boolean(req?.dueDate) && req!.dueDate < today,
    blockStart: required && Boolean(req?.blockStart),
    receipts,
    waived
  };
}

/**
 * Cổng bắt đầu sản xuất / mua NVL (mở nghiệm thu, làm mẫu). Chặn mềm: chỉ chặn khi hợp đồng chọn
 * "chưa nhận cọc chưa bắt đầu", chưa đủ cọc và Ban TGĐ chưa cho phép.
 */
export function productionStartGate(status: DepositStatus): Gate<true> {
  if (!status.required || status.received || !status.blockStart || status.waived) return { ok: true, value: true };
  return fail(
    `Chưa nhận đủ cọc (${money(status.receivedVnd)} / ${money(status.amountVnd)}). Hợp đồng yêu cầu nhận cọc trước khi bắt đầu sản xuất, mua NVL. ` +
      'Kế toán xác nhận phiếu thu cọc, hoặc Ban Tổng Giám đốc ghi cho phép bắt đầu khi chưa nhận cọc.'
  );
}

export function depositSummary(status: DepositStatus): string {
  if (!status.required) return 'Hợp đồng không yêu cầu đặt cọc.';
  const due = status.dueDate ? ` · hạn ${viDate(status.dueDate)}` : '';
  if (status.received) return `Đã nhận cọc ${money(status.receivedVnd)} / ${money(status.amountVnd)}${due}.`;
  return `Chưa nhận đủ cọc: ${money(status.receivedVnd)} / ${money(status.amountVnd)}${due}${status.overdue ? ' (quá hạn)' : ''}.`;
}

/** Ban TGĐ cho phép chỉ có hiệu lực khi người ghi (nếu tìm thấy trong danh bạ) là Ban TGĐ / quản trị. */
export function waiverByBoard(accounts: readonly Pick<ERPUserAccount, 'id' | 'role' | 'departmentCode' | 'entity' | 'status'>[]) {
  return (stamp: ContractGateStamp): boolean => {
    const who = accounts.find((account) => account.id === stamp.byUid);
    return !who || isExecutiveUser(who);
  };
}

export function viDate(day: string): string {
  const m = DAY_RE.exec(day || '') ? day.split('-') : null;
  return m ? `${m[2]}/${m[1]}/${m[0]}` : day || '';
}

// ---------------- Bước IV: PO của khách, hợp đồng đã ký ----------------

export const CONTRACT_FILE_LIMIT = 12;
export const CONTRACT_FILE_LABELS: Record<ContractFile['kind'], string> = {
  PO: 'PO / đơn đặt hàng của khách',
  SIGNED: 'Hợp đồng đã ký'
};
const PATH_RE = /^mig-orders\/(MIG|MVN|MSG)\/[A-Za-z0-9_-]{4,128}\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_.-]{8,160}$/;

export function canAttachContractFile(user: Actor | null | undefined, entity: string): boolean {
  return canEditDeposit(user, entity);
}

/** Thêm tệp vào danh sách; bản hợp đồng đã ký mới nhất cũng ghi vào signedCopyAttachment (trường cũ). */
export function addContractFile(
  contract: Pick<ERPContract, 'id' | 'entity' | 'contractFiles'>,
  file: { name: string; storagePath: string; contentType: string; size: number },
  kind: ContractFile['kind'],
  uid: string,
  now: string = new Date().toISOString()
): Gate<{ contractFiles: ContractFile[]; signedCopyAttachment?: string }> {
  if (kind !== 'PO' && kind !== 'SIGNED') return fail('Loại tệp không hợp lệ.');
  if (!PATH_RE.test(file.storagePath) || !file.storagePath.startsWith(`mig-orders/${contract.entity}/${contract.id}/`)) {
    return fail('Đường dẫn tệp không đúng hồ sơ hợp đồng.');
  }
  const current = Array.isArray(contract.contractFiles) ? contract.contractFiles : [];
  if (current.filter((item) => item.kind === kind).length >= CONTRACT_FILE_LIMIT) {
    return fail(`Mỗi loại tối đa ${CONTRACT_FILE_LIMIT} tệp.`);
  }
  const row: ContractFile = {
    kind,
    name: cut(file.name || 'tep', 200),
    storagePath: file.storagePath,
    contentType: file.contentType,
    size: file.size,
    at: now,
    byUid: uid
  };
  return {
    ok: true,
    value: {
      contractFiles: [...current, row],
      ...(kind === 'SIGNED' ? { signedCopyAttachment: file.storagePath } : {})
    }
  };
}

// ---------------- Bước IV: báo Ban Công nghệ và Kế toán khi Ban TGĐ duyệt hợp đồng ----------------

export interface KickoffNotice {
  kind: 'INVITE';
  department: string;
  uids: string[];
  title: string;
  body: string;
  chat: string;
  confidential: false;
}

type Person = Pick<ERPUserAccount, 'id' | 'departmentCode' | 'entity' | 'status'> & {
  accountKind?: string;
  extraDeptUntil?: Record<string, number>;
};

function members(people: readonly Person[], dept: string, entity: string, actorUid: string): string[] {
  const out: string[] = [];
  people.forEach((person) => {
    if (!person.id || person.id === actorUid) return;
    if (person.status && person.status !== 'ACTIVE') return;
    if (person.accountKind === 'CUSTOMER') return;
    if (person.entity && person.entity !== 'ALL' && person.entity !== entity) return;
    if (!isDeptMember(person, dept)) return;
    if (!out.includes(person.id)) out.push(person.id);
  });
  return out;
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Thông báo và việc cần làm khi Ban TGĐ duyệt hợp đồng. Thông báo đi theo cơ chế lịch họp (NOTICE + tin chat riêng),
 * việc cần làm ghi vào hàng việc (erp_projects, như việc sinh từ kết luận họp).
 */
export function contractKickoff(
  contract: Pick<ERPContract, 'id' | 'code' | 'partnerName' | 'entity' | 'value' | 'depositRequirement'>,
  people: readonly Person[],
  actorUid: string,
  now: Date = new Date()
): { notices: KickoffNotice[]; tasks: Array<ERPTask & { entity: ERPContract['entity'] }> } {
  const entity = contract.entity || 'MIG';
  const name = `${contract.code}${contract.partnerName ? ` (${contract.partnerName})` : ''}`;
  const dep = contract.depositRequirement;
  const depositLine = dep && dep.amountVnd > 0
    ? `Yêu cầu đặt cọc ${money(dep.amountVnd)}${dep.mode === 'PERCENT' ? ` (${dep.value}%)` : ''}, hạn ${viDate(dep.dueDate)}${dep.blockStart ? ', chưa nhận cọc chưa bắt đầu sản xuất' : ''}.`
    : 'Hợp đồng chưa ghi yêu cầu đặt cọc.';
  const techBody = cut(
    `Ban Tổng Giám đốc đã duyệt hợp đồng ${name}, giá trị ${money(contract.value)}. ` +
      'Ban Công nghệ chuẩn bị BOM, tài liệu kỹ thuật (datasheet, gerber, hướng dẫn lắp ráp) và phối hợp Kinh doanh lập kế hoạch thực hiện / sản xuất. ' +
      'Xem ở phân hệ hợp đồng (KD06).',
    1500
  );
  const accBody = cut(
    `Ban Tổng Giám đốc đã duyệt hợp đồng ${name}, giá trị ${money(contract.value)}. ${depositLine} ` +
      'Kế toán theo dõi cọc và công nợ, xác nhận phiếu thu cọc khi tiền về.',
    1500
  );
  const notices: KickoffNotice[] = [];
  const techUids = members(people, TECH_DEPT, entity, actorUid);
  const accUids = members(people, ACCOUNTING_DEPT, entity, actorUid);
  if (techUids.length) {
    notices.push({ kind: 'INVITE', department: TECH_DEPT, uids: techUids, title: cut(`Hợp đồng đã duyệt: chuẩn bị BOM, tài liệu ${contract.code}`, 300), body: techBody, chat: techBody, confidential: false });
  }
  if (accUids.length) {
    notices.push({ kind: 'INVITE', department: ACCOUNTING_DEPT, uids: accUids, title: cut(`Hợp đồng đã duyệt: theo dõi cọc, công nợ ${contract.code}`, 300), body: accBody, chat: accBody, confidential: false });
  }
  const stamp = now.toISOString();
  const safeId = contract.id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100);
  const task = (suffix: string, title: string, department: string, due: Date): ERPTask & { entity: ERPContract['entity'] } => ({
    id: `tsk-ct-${safeId}-${suffix}`,
    code: cut(`TSK-HD-${contract.code}-${suffix.toUpperCase()}`, 64),
    title: cut(title, 300),
    projectCode: cut(contract.code, 64),
    projectName: cut(`Hợp đồng ${name}`, 300),
    assignee: department,
    department,
    dueDate: due.toLocaleDateString('vi-VN'),
    priority: 'HIGH',
    status: 'TODO',
    progress: 0,
    updatedAt: stamp,
    entity
  });
  const depositDue = dep && DAY_RE.test(dep.dueDate || '') ? new Date(`${dep.dueDate}T12:00:00`) : addDays(now, 7);
  return {
    notices,
    tasks: [
      task('cn', `Chuẩn bị BOM, tài liệu kỹ thuật cho hợp đồng ${contract.code}`, 'Ban Công nghệ', addDays(now, 7)),
      task('kt', `Theo dõi đặt cọc, công nợ hợp đồng ${contract.code}`, 'Phòng Tài chính - Kế toán', depositDue)
    ]
  };
}

// ---------------- Bước V: kế hoạch ----------------

export function buildCustomerAgreement(
  input: { agreedOn: string; note: string; evidence: string },
  actor: { uid: string; name: string },
  now: string = new Date().toISOString()
): Gate<PlanCustomerAgreement> {
  if (!DAY_RE.test(input.agreedOn || '')) return fail('Chọn ngày khách đồng ý tiến độ.');
  if (input.agreedOn > now.slice(0, 10)) return fail('Ngày khách đồng ý không được ở tương lai.');
  const note = (input.note || '').trim();
  const evidence = (input.evidence || '').trim();
  if (!note && !evidence) return fail('Ghi cách khách xác nhận hoặc bằng chứng (email, biên bản, đường link).');
  if (!actor.uid) return fail('Cần đăng nhập lại.');
  return {
    ok: true,
    value: { agreedOn: input.agreedOn, note: cut(note, 1000), evidence: cut(evidence, 500), by: cut(actor.name || 'Kinh doanh', 120), byUid: actor.uid, at: now }
  };
}

export function normalizeLeadtimes(input: Partial<Record<keyof PlanLeadtimes, unknown>>): Gate<PlanLeadtimes | null> {
  const day = (value: unknown) => {
    if (value === '' || value === undefined || value === null) return 0;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n) : -1;
  };
  const purchaseDays = day(input.purchaseDays);
  const techDays = day(input.techDays);
  const supplierDays = day(input.supplierDays);
  if (purchaseDays < 0 || techDays < 0 || supplierDays < 0) return fail('Leadtime là số ngày từ 0 đến 1000.');
  const note = cut(String(input.note || '').trim(), 500);
  if (!purchaseDays && !techDays && !supplierDays && !note) return { ok: true, value: null };
  return { ok: true, value: { purchaseDays, techDays, supplierDays, note } };
}

/** Leadtime dài nhất trong các bên (ngày), để so với mốc cuối của kế hoạch. */
export function longestLeadtime(lead: PlanLeadtimes | null | undefined): number {
  if (!lead) return 0;
  return Math.max(lead.purchaseDays || 0, lead.techDays || 0, lead.supplierDays || 0);
}

/** Tổng dự toán chi phí lấy từ tờ trình giá đã duyệt (giá vốn). */
export function planCostEstimate(sheet: { id: string; costTotal?: number; sellingTotal?: number } | null | undefined): PlanCostEstimate | null {
  if (!sheet || typeof sheet.costTotal !== 'number' || !Number.isFinite(sheet.costTotal)) return null;
  return {
    costVnd: Math.max(0, Math.round(sheet.costTotal)),
    sellingVnd: Math.max(0, Math.round(Number(sheet.sellingTotal) || 0)),
    sheetId: sheet.id
  };
}

export function costEstimateLine(estimate: PlanCostEstimate | null | undefined): string {
  if (!estimate) return 'Chưa có tờ trình giá đã duyệt để lấy dự toán chi phí.';
  const margin = estimate.sellingVnd > 0 ? Math.round(((estimate.sellingVnd - estimate.costVnd) / estimate.sellingVnd) * 1000) / 10 : 0;
  return `Tổng dự toán chi phí ${money(estimate.costVnd)} · giá bán ${money(estimate.sellingVnd)}${estimate.sellingVnd > 0 ? ` · biên ${margin}%` : ''}.`;
}

/** Điều kiện trình kế hoạch (ngoài mốc và tuyến duyệt đã có). */
export function planSubmitIssue(input: {
  contract: Pick<ERPContract, 'approvalStatus' | 'code'> | null | undefined;
  agreement: PlanCustomerAgreement | null | undefined;
}): string {
  const contractIssue = planContractIssue(input.contract);
  if (contractIssue) return contractIssue;
  if (!input.agreement) return 'Ghi nhận khách đã đồng ý tiến độ (ngày, ghi chú hoặc bằng chứng) trước khi trình kế hoạch.';
  return '';
}
