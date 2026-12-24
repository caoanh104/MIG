/**
 * Lưu đồ đơn hàng MIG: làn P. Văn phòng và P. Đầu tư trên hồ sơ đơn.
 * - Đóng dấu, sổ văn bản đến/đi của đơn: dùng sổ Công văn & Con dấu (erp_office_registers), thêm trường gắn đơn
 *   (contractId, contractCode, orderDocKind). Duyệt đóng dấu vẫn qua phiếu Mục 19 như cũ.
 * - Pháp chế rà soát hợp đồng, lưu trữ hồ sơ đơn, đề xuất đầu tư: hàm máy chủ writeOrderDept (functions/src/orderDept.ts).
 * Chỉ hiển thị; quyền thật ở firestore.rules và hàm máy chủ.
 */
import type { ExecutionPlan } from '../types/erp';
import type { Who } from '../../functions/src/orderFlow';
import { planLoadSummary } from './productionPlan';
import {
  isBroadOfficeReader,
  isOfficeManager,
  officeEntityOf,
  type OfficeDoc,
  type OfficeEntity,
  type OfficeQuery,
  type OfficeUser,
} from './officeRegister';

export type OrderDocKind = 'BAO_GIA' | 'HOP_DONG' | 'PO' | 'BB_NGHIEM_THU' | 'BB_BAN_GIAO' | 'DOI_CHIEU' | 'BB_THANH_LY' | 'KHAC';

/** Chứng từ của đơn cần đóng dấu hoặc vào sổ (theo các bước III–IX của lưu đồ). */
export const ORDER_DOC_KIND_LABEL: Record<OrderDocKind, string> = {
  BAO_GIA: 'Báo giá',
  HOP_DONG: 'Hợp đồng, phụ lục',
  PO: 'Đơn đặt hàng (PO)',
  BB_NGHIEM_THU: 'Biên bản nghiệm thu',
  BB_BAN_GIAO: 'Biên bản bàn giao',
  DOI_CHIEU: 'Biên bản đối chiếu công nợ',
  BB_THANH_LY: 'Biên bản thanh lý',
  KHAC: 'Văn bản khác của đơn',
};

export const ORDER_DOC_KINDS = Object.keys(ORDER_DOC_KIND_LABEL) as OrderDocKind[];

export interface OrderLink {
  contractId: string;
  contractCode: string;
  orderDocKind: OrderDocKind;
}

export interface OrderRef {
  id: string;
  code: string;
  entity: OfficeEntity;
}

export function orderLink(contract: OrderRef, kind: OrderDocKind): OrderLink {
  return {
    contractId: contract.id,
    contractCode: (contract.code || '').slice(0, 64),
    orderDocKind: ORDER_DOC_KIND_LABEL[kind] ? kind : 'KHAC',
  };
}

/** Gắn hồ sơ sổ công văn với đơn. */
export function linkToOrder<T extends OfficeDoc>(row: T, contract: OrderRef, kind: OrderDocKind): T & OrderLink {
  return { ...row, ...orderLink(contract, kind) };
}

function active(user: OfficeUser | null | undefined): user is OfficeUser {
  return !!user && user.status === 'ACTIVE' && (!user.accountKind || user.accountKind === 'STAFF');
}

/**
 * Truy vấn sổ công văn của một đơn mà rules cho đọc: Văn phòng / Ban TGĐ xem cả pháp nhân,
 * người khác chỉ hồ sơ mình có tên (uids). Rỗng khi người này không xem được sổ của pháp nhân đó.
 */
export function orderRegisterQueries(user: OfficeUser | null | undefined, uid: string, contract: OrderRef): OfficeQuery[] {
  if (!active(user) || !uid || !contract.id) return [];
  const own = officeEntityOf(user);
  const broad = isBroadOfficeReader(user);
  if (!broad && own !== contract.entity) return [];
  const byOrder = { field: 'contractId', value: contract.id };
  if (isOfficeManager(user)) {
    return [{ equals: [{ field: 'entity', value: contract.entity }, byOrder] }];
  }
  const equals = user.entity === 'ALL' ? [byOrder] : [{ field: 'entity', value: own }, byOrder];
  return [{ equals, arrayContains: { field: 'uids', value: uid } }];
}

/** Danh mục con dấu của pháp nhân (rules cho mọi nhân sự cùng pháp nhân xem dấu). */
export function sealListQuery(user: OfficeUser | null | undefined, contract: OrderRef): OfficeQuery | null {
  if (!active(user)) return null;
  if (!isBroadOfficeReader(user) && officeEntityOf(user) !== contract.entity) return null;
  return { equals: [{ field: 'entity', value: contract.entity }, { field: 'kind', value: 'SEAL' }] };
}

/** Người gọi theo dạng lõi máy chủ dùng, để giao diện ẩn / hiện nút giống máy chủ. */
export function whoOf(user: ({ id?: string; role?: string } & Record<string, unknown>) | null | undefined, uid: string): Who {
  return { uid, admin: !!user && user.role === 'SUPREME_ADMIN', actor: (user as Record<string, unknown>) || null };
}

// ---- Nhãn ----

export const LEGAL_STATUS_LABEL: Record<string, string> = {
  REQUESTED: 'Chờ Văn phòng rà soát',
  OK: 'Pháp chế: đạt',
  FIX: 'Pháp chế: cần sửa',
};

export const ARCHIVE_STATUS_LABEL: Record<string, string> = {
  HANDED: 'Đã bàn giao, chờ Văn phòng nhận',
  RETURNED: 'Văn phòng trả lại, cần bổ sung',
  ARCHIVED: 'Đã lưu trữ',
};

export const ARCHIVE_FORM_LABEL: Record<string, string> = {
  GOC: 'Bản gốc',
  SAO: 'Bản sao',
  DIEN_TU: 'Bản điện tử',
};

export const INVEST_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Đang lập phương án',
  SUBMITTED: 'Chờ Ban TGĐ duyệt',
  APPROVED: 'Đã duyệt, chờ triển khai',
  REJECTED: 'Không duyệt',
  IMPLEMENTING: 'Đang triển khai',
  DONE: 'Đã đưa vào sử dụng',
  CANCELLED: 'Dừng',
};

export const INVEST_CATEGORY_LABEL: Record<string, string> = {
  THIET_BI: 'Thiết bị',
  MAY_MOC: 'Máy móc, chuyền',
  MO_RONG_CONG_SUAT: 'Mở rộng công suất, nhà xưởng',
  CONG_NGHE: 'Công nghệ',
  KHAC: 'Khác',
};

export const INVEST_SOURCE_LABEL: Record<string, string> = {
  CONG_SUAT: 'Kế hoạch quá tải công suất',
  THIET_BI_TRUNG: 'Thiết bị bị trùng lịch',
  NHAN_LUC: 'Thiếu nhân lực',
  KHAC: 'Khác',
};

// ---- Cảnh báo từ kế hoạch sản xuất (#186) ----

export interface PlanAlerts {
  /** Mốc quá tải công suất hoặc thiết bị trùng lịch: gợi ý P. Đầu tư xem xét. */
  invest: string[];
  /** Quá tải nhân lực: gợi ý P. Văn phòng tuyển dụng / điều chuyển (B17). */
  headcount: string;
  source: 'CONG_SUAT' | 'THIET_BI_TRUNG' | '';
}

export function planAlerts(plan: Pick<ExecutionPlan, 'milestones' | 'availableHeadcount'> | null | undefined, orderQuantity?: number): PlanAlerts {
  if (!plan) return { invest: [], headcount: '', source: '' };
  const summary = planLoadSummary(plan.milestones || [], plan.availableHeadcount, orderQuantity);
  const overload = summary.rows.filter((row) => row.overloaded && row.capacity > 0);
  const invest = summary.warnings.filter((w) => w.includes('quá tải:') || w.startsWith('Thiết bị bị hai mốc'));
  const headcount = summary.headcountOverloaded
    ? `Ngày ${summary.peakDay} cần ${summary.peakHeadcount} người, kế hoạch chỉ bố trí được ${plan.availableHeadcount}.`
    : '';
  const source = overload.length ? 'CONG_SUAT' : summary.equipmentClashes.length ? 'THIET_BI_TRUNG' : '';
  return { invest, headcount, source };
}

// ---- Bàn việc ----

export interface DeptDoc extends Record<string, unknown> {
  id: string;
  kind: string;
  status: string;
  contractId: string;
  contractCode: string;
  entity: string;
  updatedAt?: string;
}

export function splitDeptDocs(docs: Array<Record<string, unknown>>): { legal: DeptDoc | null; archive: DeptDoc | null; invests: DeptDoc[] } {
  const rows = docs as DeptDoc[];
  return {
    legal: rows.find((d) => d.kind === 'LEGAL_REVIEW') || null,
    archive: rows.find((d) => d.kind === 'ARCHIVE') || null,
    invests: rows
      .filter((d) => d.kind === 'INVEST')
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))),
  };
}

export const CLOSED_CONTRACT_STATUSES = ['completed', 'liquidated', 'terminated'];

/**
 * Việc chờ P. Văn phòng: đề nghị rà soát đang chờ, phiếu lưu trữ chờ nhận,
 * và đơn đã xong mà chưa có phiếu lưu trữ (để nhắc Kinh doanh bàn giao).
 */
export function officeQueue(
  docs: DeptDoc[],
  contracts: Array<{ id: string; code: string; status: string; entity: string }>
): { legal: DeptDoc[]; archive: DeptDoc[]; notHanded: Array<{ id: string; code: string; entity: string }> } {
  const legal = docs.filter((d) => d.kind === 'LEGAL_REVIEW' && d.status === 'REQUESTED');
  const archive = docs.filter((d) => d.kind === 'ARCHIVE' && d.status === 'HANDED');
  const withArchive = new Set(docs.filter((d) => d.kind === 'ARCHIVE').map((d) => d.contractId));
  const notHanded = contracts
    .filter((c) => CLOSED_CONTRACT_STATUSES.includes(c.status) && !withArchive.has(c.id))
    .map((c) => ({ id: c.id, code: c.code, entity: c.entity }));
  return { legal, archive, notHanded };
}

const INVEST_ORDER = ['SUBMITTED', 'APPROVED', 'IMPLEMENTING', 'DRAFT', 'REJECTED', 'DONE', 'CANCELLED'];

/** Đề xuất đầu tư: chờ duyệt lên đầu, rồi đang triển khai, cuối cùng đã xong / dừng. */
export function sortInvests(docs: DeptDoc[]): DeptDoc[] {
  const rank = (s: string) => {
    const i = INVEST_ORDER.indexOf(s);
    return i < 0 ? INVEST_ORDER.length : i;
  };
  return [...docs].sort((a, b) => rank(a.status) - rank(b.status) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

export function vnd(value: unknown): string {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return `${Math.round(n).toLocaleString('vi-VN')} đ`;
}

export function vnTime(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN', { hour12: false });
}
