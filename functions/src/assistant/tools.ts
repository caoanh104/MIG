/**
 * Công cụ đọc dữ liệu của Trợ lý MIG. Danh sách cố định, chỉ ĐỌC.
 * Mỗi công cụ tự lọc theo ViewerScope của người hỏi, rồi so với tập hồ sơ
 * quyền của phòng để biết câu trả lời nói được trong phòng hay phải gửi riêng.
 * Không gọi Firestore trực tiếp: dữ liệu đến qua DataSource (test dùng bộ nhớ).
 */
import {
  audienceFor,
  canReadApproval,
  canReadCommercial,
  canReadLead,
  canReadPayment,
  canReadStaffDoc,
  canViewCost,
  isApprovalParty,
  isApprovalQueueReader,
  mayReadPayments,
  mayViewCost,
  DEPT_BOARD,
  DEPT_SALES,
  ROLE_ADMIN,
  ROLE_HEAD,
  type Audience,
  type Doc,
  type ViewerScope,
} from './scope';
import { staffCount } from './staffTool';

/** Bản sao kiểu AiBlock trong src/chat/types.ts (functions không import được src). */
export type AiBlock =
  | { type: 'text'; text: string }
  | { type: 'table'; columns: string[]; rows: (string | number)[][] }
  | { type: 'chart'; chart: 'bar' | 'line'; title: string; labels: string[]; series: { name: string; values: number[] }[] }
  | { type: 'image'; path: string; caption?: string }
  | { type: 'record'; collection: string; id: string; label: string };

export interface DataSource {
  /** Đọc tối đa `limit` tài liệu của collection (id kèm trong mỗi phần tử). */
  list(collection: string, limit: number): Promise<Doc[]>;
}

export interface ToolContext {
  caller: ViewerScope;
  /** Tập hồ sơ quyền của phòng, đã gồm người hỏi. */
  room: ViewerScope[];
  /** memberUids của phòng; rỗng với COMPANY. */
  roomMemberUids: string[];
  data: DataSource;
  /** Ngày hôm nay 'YYYY-MM-DD' theo giờ Việt Nam. */
  today: string;
}

export interface ToolOutput {
  /** Dữ liệu gọn gửi lại cho mô hình. */
  result: Record<string, unknown>;
  /** Khối hiển thị dựng từ số liệu thật (mô hình không tự vẽ bảng). */
  blocks: AiBlock[];
  audience: Audience;
}

export const MAX_DOCS = 3000;
const MAX_ROWS = 30;
const MAX_RECORDS = 8;
const MAX_IMAGES = 6;

const NO_RIGHT = 'KHONG_CO_QUYEN';

// ---------- Tiện ích ----------

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().trim();
}

function matches(keyword: string, ...fields: unknown[]): boolean {
  const k = normalizeText(keyword);
  if (!k) return true;
  return fields.some((f) => typeof f === 'string' && normalizeText(f).includes(k));
}

/** Ngày trong dữ liệu có hai dạng: 2026-11-30 (ISO) và 30/11/2026 (nhập tay, dữ liệu mẫu). Đưa về ISO. */
export function isoDate(date: unknown): string {
  const s = str(date).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (/^\d{4}-\d{2}$/.test(s)) return s + '-01';
  return '';
}

function monthOf(date: unknown): string {
  return isoDate(date).slice(0, 7);
}

function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

function daysBetween(from: string, to: string): number {
  const a = Date.parse(isoDate(from) + 'T00:00:00Z');
  const b = Date.parse(isoDate(to) + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function arg(args: Record<string, unknown>, key: string): string {
  return typeof args[key] === 'string' ? (args[key] as string).trim().slice(0, 200) : '';
}

function label(...parts: unknown[]): string {
  return parts.map(str).filter(Boolean).join(' · ').slice(0, 120) || 'Hồ sơ';
}

/** Phiếu đã vào thực thu. Bản sao src/utils/financeReceipt.ts isConfirmedReceipt. */
export function isConfirmedReceipt(p: Record<string, unknown>): boolean {
  const status = str(p.status);
  const acc = str(p.accountingStatus);
  if (acc === 'REJECTED' || acc === 'PENDING_ACCOUNTING' || status === 'REJECTED' ||
      status === 'REQUESTED' || status === 'OVERDUE') return false;
  if (acc === 'CONFIRMED_BY_ACCOUNTING' || status === 'CONFIRMED') return true;
  return !status && !acc;
}

function signedAmount(p: Doc): number {
  return str(p.paymentType) === 'REFUND' ? -num(p.amount) : num(p.amount);
}

function out(result: Record<string, unknown>, blocks: AiBlock[], audience: Audience): ToolOutput {
  return { result, blocks, audience };
}

function denied(message: string): ToolOutput {
  return out({ loi: NO_RIGHT, thong_bao: message }, [], 'ROOM');
}

// ---------- 1. Doanh thu thực thu ----------

/** Khoảng đang hỏi không có phiếu: báo tháng gần nhất có phiếu (trong phần người hỏi được xem) để trả lời có ích. */
function latestReceiptMonth(all: Doc[], ctx: ToolContext, keyword: string): string | null {
  let best = '';
  for (const p of all) {
    const m = monthOf(p.date);
    if (m && m > best && isConfirmedReceipt(p) && matches(keyword, p.partnerName, p.contractCode) && canReadPayment(ctx.caller, p)) best = m;
  }
  return best || null;
}

export async function revenueByMonth(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  if (!mayReadPayments(ctx.caller)) {
    return denied('Bạn không có quyền xem phiếu thu (phân hệ KD08).');
  }
  const current = ctx.today.slice(0, 7);
  let to = /^\d{4}-\d{2}$/.test(arg(args, 'den_thang')) ? arg(args, 'den_thang') : current;
  let from = /^\d{4}-\d{2}$/.test(arg(args, 'tu_thang')) ? arg(args, 'tu_thang') : addMonths(to, -5);
  if (from > to) [from, to] = [to, from];
  const groupBy = ['thang', 'khach_hang', 'phap_nhan'].includes(arg(args, 'nhom_theo')) ? arg(args, 'nhom_theo') : 'thang';
  const keyword = arg(args, 'ten_khach');

  const all = await ctx.data.list('erp_payments', MAX_DOCS);
  const used = all.filter((p) => {
    const m = monthOf(p.date);
    return m && m >= from && m <= to && isConfirmedReceipt(p) &&
      matches(keyword, p.partnerName, p.contractCode) && canReadPayment(ctx.caller, p);
  });
  const render = (s: ViewerScope, p: Doc) => canReadPayment(s, p)
    ? { id: p.id, amount: signedAmount(p), date: p.date, partnerName: p.partnerName, entity: p.entity }
    : null;
  const audience = audienceFor(used, render, ctx.caller, ctx.room);

  const groups = new Map<string, number>();
  if (groupBy === 'thang') {
    for (let m = from; m <= to; m = addMonths(m, 1)) groups.set(m, 0);
  }
  for (const p of used) {
    const key = groupBy === 'thang' ? monthOf(p.date)
      : groupBy === 'phap_nhan' ? (str(p.entity) || 'MIG')
        : (str(p.partnerName) || '(Không tên)');
    groups.set(key, (groups.get(key) || 0) + signedAmount(p));
  }
  let rows = Array.from(groups.entries());
  if (groupBy !== 'thang') rows.sort((a, b) => b[1] - a[1]);
  rows = rows.slice(0, MAX_ROWS);
  const total = used.reduce((sum, p) => sum + signedAmount(p), 0);
  const head = groupBy === 'thang' ? 'Tháng' : groupBy === 'phap_nhan' ? 'Pháp nhân' : 'Khách hàng';
  const blocks: AiBlock[] = [
    { type: 'table', columns: [head, 'Thực thu (VND)'], rows: [...rows.map(([k, v]) => [k, v]), ['Tổng', total]] },
  ];
  if (rows.length > 1) {
    blocks.push({
      type: 'chart',
      chart: groupBy === 'thang' ? 'line' : 'bar',
      title: `Doanh thu thực thu ${from} đến ${to}`,
      labels: rows.map(([k]) => k),
      series: [{ name: 'Thực thu (VND)', values: rows.map(([, v]) => v) }],
    });
  }
  return out({
    tu_thang: from,
    den_thang: to,
    nhom_theo: groupBy,
    so_phieu: used.length,
    tong_thuc_thu_vnd: total,
    theo_nhom: rows.map(([k, v]) => ({ nhom: k, vnd: v })),
    ...(used.length ? {} : { thang_co_phieu_gan_nhat: latestReceiptMonth(all, ctx, keyword) }),
    ghi_chu: 'Chỉ tính phiếu thu đã được kế toán xác nhận; phiếu hoàn tiền trừ ra. Ngày phiếu theo trường date.',
  }, blocks, audience);
}

// ---------- 2. Công nợ quá hạn ----------

interface OverdueLine { code: string; dueDate: string; amount: number; days: number }

function overdueLines(contract: Doc, today: string): OverdueLine[] {
  const list = Array.isArray(contract.paymentRequests) ? contract.paymentRequests as Record<string, unknown>[] : [];
  return list
    .filter((r) => r && (r.status === 'PENDING' || r.status === 'APPROVED') &&
      isoDate(r.dueDate) !== '' && isoDate(r.dueDate) < today)
    .map((r) => ({
      code: str(r.code),
      dueDate: isoDate(r.dueDate),
      amount: num(r.requestedAmount),
      days: daysBetween(str(r.dueDate), today),
    }));
}

export async function overdueDebt(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  const keyword = arg(args, 'ten_khach');
  const contracts = await ctx.data.list('erp_contracts', MAX_DOCS);
  const used = contracts.filter((c) =>
    canReadCommercial(ctx.caller, c) && matches(keyword, c.partnerName, c.code) &&
    overdueLines(c, ctx.today).length > 0);
  const render = (s: ViewerScope, c: Doc) => canReadCommercial(s, c)
    ? { id: c.id, partnerName: c.partnerName, code: c.code, lines: overdueLines(c, ctx.today) }
    : null;
  const audience = audienceFor(used, render, ctx.caller, ctx.room);

  const byCustomer = new Map<string, { amount: number; count: number; maxDays: number }>();
  for (const c of used) {
    const key = str(c.partnerName) || '(Không tên)';
    const agg = byCustomer.get(key) || { amount: 0, count: 0, maxDays: 0 };
    for (const line of overdueLines(c, ctx.today)) {
      agg.amount += line.amount;
      agg.count += 1;
      agg.maxDays = Math.max(agg.maxDays, line.days);
    }
    byCustomer.set(key, agg);
  }
  const rows = Array.from(byCustomer.entries()).sort((a, b) => b[1].amount - a[1].amount).slice(0, MAX_ROWS);
  const total = rows.reduce((sum, [, v]) => sum + v.amount, 0);
  const blocks: AiBlock[] = rows.length ? [
    {
      type: 'table',
      columns: ['Khách hàng', 'Số đợt quá hạn', 'Số tiền quá hạn (VND)', 'Quá hạn lâu nhất (ngày)'],
      rows: [...rows.map(([k, v]) => [k, v.count, v.amount, v.maxDays]), ['Tổng', rows.reduce((n, [, v]) => n + v.count, 0), total, '']],
    },
    ...used.slice(0, MAX_RECORDS).map((c): AiBlock => ({
      type: 'record', collection: 'erp_contracts', id: c.id, label: label(c.code, c.partnerName),
    })),
  ] : [];
  return out({
    ngay_tinh: ctx.today,
    so_khach: rows.length,
    tong_qua_han_vnd: total,
    theo_khach: rows.map(([k, v]) => ({ khach: k, so_dot: v.count, vnd: v.amount, qua_han_lau_nhat_ngay: v.maxDays })),
    ghi_chu: 'Tính từ các đợt đề nghị thanh toán trong hợp đồng chưa thu (PENDING/APPROVED) đã quá hạn.',
  }, blocks, audience);
}

// ---------- 3. Hồ sơ chờ duyệt ----------

function waitsForMe(s: ViewerScope, a: Doc): boolean {
  if (Array.isArray(a.approverUids) && (a.approverUids as unknown[]).includes(s.uid)) return true;
  const route = str(a.routeTo);
  if (route === 'TRUONG_PHONG_KD') return s.role === ROLE_HEAD && s.departmentCode === DEPT_SALES;
  if (route === 'BAN_TONG_GIAM_DOC') return s.role === ROLE_ADMIN || s.departmentCode === DEPT_BOARD;
  if (Array.isArray(a.approverUids) && (a.approverUids as unknown[]).length > 0) return false;
  return isApprovalQueueReader(s) && !isApprovalParty(s, a);
}

export async function pendingApprovals(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  const scopeArg = ['toi_trinh', 'toi_duyet', 'nhom'].includes(arg(args, 'pham_vi')) ? arg(args, 'pham_vi') : 'toi_duyet';
  const all = await ctx.data.list('erp_approvals', MAX_DOCS);
  const members = new Set(ctx.roomMemberUids);
  const used = all.filter((a) => {
    if (str(a.status) !== 'Chờ phê duyệt' || !canReadApproval(ctx.caller, a)) return false;
    if (scopeArg === 'toi_trinh') return isApprovalParty(ctx.caller, a);
    if (scopeArg === 'toi_duyet') return waitsForMe(ctx.caller, a);
    return members.size === 0 || members.has(str(a.requesterUid)) || members.has(str(a.createdByUid));
  }).sort((x, y) => str(x.dueAt || x.createdAt).localeCompare(str(y.dueAt || y.createdAt)));
  const showCost = used.some((a) => canViewCost(ctx.caller, a) && (a.marginPercent !== undefined));
  const render = (s: ViewerScope, a: Doc) => canReadApproval(s, a)
    ? {
        id: a.id, title: a.title, requester: a.requester, dept: a.dept, amountVnd: a.amountVnd ?? null,
        createdAt: a.createdAt, dueAt: a.dueAt ?? null,
        marginPercent: showCost && canViewCost(s, a) ? a.marginPercent ?? null : null,
      }
    : null;
  // Thành viên thiếu quyền giá vốn thấy marginPercent null, khác người hỏi: gửi riêng.
  const audience = audienceFor(used, render, ctx.caller, ctx.room);
  const rows = used.slice(0, MAX_ROWS).map((a) => {
    const base: (string | number)[] = [
      str(a.title), str(a.requester), str(a.dept), num(a.amountVnd), str(a.createdAt).slice(0, 10), str(a.dueAt).slice(0, 10),
    ];
    if (showCost) base.push(canViewCost(ctx.caller, a) && typeof a.marginPercent === 'number' ? a.marginPercent : '');
    return base;
  });
  const columns = ['Tiêu đề', 'Người trình', 'Phòng', 'Giá trị (VND)', 'Ngày trình', 'Hạn duyệt'];
  if (showCost) columns.push('Biên LN (%)');
  const blocks: AiBlock[] = used.length ? [
    { type: 'table', columns, rows },
    ...used.slice(0, MAX_RECORDS).map((a): AiBlock => ({
      type: 'record', collection: 'erp_approvals', id: a.id, label: label(a.title),
    })),
  ] : [];
  return out({
    pham_vi: scopeArg,
    so_ho_so: used.length,
    ho_so: used.slice(0, MAX_ROWS).map((a) => ({
      tieu_de: a.title, nguoi_trinh: a.requester, phong: a.dept, gia_tri_vnd: a.amountVnd ?? null,
      ngay_trinh: a.createdAt, han: a.dueAt ?? null,
      ...(showCost && canViewCost(ctx.caller, a) ? { bien_ln_phan_tram: a.marginPercent ?? null } : {}),
    })),
  }, blocks, audience);
}

// ---------- 4. Trạng thái hợp đồng / cơ hội / báo giá theo tên khách ----------

export async function customerStatus(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  const name = arg(args, 'ten_khach');
  if (normalizeText(name).length < 2) {
    return out({ loi: 'THIEU_TEN', thong_bao: 'Cần tên khách hàng (ít nhất 2 ký tự).' }, [], 'ROOM');
  }
  const [contracts, leads, quotes] = await Promise.all([
    ctx.data.list('erp_contracts', MAX_DOCS),
    ctx.data.list('erp_leads', MAX_DOCS),
    ctx.data.list('erp_quotes', MAX_DOCS),
  ]);
  const cUsed = contracts.filter((c) => canReadCommercial(ctx.caller, c) && matches(name, c.partnerName, c.code));
  const lUsed = leads.filter((l) => canReadLead(ctx.caller) && matches(name, l.customerName, l.companyName, l.title, l.code));
  const qUsed = quotes.filter((q) => canReadCommercial(ctx.caller, q) && matches(name, q.customerName, q.code));

  const renderC = (s: ViewerScope, c: Doc) => canReadCommercial(s, c)
    ? { id: c.id, code: c.code, status: c.status, value: c.value, paid: c.paidAmount } : null;
  const renderL = (s: ViewerScope, l: Doc) => canReadLead(s)
    ? { id: l.id, code: l.code, stage: l.stage, value: l.estimatedValue, p: l.probability } : null;
  const renderQ = (s: ViewerScope, q: Doc) => canReadCommercial(s, q)
    ? { id: q.id, code: q.code, status: q.status, total: q.totalAmount } : null;
  const audiences = [
    audienceFor(cUsed, renderC, ctx.caller, ctx.room),
    audienceFor(lUsed, renderL, ctx.caller, ctx.room),
    audienceFor(qUsed, renderQ, ctx.caller, ctx.room),
  ];
  const audience: Audience = audiences.includes('PRIVATE') ? 'PRIVATE' : 'ROOM';

  const blocks: AiBlock[] = [];
  if (cUsed.length) {
    blocks.push({
      type: 'table',
      columns: ['Hợp đồng', 'Khách hàng', 'Trạng thái', 'Giá trị (VND)', 'Đã thu (VND)', 'Còn lại (VND)'],
      rows: cUsed.slice(0, MAX_ROWS).map((c) => [str(c.code), str(c.partnerName), str(c.status), num(c.value), num(c.paidAmount), num(c.value) - num(c.paidAmount)]),
    });
  }
  if (lUsed.length) {
    blocks.push({
      type: 'table',
      columns: ['Cơ hội', 'Khách hàng', 'Giai đoạn', 'Giá trị dự kiến (VND)', 'Xác suất (%)'],
      rows: lUsed.slice(0, MAX_ROWS).map((l) => [label(l.code, l.title), str(l.customerName), str(l.stage), num(l.estimatedValue), num(l.probability)]),
    });
  }
  if (qUsed.length) {
    blocks.push({
      type: 'table',
      columns: ['Báo giá', 'Khách hàng', 'Trạng thái', 'Tổng (VND)'],
      rows: qUsed.slice(0, MAX_ROWS).map((q) => [str(q.code), str(q.customerName), str(q.status), num(q.totalAmount)]),
    });
  }
  for (const c of cUsed.slice(0, 3)) blocks.push({ type: 'record', collection: 'erp_contracts', id: c.id, label: label(c.code, c.partnerName) });
  for (const l of lUsed.slice(0, 3)) blocks.push({ type: 'record', collection: 'erp_leads', id: l.id, label: label(l.code, l.title) });
  return out({
    ten_khach: name,
    hop_dong: cUsed.slice(0, MAX_ROWS).map((c) => ({ ma: c.code, khach: c.partnerName, trang_thai: c.status, gia_tri_vnd: num(c.value), da_thu_vnd: num(c.paidAmount) })),
    co_hoi: lUsed.slice(0, MAX_ROWS).map((l) => ({ ma: l.code, ten: l.title, khach: l.customerName, giai_doan: l.stage, gia_tri_du_kien_vnd: num(l.estimatedValue), xac_suat: l.probability ?? null })),
    bao_gia: qUsed.slice(0, MAX_ROWS).map((q) => ({ ma: q.code, khach: q.customerName, trang_thai: q.status, tong_vnd: num(q.totalAmount) })),
  }, blocks, audience);
}

// ---------- 5. Phiếu bảo hành và ảnh đính kèm ----------

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|heic)$/i;

/** Ảnh có sẵn trong hồ sơ: attachments[].path|storagePath (ảnh) hoặc images[] là chuỗi đường dẫn. */
export function warrantyImages(ticket: Doc): string[] {
  const paths: string[] = [];
  const list = Array.isArray(ticket.attachments) ? ticket.attachments as unknown[] : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const path = str(row.path) || str(row.storagePath);
    const type = str(row.contentType);
    if (path && (type.startsWith('image/') || IMAGE_EXT.test(path))) paths.push(path);
  }
  const images = Array.isArray(ticket.images) ? ticket.images as unknown[] : [];
  for (const item of images) if (typeof item === 'string' && item && !/^https?:/i.test(item)) paths.push(item);
  return paths.filter((p) => !p.startsWith('/') && !p.includes('..'));
}

export async function warrantyTickets(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  const keyword = arg(args, 'tu_khoa');
  const openOnly = arg(args, 'trang_thai') !== 'tat_ca';
  const tickets = await ctx.data.list('erp_warranty_tickets', MAX_DOCS);
  const used = tickets.filter((t) =>
    canReadStaffDoc(ctx.caller, t) &&
    matches(keyword, t.code, t.ticketCode, t.customerName, t.serialNumber, t.productName, t.contractCode) &&
    (!openOnly || !['CLOSED', 'DELIVERED'].includes(str(t.step))))
    .sort((a, b) => str(b.updatedAt).localeCompare(str(a.updatedAt)));
  const render = (s: ViewerScope, t: Doc) => canReadStaffDoc(s, t)
    ? { id: t.id, code: t.code, customer: t.customerName, step: t.step, images: warrantyImages(t) } : null;
  const audience = audienceFor(used, render, ctx.caller, ctx.room);
  const blocks: AiBlock[] = [];
  if (used.length) {
    blocks.push({
      type: 'table',
      columns: ['Phiếu', 'Khách hàng', 'Serial', 'Sản phẩm', 'Bước', 'Ưu tiên', 'Kỹ sư', 'Hết hạn BH'],
      rows: used.slice(0, MAX_ROWS).map((t) => [
        str(t.code) || str(t.ticketCode), str(t.customerName), str(t.serialNumber), str(t.productName),
        str(t.step) || str(t.status), str(t.priority), str(t.assignedEngineer), isoDate(t.warrantyExpireDate) || str(t.warrantyExpireDate),
      ]),
    });
    let images = 0;
    for (const t of used) {
      for (const path of warrantyImages(t)) {
        if (images >= MAX_IMAGES) break;
        blocks.push({ type: 'image', path, caption: label(t.code, t.customerName) });
        images += 1;
      }
    }
    for (const t of used.slice(0, MAX_RECORDS)) {
      blocks.push({ type: 'record', collection: 'erp_warranty_tickets', id: t.id, label: label(t.code, t.customerName) });
    }
  }
  return out({
    so_phieu: used.length,
    phieu: used.slice(0, MAX_ROWS).map((t) => ({
      ma: t.code || t.ticketCode, khach: t.customerName, serial: t.serialNumber, san_pham: t.productName,
      buoc: t.step || t.status, uu_tien: t.priority, ky_su: t.assignedEngineer, mo_ta: str(t.issueDescription).slice(0, 300),
      ghi_chu_anh: str(t.mediaAttachmentNote).slice(0, 200) || undefined,
      so_anh: warrantyImages(t).length,
    })),
  }, blocks, audience);
}

// ---------- 6. Tìm hồ sơ theo tên / mã ----------

interface SearchSpec {
  collection: string;
  kind: string;
  can: (s: ViewerScope, d: Doc) => boolean;
  fields: (d: Doc) => unknown[];
  name: (d: Doc) => string;
  code: (d: Doc) => string;
  status: (d: Doc) => string;
}

const SEARCH: SearchSpec[] = [
  { collection: 'erp_customers', kind: 'Khách hàng', can: canReadStaffDoc, fields: (d) => [d.name, d.code, d.taxId], name: (d) => str(d.name), code: (d) => str(d.code), status: (d) => str(d.status) },
  { collection: 'erp_contracts', kind: 'Hợp đồng', can: canReadCommercial, fields: (d) => [d.code, d.partnerName], name: (d) => str(d.partnerName), code: (d) => str(d.code), status: (d) => str(d.status) },
  { collection: 'erp_quotes', kind: 'Báo giá', can: canReadCommercial, fields: (d) => [d.code, d.customerName, d.subject], name: (d) => str(d.customerName), code: (d) => str(d.code), status: (d) => str(d.status) },
  { collection: 'erp_leads', kind: 'Cơ hội', can: (s) => canReadLead(s), fields: (d) => [d.code, d.title, d.customerName], name: (d) => str(d.title) || str(d.customerName), code: (d) => str(d.code), status: (d) => str(d.stage) },
  { collection: 'erp_warranty_tickets', kind: 'Phiếu bảo hành', can: canReadStaffDoc, fields: (d) => [d.code, d.customerName, d.serialNumber], name: (d) => str(d.customerName), code: (d) => str(d.code), status: (d) => str(d.step) || str(d.status) },
  { collection: 'erp_approvals', kind: 'Tờ trình', can: canReadApproval, fields: (d) => [d.title], name: (d) => str(d.title), code: () => '', status: (d) => str(d.status) },
];

const KIND_ARG: Record<string, string> = {
  khach_hang: 'erp_customers', hop_dong: 'erp_contracts', bao_gia: 'erp_quotes',
  co_hoi: 'erp_leads', bao_hanh: 'erp_warranty_tickets', to_trinh: 'erp_approvals',
};

export async function searchRecords(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  const keyword = arg(args, 'tu_khoa');
  if (normalizeText(keyword).length < 2) {
    return out({ loi: 'THIEU_TU_KHOA', thong_bao: 'Cần từ khóa ít nhất 2 ký tự.' }, [], 'ROOM');
  }
  const only = KIND_ARG[arg(args, 'loai')] || '';
  const specs = SEARCH.filter((s) => !only || s.collection === only);
  const lists = await Promise.all(specs.map((s) => ctx.data.list(s.collection, MAX_DOCS)));
  const hits: Array<{ spec: SearchSpec; doc: Doc }> = [];
  let audience: Audience = 'ROOM';
  specs.forEach((spec, i) => {
    const found = lists[i].filter((d) => spec.can(ctx.caller, d) && matches(keyword, ...spec.fields(d)));
    const render = (s: ViewerScope, d: Doc) => spec.can(s, d)
      ? { id: d.id, name: spec.name(d), code: spec.code(d), status: spec.status(d) } : null;
    if (audienceFor(found, render, ctx.caller, ctx.room) === 'PRIVATE') audience = 'PRIVATE';
    for (const doc of found) hits.push({ spec, doc });
  });
  const top = hits.slice(0, MAX_ROWS);
  const blocks: AiBlock[] = top.length ? [
    { type: 'table', columns: ['Loại', 'Mã', 'Tên', 'Trạng thái'], rows: top.map(({ spec, doc }) => [spec.kind, spec.code(doc), spec.name(doc), spec.status(doc)]) },
    ...top.slice(0, MAX_RECORDS).map(({ spec, doc }): AiBlock => ({
      type: 'record', collection: spec.collection, id: doc.id, label: label(spec.code(doc), spec.name(doc)),
    })),
  ] : [];
  return out({
    tu_khoa: keyword,
    so_ket_qua: hits.length,
    ket_qua: top.map(({ spec, doc }) => ({ loai: spec.kind, ma: spec.code(doc), ten: spec.name(doc), trang_thai: spec.status(doc) })),
  }, blocks, audience);
}

// ---------- 7. Biên lợi nhuận đơn hàng (giá vốn) ----------

function pnlNumbers(p: Doc) {
  const actualCost = num(p.materials) + num(p.labour) + num(p.overhead) + num(p.logistics) + num(p.customsFees);
  const actualRevenue = num(p.actualRevenue);
  const plannedRevenue = num(p.plannedRevenue);
  const plannedCost = num(p.plannedCost);
  const pct = (margin: number, base: number) => (base > 0 ? Math.round((margin / base) * 1000) / 10 : 0);
  return {
    plannedRevenue, plannedCost, actualRevenue, actualCost,
    plannedMarginPercent: pct(plannedRevenue - plannedCost, plannedRevenue),
    actualMarginPercent: pct(actualRevenue - actualCost, actualRevenue),
  };
}

export async function orderMargin(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolOutput> {
  if (!mayViewCost(ctx.caller)) {
    return denied('Bạn không có quyền xem giá vốn và biên lợi nhuận.');
  }
  const keyword = arg(args, 'tu_khoa');
  const [pnls, contracts] = await Promise.all([
    ctx.data.list('erp_order_pnl', MAX_DOCS),
    ctx.data.list('erp_contracts', MAX_DOCS),
  ]);
  const contractById = new Map(contracts.map((c) => [c.id, c]));
  const contractLabel = (s: ViewerScope, p: Doc) => {
    const c = contractById.get(str(p.contractId));
    return c && canReadCommercial(s, c) ? label(c.code, c.partnerName) : str(p.contractId);
  };
  const used = pnls.filter((p) => canViewCost(ctx.caller, p) && matches(keyword, contractLabel(ctx.caller, p), p.contractId, p.planId));
  const render = (s: ViewerScope, p: Doc) => canViewCost(s, p)
    ? { id: p.id, contract: contractLabel(s, p), ...pnlNumbers(p) } : null;
  const audience = audienceFor(used, render, ctx.caller, ctx.room);
  const rows = used.slice(0, MAX_ROWS).map((p) => {
    const n = pnlNumbers(p);
    return [contractLabel(ctx.caller, p), str(p.entity), n.plannedRevenue, n.plannedMarginPercent, n.actualRevenue, n.actualCost, n.actualMarginPercent];
  });
  const blocks: AiBlock[] = rows.length ? [{
    type: 'table',
    columns: ['Hợp đồng', 'Pháp nhân', 'Doanh thu KH (VND)', 'Biên KH (%)', 'Doanh thu TT (VND)', 'Chi phí TT (VND)', 'Biên TT (%)'],
    rows,
  }] : [];
  return out({
    so_don: used.length,
    don: used.slice(0, MAX_ROWS).map((p) => ({ hop_dong: contractLabel(ctx.caller, p), phap_nhan: p.entity, ...pnlNumbers(p), khoa_so: p.locked === true })),
    ghi_chu: 'Số liệu nhạy cảm: giá vốn và biên lợi nhuận.',
  }, blocks, audience);
}

// ---------- Danh sách công cụ cho Gemini ----------

export interface ToolSpec {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
  run: (ctx: ToolContext, args: Record<string, unknown>) => Promise<ToolOutput>;
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required });

export const TOOLS: ToolSpec[] = [
  {
    name: 'doanh_thu_thuc_thu',
    description: 'Doanh thu thực thu (phiếu thu đã được kế toán xác nhận) theo tháng, khách hàng hoặc pháp nhân trong một khoảng tháng.',
    parametersJsonSchema: obj({
      tu_thang: { type: 'string', description: 'Tháng bắt đầu dạng YYYY-MM. Mặc định 6 tháng gần nhất.' },
      den_thang: { type: 'string', description: 'Tháng kết thúc dạng YYYY-MM. Mặc định tháng hiện tại.' },
      nhom_theo: { type: 'string', enum: ['thang', 'khach_hang', 'phap_nhan'] },
      ten_khach: { type: 'string', description: 'Lọc theo tên khách hoặc mã hợp đồng (tuỳ chọn).' },
    }),
    run: revenueByMonth,
  },
  {
    name: 'cong_no_qua_han',
    description: 'Công nợ quá hạn theo khách hàng: các đợt đề nghị thanh toán của hợp đồng đã quá hạn mà chưa thu.',
    parametersJsonSchema: obj({ ten_khach: { type: 'string', description: 'Lọc theo tên khách hoặc mã hợp đồng (tuỳ chọn).' } }),
    run: overdueDebt,
  },
  {
    name: 'ho_so_cho_duyet',
    description: 'Tờ trình / hồ sơ đang chờ phê duyệt: do tôi trình, đang chờ tôi duyệt, hoặc do thành viên trong nhóm này trình.',
    parametersJsonSchema: obj({ pham_vi: { type: 'string', enum: ['toi_trinh', 'toi_duyet', 'nhom'] } }),
    run: pendingApprovals,
  },
  {
    name: 'trang_thai_khach_hang',
    description: 'Trạng thái hợp đồng, cơ hội bán hàng và báo giá của một khách hàng theo tên.',
    parametersJsonSchema: obj({ ten_khach: { type: 'string' } }, ['ten_khach']),
    run: customerStatus,
  },
  {
    name: 'phieu_bao_hanh',
    description: 'Phiếu bảo hành theo mã phiếu, tên khách, serial hoặc sản phẩm, kèm ảnh đính kèm có sẵn trong hồ sơ.',
    parametersJsonSchema: obj({
      tu_khoa: { type: 'string', description: 'Mã phiếu, tên khách, serial, sản phẩm hoặc mã hợp đồng. Bỏ trống để liệt kê.' },
      trang_thai: { type: 'string', enum: ['dang_mo', 'tat_ca'] },
    }),
    run: warrantyTickets,
  },
  {
    name: 'tim_ho_so',
    description: 'Tìm hồ sơ theo tên hoặc mã: khách hàng, hợp đồng, báo giá, cơ hội, phiếu bảo hành, tờ trình.',
    parametersJsonSchema: obj({
      tu_khoa: { type: 'string' },
      loai: { type: 'string', enum: ['khach_hang', 'hop_dong', 'bao_gia', 'co_hoi', 'bao_hanh', 'to_trinh'] },
    }, ['tu_khoa']),
    run: searchRecords,
  },
  {
    name: 'bien_loi_nhuan_don_hang',
    description: 'Giá vốn và biên lợi nhuận kế hoạch / thực tế của đơn hàng (lãi lỗ theo hợp đồng). Chỉ người có quyền xem giá vốn.',
    parametersJsonSchema: obj({ tu_khoa: { type: 'string', description: 'Mã hoặc tên khách của hợp đồng (tuỳ chọn).' } }),
    run: orderMargin,
  },
  {
    name: 'nhan_su',
    description: 'Số nhân sự đang làm việc theo phòng ban (kèm tên nếu người hỏi được xem). Dùng cho câu hỏi có bao nhiêu nhân viên, phòng nào bao nhiêu người.',
    parametersJsonSchema: obj({ phong: { type: 'string', description: 'Lọc theo tên hoặc mã phòng ban (tuỳ chọn).' } }),
    run: (ctx, args) => staffCount(ctx, args),
  },
];

export function findTool(name: string): ToolSpec | undefined {
  return TOOLS.find((t) => t.name === name);
}

/** Tên công cụ hợp lệ, dùng trong test để chắc không có công cụ ghi. */
export const TOOL_NAMES = TOOLS.map((t) => t.name);

