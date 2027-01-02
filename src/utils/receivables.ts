/**
 * Công nợ phải thu theo hợp đồng: tuổi nợ, nhắc nợ, biên bản đối chiếu công nợ.
 * Lưu đồ V10.03 giai đoạn IX (đơn MIG) / X (đơn R&D): "P.KD trao đổi với khách hàng, thống nhất hoá đơn KH,
 * báo cáo giao hàng và công nợ hai bên"; giai đoạn VIII.1 / IX.1: "Yêu cầu thanh toán".
 *
 * Chỉ tính và hiển thị, không ghi gì. Nguồn số:
 * - Đã thu: contract.paidAmount (cập nhật khi Kế toán trưởng xác nhận phiếu thu, đã trừ phiếu hoàn tiền).
 * - Lịch thu: đề nghị thanh toán theo đợt trên hợp đồng (paymentRequests) và đề nghị thu tiền KD08 (erp_payments có hạn,
 *   không gắn đề nghị trên hợp đồng).
 * - Giảm trừ công nợ: tờ trình giảm trừ (sau giao hàng) đã được Kế toán trưởng / Ban TGĐ duyệt, xem afterSale.ts.
 */
import { escapeHtmlStrict } from '../config/company';
import { contractInForce, type InForceContract } from './contractInForce';
import { isConfirmedReceipt } from './financeReceipt';
import type { XlsxRow } from './xlsxExport';

export type AgingBucket = 'CURRENT' | 'D1_30' | 'D31_60' | 'D61_90' | 'D90_PLUS';

export const AGING_BUCKETS: AgingBucket[] = ['CURRENT', 'D1_30', 'D31_60', 'D61_90', 'D90_PLUS'];

export const AGING_LABELS: Record<AgingBucket, string> = {
  CURRENT: 'Trong hạn',
  D1_30: 'Quá hạn 1–30 ngày',
  D31_60: 'Quá hạn 31–60 ngày',
  D61_90: 'Quá hạn 61–90 ngày',
  D90_PLUS: 'Quá hạn trên 90 ngày'
};

export interface ReceivableContract {
  id: string;
  code: string;
  entity: string;
  customerId?: string;
  partnerName: string;
  value: number;
  paidAmount: number;
  status?: string;
  approvalStatus?: string;
  signDate?: string;
  paymentRequests?: Array<{
    id: string;
    code?: string;
    batchNumber?: number;
    milestoneName?: string;
    dueDate?: string;
    requestedAmount?: number;
    status?: string;
  }>;
  partyASignature?: InForceContract['partyASignature'];
  partyBSignature?: InForceContract['partyBSignature'];
  signedCopyAttachment?: string;
  contractFiles?: InForceContract['contractFiles'];
}

export interface ReceivablePayment {
  id?: string;
  code?: string;
  date?: string;
  dueDate?: string;
  contractId?: string;
  amount?: number;
  milestone?: string;
  paymentRequestId?: string;
  paymentType?: string;
  accountingStatus?: string;
  status?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  confirmedAt?: string;
}

/** Giảm trừ công nợ đã duyệt, cộng dồn theo hợp đồng. */
export interface ReceivableCredit {
  contractId: string;
  amount: number;
  code?: string;
  note?: string;
  approvedAt?: string;
}

export interface AgedItem {
  id: string;
  source: 'PAYMENT_REQUEST' | 'SALES_REQUEST';
  label: string;
  /** YYYY-MM-DD, rỗng nếu đề nghị không có hạn đọc được. */
  dueDate: string;
  amount: number;
  remaining: number;
  daysPastDue: number;
  bucket: AgingBucket;
}

export interface ContractAging {
  contractId: string;
  contractCode: string;
  entity: string;
  customerKey: string;
  customerName: string;
  salesOwner: string;
  contractValue: number;
  paid: number;
  credits: number;
  outstanding: number;
  buckets: Record<AgingBucket, number>;
  /** Phần còn nợ chưa có đề nghị thanh toán (chưa có hạn). Tính vào "Trong hạn". */
  unscheduled: number;
  items: AgedItem[];
  maxDaysPastDue: number;
}

export interface CustomerAging {
  customerKey: string;
  /** Mỗi pháp nhân bán hàng là một sổ công nợ riêng: một khách mua của hai pháp nhân thành hai dòng. */
  entity: string;
  customerName: string;
  salesOwners: string[];
  contracts: ContractAging[];
  outstanding: number;
  buckets: Record<AgingBucket, number>;
  unscheduled: number;
  maxDaysPastDue: number;
}

const DAY_MS = 86_400_000;

function emptyBuckets(): Record<AgingBucket, number> {
  return { CURRENT: 0, D1_30: 0, D31_60: 0, D61_90: 0, D90_PLUS: 0 };
}

function amountOf(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function validDay(y: number, m: number, d: number): string {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Đọc ngày dạng DD/MM/YYYY, YYYY-MM-DD, "YYYY-MM-DD HH:mm" hoặc ISO. Sai dạng trả ''. */
export function toIsoDay(value: string | undefined | null): string {
  const text = String(value || '').trim();
  if (!text) return '';
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return validDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const vi = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (vi) return validDay(Number(vi[3]), Number(vi[2]), Number(vi[1]));
  return '';
}

/** Số ngày từ `from` tới `to` (YYYY-MM-DD). Dương khi `to` sau `from`. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / DAY_MS);
}

export function bucketFor(daysPastDue: number): AgingBucket {
  if (daysPastDue <= 0) return 'CURRENT';
  if (daysPastDue <= 30) return 'D1_30';
  if (daysPastDue <= 60) return 'D31_60';
  if (daysPastDue <= 90) return 'D61_90';
  return 'D90_PLUS';
}

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD. */
export function vietnamTodayIso(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 7 * 3600_000);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

export function isoToVi(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Hợp đồng chưa ký hoặc bị từ chối chưa phát sinh công nợ (src/utils/contractInForce.ts). */
export function isReceivableContract(contract: InForceContract): boolean {
  return contractInForce(contract);
}

function isRejected(payment: ReceivablePayment): boolean {
  return payment.accountingStatus === 'REJECTED' || payment.status === 'REJECTED';
}

interface ScheduleRow {
  id: string;
  source: AgedItem['source'];
  label: string;
  dueDate: string;
  amount: number;
  settled: boolean;
}

/**
 * Tuổi nợ một hợp đồng.
 * 1. Đợt đã thu (đề nghị PAID, đề nghị KD08 đã xác nhận) trừ trước vào tiền đã thu.
 * 2. Phần đã thu còn lại cộng giảm trừ đã duyệt trừ dần vào các đợt còn mở, đợt hạn sớm trước.
 * 3. Phần còn nợ của từng đợt xếp vào nhóm tuổi theo số ngày quá hạn tại ngày xem.
 * 4. Còn nợ mà chưa có đợt nào (chưa lập đề nghị) ghi "chưa có hạn", cộng vào Trong hạn.
 */
export function contractAging(
  contract: ReceivableContract,
  input: {
    asOf: string;
    payments?: readonly ReceivablePayment[];
    credits?: number;
    customerName?: string;
    customerKey?: string;
    salesOwner?: string;
  }
): ContractAging {
  const value = amountOf(contract.value);
  const paid = amountOf(contract.paidAmount);
  const credits = amountOf(input.credits);
  const outstanding = Math.max(0, value - paid - credits);
  const requestIds = new Set((contract.paymentRequests || []).map((pr) => pr.id));

  const rows: ScheduleRow[] = [];
  for (const pr of contract.paymentRequests || []) {
    if (pr.status === 'REJECTED') continue;
    const amount = amountOf(pr.requestedAmount);
    if (!amount) continue;
    rows.push({
      id: pr.id,
      source: 'PAYMENT_REQUEST',
      label: [pr.code, pr.batchNumber ? `đợt ${pr.batchNumber}` : '', pr.milestoneName].filter(Boolean).join(' · '),
      dueDate: toIsoDay(pr.dueDate),
      amount,
      settled: pr.status === 'PAID'
    });
  }
  for (const payment of input.payments || []) {
    if (payment.contractId !== contract.id) continue;
    if (!payment.dueDate || isRejected(payment)) continue;
    if (payment.paymentType === 'REFUND' || payment.paymentType === 'ADJUSTMENT') continue;
    if (payment.paymentRequestId && requestIds.has(payment.paymentRequestId)) continue;
    const amount = amountOf(payment.amount);
    if (!amount) continue;
    rows.push({
      id: payment.id || payment.code || `pay-${rows.length}`,
      source: 'SALES_REQUEST',
      label: [payment.code, payment.milestone].filter(Boolean).join(' · '),
      dueDate: toIsoDay(payment.dueDate),
      amount,
      settled: isConfirmedReceipt(payment)
    });
  }

  let pool = paid;
  for (const row of rows) {
    if (row.settled) pool -= row.amount;
  }
  pool = Math.max(0, pool) + credits;

  const open = rows
    .filter((row) => !row.settled)
    .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31') || a.id.localeCompare(b.id));
  const remaining = new Map<string, number>();
  for (const row of open) {
    const cover = Math.min(pool, row.amount);
    pool -= cover;
    remaining.set(row.id, row.amount - cover);
  }
  // Lịch thu vượt số còn nợ (ví dụ đã có phụ lục giảm giá trị): bớt từ đợt hạn muộn nhất.
  let excess = open.reduce((sum, row) => sum + (remaining.get(row.id) || 0), 0) - outstanding;
  for (let i = open.length - 1; i >= 0 && excess > 0; i--) {
    const current = remaining.get(open[i].id) || 0;
    const cut = Math.min(current, excess);
    remaining.set(open[i].id, current - cut);
    excess -= cut;
  }

  const buckets = emptyBuckets();
  const items: AgedItem[] = [];
  let scheduled = 0;
  let maxDaysPastDue = 0;
  for (const row of open) {
    const left = remaining.get(row.id) || 0;
    if (left <= 0) continue;
    const daysPastDue = row.dueDate ? daysBetween(row.dueDate, input.asOf) : 0;
    const bucket = bucketFor(daysPastDue);
    buckets[bucket] += left;
    scheduled += left;
    maxDaysPastDue = Math.max(maxDaysPastDue, daysPastDue);
    items.push({
      id: row.id,
      source: row.source,
      label: row.label || 'Đề nghị thanh toán',
      dueDate: row.dueDate,
      amount: row.amount,
      remaining: left,
      daysPastDue,
      bucket
    });
  }
  const unscheduled = Math.max(0, outstanding - scheduled);
  buckets.CURRENT += unscheduled;

  return {
    contractId: contract.id,
    contractCode: contract.code,
    entity: contract.entity,
    customerKey: input.customerKey || contract.customerId || contract.partnerName,
    customerName: input.customerName || contract.partnerName,
    salesOwner: input.salesOwner || '',
    contractValue: value,
    paid,
    credits,
    outstanding,
    buckets,
    unscheduled,
    items,
    maxDaysPastDue
  };
}

/** Hợp đồng khách đã trả (cộng giảm trừ đã duyệt) nhiều hơn giá trị: công ty còn nợ lại khách. */
export interface OverpaidContract {
  contractId: string;
  contractCode: string;
  entity: string;
  customerName: string;
  amount: number;
}

export interface AgingReport {
  asOf: string;
  contracts: ContractAging[];
  customers: CustomerAging[];
  /** Không bù trừ vào nợ của hợp đồng khác. */
  overpaid: OverpaidContract[];
  totals: { outstanding: number; buckets: Record<AgingBucket, number>; unscheduled: number; overdue: number };
}

/** Người phụ trách: người phụ trách khách (KD01) trước, rồi người phụ trách bàn giao dự án. */
export function salesOwnerFor(
  contract: Pick<ReceivableContract, 'id' | 'code' | 'customerId' | 'partnerName'>,
  customers: ReadonlyArray<{ id: string; name?: string; assignedTo?: string }>,
  handovers: ReadonlyArray<{ contractId?: string; contractCode?: string; salesOwner?: string }>
): string {
  const customer =
    (contract.customerId && customers.find((c) => c.id === contract.customerId)) ||
    customers.find((c) => (c.name || '').trim() && c.name === contract.partnerName);
  const fromCustomer = (customer?.assignedTo || '').trim();
  if (fromCustomer) return fromCustomer;
  const handover = handovers.find((h) => h.contractId === contract.id || (h.contractCode && h.contractCode === contract.code));
  return (handover?.salesOwner || '').trim();
}

export function creditsByContract(credits: readonly ReceivableCredit[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const credit of credits) {
    const amount = amountOf(credit.amount);
    if (!credit.contractId || !amount) continue;
    map.set(credit.contractId, (map.get(credit.contractId) || 0) + amount);
  }
  return map;
}

export function agingReport(input: {
  asOf: string;
  contracts: readonly ReceivableContract[];
  payments?: readonly ReceivablePayment[];
  credits?: readonly ReceivableCredit[];
  customers?: ReadonlyArray<{ id: string; name?: string; assignedTo?: string }>;
  handovers?: ReadonlyArray<{ contractId?: string; contractCode?: string; salesOwner?: string }>;
  includeSettled?: boolean;
}): AgingReport {
  const credit = creditsByContract(input.credits || []);
  const customers = input.customers || [];
  const handovers = input.handovers || [];
  const all = input.contracts
    .filter(isReceivableContract)
    .map((contract) => {
      const customer =
        (contract.customerId && customers.find((c) => c.id === contract.customerId)) || undefined;
      return contractAging(contract, {
        asOf: input.asOf,
        payments: input.payments,
        credits: credit.get(contract.id) || 0,
        customerKey: contract.customerId || contract.partnerName,
        customerName: customer?.name || contract.partnerName,
        salesOwner: salesOwnerFor(contract, customers, handovers)
      });
    });
  // Hợp đồng khung chưa có giá trị thì chưa biết thừa hay thiếu.
  const overpaid: OverpaidContract[] = all
    .filter((row) => row.contractValue > 0)
    .map((row) => ({
      contractId: row.contractId,
      contractCode: row.contractCode,
      entity: row.entity,
      customerName: row.customerName,
      amount: row.paid + row.credits - row.contractValue
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const rows = all
    .filter((row) => input.includeSettled || row.outstanding > 0)
    .sort((a, b) => b.maxDaysPastDue - a.maxDaysPastDue || b.outstanding - a.outstanding);

  const groups = new Map<string, CustomerAging>();
  const totals = { outstanding: 0, buckets: emptyBuckets(), unscheduled: 0, overdue: 0 };
  for (const row of rows) {
    const entity = row.entity || 'MIG';
    const groupKey = `${entity}|${row.customerKey}`;
    const group =
      groups.get(groupKey) ||
      ({
        customerKey: row.customerKey,
        entity,
        customerName: row.customerName,
        salesOwners: [],
        contracts: [],
        outstanding: 0,
        buckets: emptyBuckets(),
        unscheduled: 0,
        maxDaysPastDue: 0
      } as CustomerAging);
    group.contracts.push(row);
    group.outstanding += row.outstanding;
    group.unscheduled += row.unscheduled;
    group.maxDaysPastDue = Math.max(group.maxDaysPastDue, row.maxDaysPastDue);
    if (row.salesOwner && !group.salesOwners.includes(row.salesOwner)) group.salesOwners.push(row.salesOwner);
    for (const bucket of AGING_BUCKETS) {
      group.buckets[bucket] += row.buckets[bucket];
      totals.buckets[bucket] += row.buckets[bucket];
    }
    totals.outstanding += row.outstanding;
    totals.unscheduled += row.unscheduled;
    groups.set(groupKey, group);
  }
  totals.overdue = totals.outstanding - totals.buckets.CURRENT;
  const customerRows = [...groups.values()].sort(
    (a, b) => b.maxDaysPastDue - a.maxDaysPastDue || b.outstanding - a.outstanding
  );
  return { asOf: input.asOf, contracts: rows, customers: customerRows, overpaid, totals };
}

export type ReminderLevel = 'OVERDUE' | 'DUE_TODAY' | 'DUE_SOON';

export const REMINDER_LABELS: Record<ReminderLevel, string> = {
  OVERDUE: 'Quá hạn',
  DUE_TODAY: 'Đến hạn hôm nay',
  DUE_SOON: 'Sắp đến hạn'
};

export interface ReceivableReminder {
  key: string;
  level: ReminderLevel;
  contractId: string;
  contractCode: string;
  entity: string;
  customerName: string;
  salesOwner: string;
  label: string;
  dueDate: string;
  remaining: number;
  daysPastDue: number;
}

/** Nhắc nợ: đợt đã quá hạn, đến hạn hôm nay, hoặc còn tối đa `soonDays` ngày nữa đến hạn. */
export function receivableReminders(report: Pick<AgingReport, 'contracts'>, soonDays = 7): ReceivableReminder[] {
  const list: ReceivableReminder[] = [];
  for (const row of report.contracts) {
    for (const item of row.items) {
      if (!item.dueDate || item.remaining <= 0) continue;
      let level: ReminderLevel | null = null;
      if (item.daysPastDue > 0) level = 'OVERDUE';
      else if (item.daysPastDue === 0) level = 'DUE_TODAY';
      else if (-item.daysPastDue <= soonDays) level = 'DUE_SOON';
      if (!level) continue;
      list.push({
        key: `${row.contractId}:${item.id}`,
        level,
        contractId: row.contractId,
        contractCode: row.contractCode,
        entity: row.entity,
        customerName: row.customerName,
        salesOwner: row.salesOwner,
        label: item.label,
        dueDate: item.dueDate,
        remaining: item.remaining,
        daysPastDue: item.daysPastDue
      });
    }
  }
  const order: Record<ReminderLevel, number> = { OVERDUE: 0, DUE_TODAY: 1, DUE_SOON: 2 };
  return list.sort((a, b) => order[a.level] - order[b.level] || b.daysPastDue - a.daysPastDue);
}

export interface ReminderViewer {
  fullName?: string;
  role?: string;
  departmentCode?: string;
  status?: string;
  extraDeptUntil?: Record<string, number>;
}

/**
 * Ai nhận nhắc nợ: Kế toán, Ban TGĐ, quản trị và Trưởng phòng KD thấy hết (trong pháp nhân đang xem);
 * nhân sự Kinh doanh chỉ thấy khoản của khách mình phụ trách (so theo họ tên như ô "Người phụ trách" ở KD01).
 */
export function remindersForViewer(
  reminders: readonly ReceivableReminder[],
  viewer: ReminderViewer | null | undefined,
  isSalesMember: boolean
): ReceivableReminder[] {
  if (!viewer || viewer.status === 'LOCKED' || viewer.status === 'DELETED') return [];
  const all =
    viewer.role === 'SUPREME_ADMIN' ||
    viewer.departmentCode === 'BAN_TONG_GIAM_DOC' ||
    viewer.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN' ||
    (viewer.role === 'DEPT_HEAD' && viewer.departmentCode === 'PHONG_KINH_DOANH');
  if (all) return [...reminders];
  if (!isSalesMember) return [];
  const me = (viewer.fullName || '').trim().toLowerCase();
  if (!me) return [];
  return reminders.filter((item) => item.salesOwner.trim().toLowerCase() === me);
}

// ---------------------------------------------------------------------------
// Biên bản đối chiếu công nợ
// ---------------------------------------------------------------------------

export interface StatementReceipt {
  code: string;
  date: string;
  contractCode: string;
  amount: number;
  invoiceNumber: string;
}

export interface StatementLine {
  contractCode: string;
  signDate: string;
  contractValue: number;
  paid: number;
  credits: number;
  outstanding: number;
  overdue: number;
}

export interface ReconciliationStatement {
  asOf: string;
  entity: string;
  customerName: string;
  lines: StatementLine[];
  receipts: StatementReceipt[];
  totals: { contractValue: number; paid: number; credits: number; outstanding: number; overdue: number };
}

export function buildReconciliationStatement(input: {
  asOf: string;
  entity: string;
  customer: CustomerAging;
  contracts: readonly ReceivableContract[];
  payments?: readonly (ReceivablePayment & { contractCode?: string })[];
}): ReconciliationStatement {
  const ids = new Set(input.customer.contracts.map((row) => row.contractId));
  const lines: StatementLine[] = input.customer.contracts.map((row) => {
    const contract = input.contracts.find((c) => c.id === row.contractId);
    return {
      contractCode: row.contractCode,
      signDate: contract?.signDate || '',
      contractValue: row.contractValue,
      paid: row.paid,
      credits: row.credits,
      outstanding: row.outstanding,
      overdue: row.outstanding - row.buckets.CURRENT
    };
  });
  const codeOf = new Map(input.contracts.map((c) => [c.id, c.code]));
  const receipts: StatementReceipt[] = (input.payments || [])
    .filter((p) => p.contractId && ids.has(p.contractId) && isConfirmedReceipt(p))
    .filter((p) => {
      const day = toIsoDay(p.date) || toIsoDay(p.confirmedAt);
      return !day || day <= input.asOf;
    })
    .map((p) => ({
      code: p.code || p.id || '',
      date: p.date || '',
      contractCode: codeOf.get(p.contractId || '') || p.contractCode || '',
      amount: p.paymentType === 'REFUND' ? -amountOf(p.amount) : amountOf(p.amount),
      invoiceNumber: p.invoiceNumber || ''
    }))
    .sort((a, b) => (toIsoDay(a.date) || '').localeCompare(toIsoDay(b.date) || ''));
  const totals = lines.reduce(
    (acc, line) => ({
      contractValue: acc.contractValue + line.contractValue,
      paid: acc.paid + line.paid,
      credits: acc.credits + line.credits,
      outstanding: acc.outstanding + line.outstanding,
      overdue: acc.overdue + line.overdue
    }),
    { contractValue: 0, paid: 0, credits: 0, outstanding: 0, overdue: 0 }
  );
  return {
    asOf: input.asOf,
    entity: input.entity,
    customerName: input.customer.customerName,
    lines,
    receipts,
    totals
  };
}

function vnd(value: number): string {
  return Math.round(value || 0).toLocaleString('vi-VN');
}

/** HTML biên bản đối chiếu công nợ khổ A4 (in hoặc lưu PDF). Mọi chuỗi đều được escape. */
export function buildReconciliationHtml(
  statement: ReconciliationStatement,
  company: { name: string; address: string; taxId: string; representativeName?: string; chiefAccountant?: string }
): string {
  const e = escapeHtmlStrict;
  const lineRows = statement.lines
    .map(
      (line, index) => `<tr>
        <td style="text-align:center;">${index + 1}</td>
        <td>${e(line.contractCode)}</td>
        <td style="text-align:center;">${e(line.signDate)}</td>
        <td style="text-align:right;">${vnd(line.contractValue)}</td>
        <td style="text-align:right;">${vnd(line.paid)}</td>
        <td style="text-align:right;">${vnd(line.credits)}</td>
        <td style="text-align:right;font-weight:bold;">${vnd(line.outstanding)}</td>
        <td style="text-align:right;">${vnd(line.overdue)}</td>
      </tr>`
    )
    .join('');
  const receiptRows = statement.receipts.length
    ? statement.receipts
        .map(
          (r, index) => `<tr>
          <td style="text-align:center;">${index + 1}</td>
          <td>${e(r.code)}</td>
          <td style="text-align:center;">${e(r.date)}</td>
          <td>${e(r.contractCode)}</td>
          <td>${e(r.invoiceNumber)}</td>
          <td style="text-align:right;">${vnd(r.amount)}</td>
        </tr>`
        )
        .join('')
    : '<tr><td colspan="6" style="text-align:center;font-style:italic;">Chưa có khoản thu đã xác nhận</td></tr>';
  const t = statement.totals;
  return `<style>
    .rec td, .rec th { font-size: 11pt; padding: 3px 5px; }
    .rec th { background: #f1f5f9; }
    .rec-title { text-align: center; font-size: 17pt; font-weight: bold; margin: 12px 0 2px; }
    .rec-center { text-align: center; margin: 2px 0; }
  </style>
  <table class="no-border">
    <tr><td style="width:60%;font-weight:bold;">${e(company.name)}</td><td style="text-align:right;font-style:italic;">Pháp nhân: ${e(statement.entity)}</td></tr>
    <tr><td>Địa chỉ: ${e(company.address)}</td><td style="text-align:right;">MST: ${e(company.taxId)}</td></tr>
  </table>
  <p class="rec-title">BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ</p>
  <p class="rec-center" style="font-style:italic;">Số liệu tính đến ngày ${e(isoToVi(statement.asOf))}</p>
  <p><strong>Bên A (Bên bán):</strong> ${e(company.name)}</p>
  <p><strong>Bên B (Bên mua):</strong> ${e(statement.customerName)}</p>
  <p>Hai bên cùng đối chiếu công nợ phát sinh theo các hợp đồng dưới đây (đơn vị: đồng Việt Nam):</p>
  <table class="rec">
    <thead><tr>
      <th>STT</th><th>Hợp đồng</th><th>Ngày ký</th><th>Giá trị hợp đồng</th><th>Đã thanh toán</th>
      <th>Giảm trừ</th><th>Còn phải thu</th><th>Trong đó quá hạn</th>
    </tr></thead>
    <tbody>${lineRows}
      <tr style="font-weight:bold;">
        <td colspan="3" style="text-align:center;">Tổng cộng</td>
        <td style="text-align:right;">${vnd(t.contractValue)}</td>
        <td style="text-align:right;">${vnd(t.paid)}</td>
        <td style="text-align:right;">${vnd(t.credits)}</td>
        <td style="text-align:right;">${vnd(t.outstanding)}</td>
        <td style="text-align:right;">${vnd(t.overdue)}</td>
      </tr>
    </tbody>
  </table>
  <p style="margin-top:10px;"><strong>Chi tiết các khoản Bên B đã thanh toán (đã được Bên A xác nhận):</strong></p>
  <table class="rec">
    <thead><tr><th>STT</th><th>Phiếu thu</th><th>Ngày</th><th>Hợp đồng</th><th>Số hóa đơn</th><th>Số tiền</th></tr></thead>
    <tbody>${receiptRows}</tbody>
  </table>
  <p style="margin-top:10px;">Kết luận: tính đến ngày ${e(isoToVi(statement.asOf))}, Bên B còn phải thanh toán cho Bên A số tiền
    <strong>${vnd(t.outstanding)} đồng</strong>.</p>
  <p>Ý kiến của Bên B: &#9744; Đồng ý với số liệu trên &nbsp;&nbsp; &#9744; Không đồng ý, chênh lệch: ....................................... đồng</p>
  <p>Lý do chênh lệch (nếu có): ..........................................................................................................................</p>
  <p style="font-style:italic;">Biên bản lập thành 02 bản, mỗi bên giữ 01 bản. Trong vòng 07 ngày kể từ ngày nhận, nếu Bên B không có ý kiến
    phản hồi thì số liệu trên được coi là đã được xác nhận.</p>
  <table class="no-border" style="margin-top:14px;">
    <tr>
      <td style="width:50%;text-align:center;font-weight:bold;">ĐẠI DIỆN BÊN A</td>
      <td style="width:50%;text-align:center;font-weight:bold;">ĐẠI DIỆN BÊN B</td>
    </tr>
    <tr>
      <td style="text-align:center;font-style:italic;">Kế toán trưởng &nbsp;&nbsp;&nbsp; Giám đốc<br/>(Ký, họ tên, đóng dấu)</td>
      <td style="text-align:center;font-style:italic;">Kế toán &nbsp;&nbsp;&nbsp; Giám đốc<br/>(Ký, họ tên, đóng dấu)</td>
    </tr>
    <tr><td style="height:80px;"></td><td></td></tr>
    <tr>
      <td style="text-align:center;font-weight:bold;">${e(company.chiefAccountant || '')} &nbsp;&nbsp;&nbsp; ${e(company.representativeName || '')}</td>
      <td></td>
    </tr>
  </table>`;
}

export function reconciliationXlsxRows(statement: ReconciliationStatement, companyName: string): XlsxRow[] {
  const rows: XlsxRow[] = [
    ['BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ'],
    ['Bên A (bên bán)', companyName],
    ['Bên B (bên mua)', statement.customerName],
    ['Số liệu tính đến ngày', isoToVi(statement.asOf)],
    [],
    ['STT', 'Hợp đồng', 'Ngày ký', 'Giá trị hợp đồng', 'Đã thanh toán', 'Giảm trừ', 'Còn phải thu', 'Trong đó quá hạn']
  ];
  statement.lines.forEach((line, index) =>
    rows.push([
      index + 1,
      line.contractCode,
      line.signDate,
      line.contractValue,
      line.paid,
      line.credits,
      line.outstanding,
      line.overdue
    ])
  );
  const t = statement.totals;
  rows.push(['', 'Tổng cộng', '', t.contractValue, t.paid, t.credits, t.outstanding, t.overdue]);
  rows.push([]);
  rows.push(['Chi tiết khoản đã thanh toán']);
  rows.push(['STT', 'Phiếu thu', 'Ngày', 'Hợp đồng', 'Số hóa đơn', 'Số tiền']);
  statement.receipts.forEach((r, index) => rows.push([index + 1, r.code, r.date, r.contractCode, r.invoiceNumber, r.amount]));
  rows.push([]);
  rows.push(['Ý kiến Bên B', 'Đồng ý / Không đồng ý — chênh lệch:']);
  return rows;
}

export function agingXlsxRows(report: AgingReport): XlsxRow[] {
  const rows: XlsxRow[] = [
    [`Tuổi nợ phải thu tính đến ${isoToVi(report.asOf)}`],
    [
      'Khách hàng',
      'Hợp đồng',
      'Pháp nhân',
      'Người phụ trách',
      'Giá trị HĐ',
      'Đã thu',
      'Giảm trừ',
      'Còn phải thu',
      ...AGING_BUCKETS.map((b) => AGING_LABELS[b]),
      'Trong đó chưa có hạn'
    ]
  ];
  for (const row of report.contracts) {
    rows.push([
      row.customerName,
      row.contractCode,
      row.entity,
      row.salesOwner,
      row.contractValue,
      row.paid,
      row.credits,
      row.outstanding,
      ...AGING_BUCKETS.map((b) => row.buckets[b]),
      row.unscheduled
    ]);
  }
  rows.push([
    'Tổng cộng',
    '',
    '',
    '',
    '',
    '',
    '',
    report.totals.outstanding,
    ...AGING_BUCKETS.map((b) => report.totals.buckets[b]),
    report.totals.unscheduled
  ]);
  if (report.overpaid.length) {
    rows.push([], ['Khách đã trả thừa (công ty còn nợ lại khách)'], ['Khách hàng', 'Hợp đồng', 'Pháp nhân', 'Số trả thừa']);
    for (const row of report.overpaid) rows.push([row.customerName, row.contractCode, row.entity, row.amount]);
  }
  return rows;
}

/** Hạn của một khoản trên lịch thu, bằng chữ. */
export function agedItemDueText(item: Pick<AgedItem, 'dueDate' | 'daysPastDue'>): string {
  if (!item.dueDate) return 'chưa ghi hạn';
  if (item.daysPastDue > 0) return `quá hạn ${item.daysPastDue} ngày`;
  if (item.daysPastDue === 0) return 'đến hạn hôm nay';
  return `còn ${-item.daysPastDue} ngày`;
}

export interface OpenReceivableLine {
  key: string;
  contractCode: string;
  label: string;
  /** YYYY-MM-DD hoặc rỗng. */
  dueDate: string;
  amount: number;
  remaining: number;
  dueText: string;
  overdue: boolean;
  bucket: AgingBucket;
}

/**
 * Từng khoản chưa thu của các hợp đồng: đề nghị thanh toán còn mở và phần chưa lập đề nghị.
 * Cộng cột `remaining` ra đúng "Còn phải thu" của các hợp đồng đó.
 */
export function openReceivableLines(contracts: readonly ContractAging[]): OpenReceivableLine[] {
  const lines: OpenReceivableLine[] = [];
  for (const row of contracts) {
    for (const item of row.items) {
      lines.push({
        key: `${row.contractId}:${item.id}`,
        contractCode: row.contractCode,
        label: item.label,
        dueDate: item.dueDate,
        amount: item.amount,
        remaining: item.remaining,
        dueText: agedItemDueText(item),
        overdue: item.daysPastDue > 0,
        bucket: item.bucket
      });
    }
    if (row.unscheduled > 0) {
      lines.push({
        key: `${row.contractId}:chua-lap`,
        contractCode: row.contractCode,
        label: 'Chưa lập đề nghị thanh toán',
        dueDate: '',
        amount: row.unscheduled,
        remaining: row.unscheduled,
        dueText: 'chưa có hạn',
        overdue: false,
        bucket: 'CURRENT'
      });
    }
  }
  return lines;
}

/** Bảng chi tiết từng khoản chưa thu, đặt dưới bảng tuổi nợ trong file Excel. */
export function agingDetailXlsxRows(report: AgingReport): XlsxRow[] {
  const rows: XlsxRow[] = [
    ['Chi tiết các khoản chưa thu'],
    ['Khách hàng', 'Hợp đồng', 'Khoản phải thu', 'Hạn thanh toán', 'Số đề nghị', 'Còn phải thu', 'Tình trạng', 'Nhóm tuổi nợ']
  ];
  for (const row of report.contracts) {
    for (const line of openReceivableLines([row])) {
      rows.push([
        row.customerName,
        row.contractCode,
        line.label,
        line.dueDate ? isoToVi(line.dueDate) : '',
        line.amount,
        line.remaining,
        line.dueText,
        AGING_LABELS[line.bucket]
      ]);
    }
  }
  rows.push(['Tổng cộng', '', '', '', '', report.totals.outstanding, '', '']);
  return rows;
}

// ---------------------------------------------------------------------------
// Ghi nhận xác nhận đối chiếu (lưu trong erp_ecn, recordKind AR_RECONCILIATION — rules hiện có cho
// nhân sự nội bộ cùng pháp nhân tạo/sửa bản nháp; không sửa firestore.rules).
// ---------------------------------------------------------------------------

export const AR_RECON_KIND = 'AR_RECONCILIATION';

export type ReconResult = 'SENT' | 'AGREED' | 'DISPUTED';

export const RECON_RESULT_LABELS: Record<ReconResult, string> = {
  SENT: 'Đã gửi khách, chờ phản hồi',
  AGREED: 'Khách xác nhận khớp',
  DISPUTED: 'Khách báo chênh lệch'
};

export interface ReconciliationRecord {
  id: string;
  code: string;
  recordKind: typeof AR_RECON_KIND;
  title: string;
  description: string;
  productCode: string;
  status: 'DRAFT';
  entity: 'MIG' | 'MVN' | 'MSG';
  customerKey: string;
  customerName: string;
  asOf: string;
  contractIds: string[];
  contractCodes: string[];
  outstanding: number;
  overdue: number;
  result: ReconResult;
  customerSigner: string;
  customerAmount: number | null;
  difference: number | null;
  note: string;
  sentAt: string;
  confirmedAt: string;
  requestedBy: string;
  requestedByUid: string;
  history: Array<{ at: string; by: string; byUid: string; from: string; to: string; comment: string }>;
  log: Array<{ at: string; by: string; byUid: string; action: string; note: string }>;
  createdAt: string;
  updatedAt: string;
}

export function newReconciliationRecord(input: {
  statement: ReconciliationStatement;
  customerKey: string;
  contractIds: string[];
  entity: 'MIG' | 'MVN' | 'MSG';
  by: string;
  byUid: string;
  now?: string;
}): { ok: true; value: ReconciliationRecord } | { ok: false; message: string } {
  if (!input.byUid) return { ok: false, message: 'Phiên đăng nhập không hợp lệ.' };
  if (!input.statement.lines.length) return { ok: false, message: 'Khách này không còn hợp đồng nào để đối chiếu.' };
  const now = input.now || new Date().toISOString();
  const stamp = Date.parse(now) || Date.now();
  const tail = String(stamp).slice(-6);
  const code = `DCCN-${input.statement.asOf.slice(0, 4)}-${tail}`;
  const title = `Đối chiếu công nợ ${input.statement.customerName}`.slice(0, 300);
  const description = `Đối chiếu công nợ tới ${isoToVi(input.statement.asOf)}: còn phải thu ${vnd(
    input.statement.totals.outstanding
  )} đ, quá hạn ${vnd(input.statement.totals.overdue)} đ. Hợp đồng: ${input.statement.lines
    .map((l) => l.contractCode)
    .join(', ')}`.slice(0, 4000);
  return {
    ok: true,
    value: {
      id: `arrec-${stamp}-${tail}`,
      code,
      recordKind: AR_RECON_KIND,
      title,
      description,
      productCode: '',
      status: 'DRAFT',
      entity: input.entity,
      customerKey: input.customerKey.slice(0, 200),
      customerName: input.statement.customerName.slice(0, 300),
      asOf: input.statement.asOf,
      contractIds: input.contractIds.slice(0, 60),
      contractCodes: input.statement.lines.map((l) => l.contractCode).slice(0, 60),
      outstanding: input.statement.totals.outstanding,
      overdue: input.statement.totals.overdue,
      result: 'SENT',
      customerSigner: '',
      customerAmount: null,
      difference: null,
      note: '',
      sentAt: now,
      confirmedAt: '',
      requestedBy: input.by.slice(0, 120),
      requestedByUid: input.byUid,
      history: [{ at: now, by: input.by.slice(0, 120), byUid: input.byUid, from: '', to: 'DRAFT', comment: 'Lập biên bản đối chiếu' }],
      log: [{ at: now, by: input.by.slice(0, 120), byUid: input.byUid, action: 'SENT', note: 'Gửi khách đối chiếu' }],
      createdAt: now,
      updatedAt: now
    }
  };
}

/** Ghi phản hồi của khách. Khớp: không cần số. Chênh lệch: cần số khách xác nhận và lý do. */
export function recordReconciliationResult(
  current: ReconciliationRecord,
  input: { result: 'AGREED' | 'DISPUTED'; customerSigner: string; customerAmount?: number; note: string; by: string; byUid: string; now?: string }
): { ok: true; value: ReconciliationRecord } | { ok: false; message: string } {
  if (current.result !== 'SENT') return { ok: false, message: 'Biên bản đã có phản hồi của khách.' };
  const signer = input.customerSigner.trim();
  if (!signer || signer.length > 200) return { ok: false, message: 'Cần họ tên, chức danh người xác nhận phía khách.' };
  const note = input.note.trim();
  if (note.length > 2000) return { ok: false, message: 'Ghi chú quá dài.' };
  let customerAmount: number | null = null;
  let difference: number | null = 0;
  if (input.result === 'DISPUTED') {
    const amount = Number(input.customerAmount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000_000) {
      return { ok: false, message: 'Cần số còn nợ theo xác nhận của khách.' };
    }
    if (!note) return { ok: false, message: 'Cần lý do chênh lệch.' };
    customerAmount = Math.round(amount);
    difference = current.outstanding - customerAmount;
  } else {
    customerAmount = current.outstanding;
  }
  const now = input.now || new Date().toISOString();
  return {
    ok: true,
    value: {
      ...current,
      result: input.result,
      customerSigner: signer,
      customerAmount,
      difference,
      note,
      confirmedAt: now,
      log: [
        ...current.log,
        { at: now, by: input.by.slice(0, 120), byUid: input.byUid, action: input.result, note: note || RECON_RESULT_LABELS[input.result] }
      ].slice(-40),
      updatedAt: now
    }
  };
}
