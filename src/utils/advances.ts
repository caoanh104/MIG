/**
 * Tạm ứng và quyết toán chi phí dự án/đơn hàng (mức cơ bản).
 * Lưu đồ V10.03 giai đoạn VI (đơn MIG) "P.TCKT kiểm soát chi phí, hóa đơn, tạm ứng, thanh toán" và giai đoạn IX / X
 * "Kiểm soát chi phí đầu vào, chi phí phát sinh".
 *
 * Không thêm collection, không sửa firestore.rules:
 * - Đề nghị tạm ứng và đề nghị quyết toán là tờ trình erp_approvals nguồn erp_finance_entries / 15_TAI_CHINH, duyệt như
 *   phiếu chi (Kế toán trưởng, Ban TGĐ hoặc người có quyền xác nhận tiền; không tự duyệt). Nhân sự nội bộ nào cũng trình được.
 *   Số tiền nằm ở `amount` và liên kết nằm ở `sourceId`: rules khóa hai trường này sau khi duyệt.
 * - Chứng từ kế toán là erp_finance_entries hiện có (định khoản Thông tư 200):
 *     Chi tạm ứng       Nợ 141 / Có 1111 hoặc 112x  (phiếu chi, trình duyệt như phiếu chi thường)
 *     Quyết toán         Nợ TK chi phí theo nhóm / Có 141  (không chi tiền)
 *     Hoàn ứng (thừa)    Nợ 1111 / Có 141  (phiếu thu tiền mặt)
 *     Chi bổ sung (thiếu) Nợ 141 / Có 1111 hoặc 112x  (phiếu chi, trình duyệt như phiếu chi thường)
 */
import type { ERPApprovalRequest, ERPExpense } from '../types/erp';
import { expenseDebitAccount, resolvePosting, postingFields } from '../accounting/posting';
import { findBankSource } from '../accounting/bankSide';
import type { BankSource, ResolvedPosting } from '../accounting/types';
import { ADVANCE_ACCOUNT } from './orderProfit';
import { toIsoDay } from './receivables';

export const ADVANCE_REQUEST = 'ADVANCE_REQUEST';
export const ADVANCE_SETTLEMENT = 'ADVANCE_SETTLEMENT';

export const EXPENSE_CATEGORIES: ERPExpense['category'][] = [
  'Mua linh kiện & BOM',
  'Chi phí R&D / Khuôn mẫu',
  'Gia công ngoài (Sunhouse/Hòa An)',
  'Lương & Phúc lợi',
  'Vận hành & Triển khai'
];

export type AdvanceRole = 'PAYOUT' | 'SETTLE' | 'REFUND' | 'TOPUP';

export interface SettlementLine {
  docNo: string;
  docDate: string;
  content: string;
  category: ERPExpense['category'];
  amount: number;
}

export type AdvanceApproval = ERPApprovalRequest & {
  advKind?: typeof ADVANCE_REQUEST | typeof ADVANCE_SETTLEMENT;
  advanceId?: string;
  amount?: number;
  contractId?: string;
  contractCode?: string;
  planId?: string;
  settleBy?: string;
  lines?: SettlementLine[];
};

export type AdvanceEntry = Partial<ERPExpense> & {
  id: string;
  advanceId?: string;
  advanceRole?: AdvanceRole;
  voucherKind?: string;
  [key: string]: unknown;
};

type Gate<T> = { ok: true; value: T } | { ok: false; message: string };

const MAX_AMOUNT = 100_000_000_000;

function money(value: number | string): number {
  // Số tiền VNĐ nguyên: bỏ dấu chấm/phẩy phân cách nghìn.
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[^\d]/g, '') || 'x');
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

export function requestApprovalId(advanceId: string): string {
  return `apr-adv-${advanceId}`.slice(0, 128);
}

export function requestSourceId(contractId: string | undefined, advanceId: string): string {
  return `adv:${contractId || '-'}:${advanceId}`;
}

export function settlementSourceId(advanceId: string): string {
  return `advqt:${advanceId}`;
}

export function parseRequestSource(sourceId: string | undefined): { contractId: string; advanceId: string } | null {
  const m = String(sourceId || '').match(/^adv:([^:]+):([^:]+)$/);
  return m ? { contractId: m[1] === '-' ? '' : m[1], advanceId: m[2] } : null;
}

export function parseSettlementSource(sourceId: string | undefined): string | null {
  const m = String(sourceId || '').match(/^advqt:([^:]+)$/);
  return m ? m[1] : null;
}

export function buildAdvanceRequest(input: {
  amount: number | string;
  purpose: string;
  settleBy: string;
  entity: string;
  contract?: { id: string; code: string; entity: string } | null;
  planId?: string;
  requester: string;
  requesterUid: string;
  dept: string;
  today: string;
  now?: Date;
}): Gate<AdvanceApproval> {
  const amount = money(input.amount);
  if (!(amount > 0) || amount > MAX_AMOUNT) return { ok: false, message: 'Số tiền tạm ứng phải lớn hơn 0.' };
  const purpose = input.purpose.trim();
  if (purpose.length < 5 || purpose.length > 2000) return { ok: false, message: 'Ghi nội dung tạm ứng (5–2000 ký tự).' };
  const settleBy = toIsoDay(input.settleBy);
  if (!settleBy) return { ok: false, message: 'Chọn hạn quyết toán.' };
  if (settleBy < input.today) return { ok: false, message: 'Hạn quyết toán không được trước hôm nay.' };
  if (!input.requesterUid) return { ok: false, message: 'Phiên đăng nhập không hợp lệ.' };
  const entity = input.contract?.entity || input.entity;
  if (entity !== 'MIG' && entity !== 'MVN' && entity !== 'MSG') return { ok: false, message: 'Chọn pháp nhân.' };
  const now = input.now || new Date();
  const advanceId = `adv-${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return {
    ok: true,
    value: {
      id: requestApprovalId(advanceId),
      title: `Đề nghị tạm ứng ${amount.toLocaleString('vi-VN')} đ — ${input.requester}${input.contract ? ` — HĐ ${input.contract.code}` : ''}`.slice(0, 300),
      dept: input.dept || 'Phòng ban',
      requester: input.requester,
      requesterUid: input.requesterUid,
      entity,
      status: 'Chờ phê duyệt',
      createdAt: now.toLocaleDateString('vi-VN'),
      sourceType: 'erp_finance_entries',
      sourceId: requestSourceId(input.contract?.id, advanceId),
      moduleCode: '15_TAI_CHINH',
      brief: purpose,
      advKind: ADVANCE_REQUEST,
      advanceId,
      amount,
      contractId: input.contract?.id || '',
      contractCode: input.contract?.code || '',
      planId: input.planId || '',
      settleBy,
      updatedAt: now.toISOString()
    }
  };
}

export function settlementLinesProblem(lines: readonly SettlementLine[]): string | null {
  if (!lines.length) return 'Cần ít nhất một chứng từ chi.';
  if (lines.length > 40) return 'Tối đa 40 chứng từ mỗi lần quyết toán.';
  for (const [index, line] of lines.entries()) {
    const n = index + 1;
    if (!line.docNo.trim() || line.docNo.trim().length > 64) return `Dòng ${n}: cần số hóa đơn / chứng từ.`;
    if (!toIsoDay(line.docDate)) return `Dòng ${n}: ngày chứng từ không hợp lệ.`;
    if (!line.content.trim() || line.content.trim().length > 300) return `Dòng ${n}: cần nội dung chi.`;
    if (!EXPENSE_CATEGORIES.includes(line.category)) return `Dòng ${n}: chọn nhóm chi phí.`;
    if (!(line.amount > 0) || !Number.isInteger(line.amount) || line.amount > MAX_AMOUNT) return `Dòng ${n}: số tiền không hợp lệ.`;
  }
  return null;
}

export function buildSettlement(input: {
  request: AdvanceApproval;
  lines: SettlementLine[];
  requester: string;
  requesterUid: string;
  dept: string;
  now?: Date;
}): Gate<AdvanceApproval> {
  const { request } = input;
  if (request.advKind !== ADVANCE_REQUEST || request.status !== 'Đã phê duyệt' || !request.advanceId) {
    return { ok: false, message: 'Chỉ quyết toán đề nghị tạm ứng đã được duyệt.' };
  }
  if (!input.requesterUid) return { ok: false, message: 'Phiên đăng nhập không hợp lệ.' };
  const lines = input.lines.map((line) => ({
    docNo: line.docNo.trim(),
    docDate: toIsoDay(line.docDate),
    content: line.content.trim(),
    category: line.category,
    amount: Math.round(Number(line.amount))
  }));
  const problem = settlementLinesProblem(lines);
  if (problem) return { ok: false, message: problem };
  const spent = lines.reduce((sum, line) => sum + line.amount, 0);
  const now = input.now || new Date();
  return {
    ok: true,
    value: {
      id: `apr-advqt-${request.advanceId}-${now.getTime().toString(36)}`.slice(0, 128),
      title: `Quyết toán tạm ứng ${request.advanceId} — chi ${spent.toLocaleString('vi-VN')} đ / ứng ${Number(request.amount || 0).toLocaleString('vi-VN')} đ`.slice(0, 300),
      dept: input.dept || request.dept,
      requester: input.requester,
      requesterUid: input.requesterUid,
      entity: request.entity,
      status: 'Chờ phê duyệt',
      createdAt: now.toLocaleDateString('vi-VN'),
      sourceType: 'erp_finance_entries',
      sourceId: settlementSourceId(request.advanceId),
      moduleCode: '15_TAI_CHINH',
      brief: lines.map((l) => `${l.docNo} ${l.content}: ${l.amount.toLocaleString('vi-VN')}`).join('; ').slice(0, 2000),
      advKind: ADVANCE_SETTLEMENT,
      advanceId: request.advanceId,
      amount: spent,
      contractId: request.contractId || '',
      contractCode: request.contractCode || '',
      planId: request.planId || '',
      lines,
      updatedAt: now.toISOString()
    }
  };
}

export type AdvanceStage =
  | 'CHO_DUYET'
  | 'TU_CHOI'
  | 'CHO_CHI'
  | 'CHO_QUYET_TOAN'
  | 'CHO_DUYET_QUYET_TOAN'
  | 'CHO_GHI_SO'
  | 'CHO_HOAN_UNG'
  | 'CHO_CHI_BO_SUNG'
  | 'HOAN_TAT';

export const ADVANCE_STAGE_LABELS: Record<AdvanceStage, string> = {
  CHO_DUYET: 'Chờ duyệt tạm ứng',
  TU_CHOI: 'Bị từ chối',
  CHO_CHI: 'Đã duyệt — chờ Kế toán chi tạm ứng',
  CHO_QUYET_TOAN: 'Đã chi — chờ người ứng quyết toán',
  CHO_DUYET_QUYET_TOAN: 'Chờ duyệt quyết toán',
  CHO_GHI_SO: 'Quyết toán đã duyệt — chờ Kế toán ghi sổ',
  CHO_HOAN_UNG: 'Đã ghi sổ — chờ người ứng hoàn lại tiền thừa',
  CHO_CHI_BO_SUNG: 'Đã ghi sổ — chờ chi bổ sung phần thiếu',
  HOAN_TAT: 'Hoàn tất'
};

export interface AdvanceState {
  request: AdvanceApproval;
  advanceId: string;
  contractId: string;
  approvedAmount: number;
  /** Phiếu chi tạm ứng đã duyệt/đã chi. */
  paidOut: number;
  payoutPending: number;
  settlement: AdvanceApproval | null;
  spent: number;
  /** Dương: người ứng phải hoàn lại. Âm: công ty chi bổ sung. */
  difference: number;
  settled: number;
  refunded: number;
  toppedUp: number;
  topUpPending: number;
  stage: AdvanceStage;
  overdue: boolean;
  /** Chứng từ trên tờ quyết toán không còn khớp số đã duyệt (trường lines sửa được sau khi duyệt). */
  linesMismatch: boolean;
}

function booked(entry: AdvanceEntry): boolean {
  return entry.status === 'APPROVED' || entry.status === 'PAID';
}

function sum(entries: readonly AdvanceEntry[], role: AdvanceRole, predicate: (e: AdvanceEntry) => boolean): number {
  return entries
    .filter((e) => e.advanceRole === role && predicate(e))
    .reduce((acc, e) => acc + Math.max(0, Math.round(Number(e.amount) || 0)), 0);
}

export function advanceStates(
  approvals: readonly AdvanceApproval[],
  entries: readonly AdvanceEntry[],
  today: string
): AdvanceState[] {
  const requests = approvals.filter(
    (a) => a.advKind === ADVANCE_REQUEST && a.sourceType === 'erp_finance_entries' && parseRequestSource(a.sourceId)
  );
  return requests
    .map((request) => {
      const source = parseRequestSource(request.sourceId)!;
      const advanceId = source.advanceId;
      const mine = entries.filter((e) => e.advanceId === advanceId);
      const settlements = approvals
        .filter((a) => a.advKind === ADVANCE_SETTLEMENT && parseSettlementSource(a.sourceId) === advanceId)
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      const settlement =
        settlements.find((s) => s.status === 'Đã phê duyệt') || settlements.find((s) => s.status === 'Chờ phê duyệt') || settlements[0] || null;
      const approvedAmount = request.status === 'Đã phê duyệt' ? Math.round(Number(request.amount) || 0) : 0;
      const paidOut = sum(mine, 'PAYOUT', booked);
      const payoutPending = sum(mine, 'PAYOUT', (e) => e.status === 'PENDING');
      const spent = settlement?.status === 'Đã phê duyệt' ? Math.round(Number(settlement.amount) || 0) : 0;
      const settled = sum(mine, 'SETTLE', booked);
      const refunded = sum(mine, 'REFUND', booked);
      const toppedUp = sum(mine, 'TOPUP', booked);
      const topUpPending = sum(mine, 'TOPUP', (e) => e.status === 'PENDING');
      const difference = paidOut - spent;
      const linesTotal = (settlement?.lines || []).reduce((acc, l) => acc + (Number(l.amount) || 0), 0);
      const linesMismatch = Boolean(settlement && Math.round(linesTotal) !== Math.round(Number(settlement.amount) || 0));

      let stage: AdvanceStage;
      if (request.status === 'Từ chối') stage = 'TU_CHOI';
      else if (request.status !== 'Đã phê duyệt') stage = 'CHO_DUYET';
      else if (paidOut <= 0) stage = 'CHO_CHI';
      else if (!settlement || settlement.status === 'Từ chối') stage = 'CHO_QUYET_TOAN';
      else if (settlement.status !== 'Đã phê duyệt') stage = 'CHO_DUYET_QUYET_TOAN';
      else if (settled < spent) stage = 'CHO_GHI_SO';
      else if (difference > 0 && refunded < difference) stage = 'CHO_HOAN_UNG';
      else if (difference < 0 && toppedUp < -difference) stage = 'CHO_CHI_BO_SUNG';
      else stage = 'HOAN_TAT';

      const open = stage === 'CHO_QUYET_TOAN' || stage === 'CHO_DUYET_QUYET_TOAN';
      return {
        request,
        advanceId,
        contractId: source.contractId,
        approvedAmount,
        paidOut,
        payoutPending,
        settlement,
        spent,
        difference,
        settled,
        refunded,
        toppedUp,
        topUpPending,
        stage,
        overdue: open && Boolean(request.settleBy) && String(request.settleBy) < today,
        linesMismatch
      };
    })
    .sort((a, b) => String(b.request.updatedAt || '').localeCompare(String(a.request.updatedAt || '')));
}

// ---------------------------------------------------------------------------
// Chứng từ kế toán
// ---------------------------------------------------------------------------

function voucherCode(prefix: 'PC', today: string, stamp: number): string {
  return `${prefix}-${today.slice(0, 4)}-${stamp.toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(0, 64);
}

/**
 * Số chứng từ quyết toán / hoàn ứng suy từ mã tạm ứng, không theo giờ bấm. Ghi nhiều chứng từ mà mất mạng giữa chừng,
 * hoặc hai người cùng bấm ghi sổ, thì lần sau ghi đè đúng chứng từ cũ, không ghi Có 141 hai lần.
 */
function fixedCode(prefix: 'PT' | 'QT', today: string, advanceId: string, suffix: string): string {
  return `${prefix}-${today.slice(0, 4)}-${advanceId.replace(/^adv-/, '')}${suffix}`.slice(0, 64);
}

function cashPosting(input: {
  role: 'PAYOUT' | 'TOPUP' | 'REFUND';
  amount: number;
  method: 'Chuyển khoản Ngân hàng' | 'Tiền mặt';
  bankAccountId: string;
  banks: readonly BankSource[];
  accounts?: readonly { code: string; active?: boolean }[];
}): { ok: true; posting: ResolvedPosting } | { ok: false; error: string } {
  const bank = findBankSource(input.banks, input.bankAccountId);
  const moneyAccount = input.method === 'Tiền mặt' ? '1111' : bank?.ledgerAccount || '1121';
  const receipt = input.role === 'REFUND';
  return resolvePosting({
    draft: {
      currency: 'VND',
      exchangeRate: 1,
      originalAmount: input.amount,
      debitAccount: receipt ? moneyAccount : ADVANCE_ACCOUNT,
      creditAccount: receipt ? ADVANCE_ACCOUNT : moneyAccount,
      bankAccountId: input.bankAccountId,
      manualAccounts: true
    },
    method: input.method,
    vndAmount: input.amount,
    amountLocked: false,
    banks: input.banks,
    accounts: input.accounts,
    voucherKind: receipt ? 'PHIEU_THU' : 'PHIEU_CHI'
  });
}

/**
 * Phiếu chi tạm ứng hoặc chi bổ sung (Nợ 141). Lập ở trạng thái chờ, trình duyệt như phiếu chi thường
 * (tờ trình apr-exp-{id}, xem FinanceManager).
 */
export function buildAdvanceCashOut(input: {
  state: AdvanceState;
  role: 'PAYOUT' | 'TOPUP';
  method: 'Chuyển khoản Ngân hàng' | 'Tiền mặt';
  bankAccountId: string;
  banks: readonly BankSource[];
  /** Hệ thống tài khoản của pháp nhân, cần khi ngân hàng dùng mã con như 11211. */
  accounts?: readonly { code: string; active?: boolean }[];
  today: string;
  todayVi: string;
  now?: number;
}): Gate<AdvanceEntry> {
  const { state } = input;
  let amount = 0;
  if (input.role === 'PAYOUT') {
    if (state.stage !== 'CHO_CHI') return { ok: false, message: 'Chỉ chi tạm ứng khi đề nghị đã duyệt và chưa chi.' };
    if (state.payoutPending > 0) return { ok: false, message: 'Đã có phiếu chi tạm ứng đang chờ duyệt.' };
    amount = state.approvedAmount;
  } else {
    if (state.stage !== 'CHO_CHI_BO_SUNG') return { ok: false, message: 'Không có phần thiếu cần chi bổ sung.' };
    if (state.topUpPending > 0) return { ok: false, message: 'Đã có phiếu chi bổ sung đang chờ duyệt.' };
    amount = -state.difference - state.toppedUp;
  }
  if (!(amount > 0)) return { ok: false, message: 'Số tiền không hợp lệ.' };
  const resolved = cashPosting({ role: input.role, amount, method: input.method, bankAccountId: input.bankAccountId, banks: input.banks, accounts: input.accounts });
  if (!resolved.ok) return { ok: false, message: resolved.error };
  const stamp = input.now ?? Date.now();
  const code = voucherCode('PC', input.today, stamp);
  const req = state.request;
  return {
    ok: true,
    value: {
      id: `exp-adv-${stamp.toString(36)}-${input.role === 'PAYOUT' ? 'tu' : 'bs'}`,
      code,
      date: input.todayVi,
      category: 'Vận hành & Triển khai',
      recipient: req.requester,
      contractCode: req.contractCode || undefined,
      amount,
      method: input.method,
      note: `${input.role === 'PAYOUT' ? 'Chi tạm ứng' : 'Chi bổ sung quyết toán tạm ứng'} ${state.advanceId}: ${req.brief || ''}`.slice(0, 2000),
      approvedBy: '',
      status: 'PENDING',
      entity: req.entity || 'MIG',
      voucherKind: 'PHIEU_CHI',
      updatedAt: new Date(stamp).toISOString(),
      advanceId: state.advanceId,
      advanceRole: input.role,
      ...postingFields(resolved.posting, input.today)
    }
  };
}

/**
 * Bút toán quyết toán (Nợ TK chi phí theo nhóm / Có 141) và phiếu thu hoàn ứng (Nợ 1111 / Có 141) nếu tiền ứng thừa.
 * Chỉ người duyệt được tiền (Kế toán trưởng / Ban TGĐ) ghi; chứng từ ghi thẳng trạng thái đã duyệt vì quyết toán đã được
 * duyệt ở tờ trình. Rules erp_finance_entries chỉ cho người có quyền xác nhận tiền tạo chứng từ APPROVED.
 */
export function buildSettlementEntries(input: {
  state: AdvanceState;
  today: string;
  todayVi: string;
  approver: string;
  refundNow: boolean;
  now?: number;
}): Gate<AdvanceEntry[]> {
  const { state } = input;
  if (state.stage !== 'CHO_GHI_SO' || !state.settlement) return { ok: false, message: 'Chưa có quyết toán đã duyệt chờ ghi sổ.' };
  if (state.linesMismatch) return { ok: false, message: 'Chứng từ trên tờ quyết toán đã bị sửa sau khi duyệt. Lập quyết toán lại.' };
  const req = state.request;
  const groups = new Map<ERPExpense['category'], number>();
  for (const line of state.settlement.lines || []) {
    groups.set(line.category, (groups.get(line.category) || 0) + Math.round(Number(line.amount) || 0));
  }
  const stamp = input.now ?? Date.now();
  const entries: AdvanceEntry[] = [];
  let i = 0;
  for (const [category, amount] of groups) {
    if (!(amount > 0)) continue;
    i += 1;
    entries.push({
      id: `exp-advqt-${state.advanceId}-${i}`,
      code: fixedCode('QT', input.today, state.advanceId, `-${i}`),
      date: input.todayVi,
      category,
      recipient: req.requester,
      contractCode: req.contractCode || undefined,
      amount,
      // Không chi tiền: TK Có là 141, không gắn tài khoản ngân hàng nên không lên sổ tiền gửi.
      method: 'Tiền mặt',
      note: `Quyết toán tạm ứng ${state.advanceId} (${category}). Chứng từ: ${(state.settlement.lines || [])
        .filter((l) => l.category === category)
        .map((l) => l.docNo)
        .join(', ')}`.slice(0, 2000),
      approvedBy: input.approver,
      status: 'APPROVED',
      entity: req.entity || 'MIG',
      voucherKind: 'PHIEU_CHI',
      kind: 'ADVANCE_SETTLEMENT',
      updatedAt: new Date(stamp).toISOString(),
      advanceId: state.advanceId,
      advanceRole: 'SETTLE',
      debitAccount: expenseDebitAccount(category),
      creditAccount: ADVANCE_ACCOUNT,
      bankAccountId: '',
      currency: 'VND',
      exchangeRate: 1,
      originalAmount: amount,
      entryDate: input.today
    });
  }
  if (!entries.length) return { ok: false, message: 'Quyết toán không có số tiền.' };
  if (input.refundNow && state.difference > 0) {
    const refund = refundEntry({ state, amount: state.difference, today: input.today, todayVi: input.todayVi, approver: input.approver, stamp });
    if (!refund.ok) return refund;
    entries.push(refund.value);
  }
  return { ok: true, value: entries };
}

function refundEntry(input: {
  state: AdvanceState;
  amount: number;
  today: string;
  todayVi: string;
  approver: string;
  stamp: number;
}): Gate<AdvanceEntry> {
  const { state } = input;
  const req = state.request;
  const resolved = cashPosting({ role: 'REFUND', amount: input.amount, method: 'Tiền mặt', bankAccountId: '', banks: [] });
  if (!resolved.ok) return { ok: false, message: resolved.error };
  return {
    ok: true,
    value: {
      // Không dùng tiền tố ptj-{mã}: đó là dòng định khoản của phiếu thu khách hàng (erp_payments).
      id: `exp-advht-${state.advanceId}`,
      code: fixedCode('PT', input.today, state.advanceId, '-hu'),
      date: input.todayVi,
      partnerName: req.requester,
      recipient: req.requester,
      contractCode: req.contractCode || undefined,
      amount: input.amount,
      method: 'Tiền mặt',
      note: `Thu hoàn tạm ứng thừa ${state.advanceId}`,
      approvedBy: input.approver,
      status: 'APPROVED',
      entity: req.entity || 'MIG',
      voucherKind: 'PHIEU_THU',
      kind: 'ADVANCE_REFUND',
      updatedAt: new Date(input.stamp).toISOString(),
      advanceId: state.advanceId,
      advanceRole: 'REFUND',
      ...postingFields(resolved.posting, input.today)
    }
  };
}

/** Phiếu thu hoàn ứng lập riêng khi người ứng nộp lại tiền sau khi đã ghi sổ quyết toán. */
export function buildRefundEntry(input: { state: AdvanceState; today: string; todayVi: string; approver: string; now?: number }): Gate<AdvanceEntry> {
  const { state } = input;
  if (state.stage !== 'CHO_HOAN_UNG') return { ok: false, message: 'Không có tiền tạm ứng thừa cần thu lại.' };
  const amount = state.difference - state.refunded;
  if (!(amount > 0)) return { ok: false, message: 'Không có tiền tạm ứng thừa cần thu lại.' };
  return refundEntry({ state, amount, today: input.today, todayVi: input.todayVi, approver: input.approver, stamp: input.now ?? Date.now() });
}
