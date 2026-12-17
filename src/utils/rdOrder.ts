/**
 * Luồng đơn nghiên cứu, phát triển (R&D): các kiểm tra nhỏ ở giao diện.
 * Quyền thật vẫn ở firestore.rules và hàm máy chủ; ở đây chỉ để hiển thị và chặn thao tác sai sớm.
 */
import type { ContractResearchMilestone, ERPContract, ERPUserAccount } from '../types/erp';
import { canEditContractSetup, canFreezeDesign, isContractModel } from './contractModel';
import { isAccountActive, isExecutiveUser } from './dutyRoles';

type Gate<T> = { ok: true; value: T } | { ok: false; message: string };
type Actor = Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'>;

const fail = (message: string): Gate<never> => ({ ok: false, message });

export const RD_ORDER_TYPES = ['NGHIEN_CUU_PHAT_TRIEN', 'DON_PHAT_TRIEN'] as const;

export function isRdOrderType(orderType: string | undefined): boolean {
  return (RD_ORDER_TYPES as readonly string[]).includes(orderType || '');
}

export const RD_CONTRACT_MODEL_REQUIRED =
  'Đơn nghiên cứu, phát triển phải chọn loại hình hợp đồng (ví dụ Thiết kế theo đặc tả, Prototype, Giải pháp đề tài). ' +
  'Bấm "Loại hình và đơn vị thực hiện" trên thẻ hợp đồng, chọn loại hình rồi Lưu.';

/**
 * Đơn R&D chưa chọn loại hình thì chưa được lập kế hoạch. `fallbackOrderType`: loại đơn của cơ hội
 * khi hợp đồng cũ chưa chép loại đơn sang. Trả '' nếu không vướng.
 */
export function rdContractModelIssue(
  contract: Pick<ERPContract, 'contractModel' | 'orderType'>,
  fallbackOrderType?: string
): string {
  const orderType = contract.orderType || fallbackOrderType;
  if (!isRdOrderType(orderType)) return '';
  return isContractModel(contract.contractModel) ? '' : RD_CONTRACT_MODEL_REQUIRED;
}

// ---- Mốc đề tài: nhận xét, bằng chứng, lưu không ghi đè ----

export const MILESTONE_NOTE_MAX = 2000;
export const MILESTONE_EVIDENCE_MAX = 10;
export const MILESTONE_LINK_MAX = 500;

/** Mỗi dòng một đường link http(s). Bỏ dòng trống, bỏ trùng. */
export function parseEvidenceLinks(text: string): Gate<string[]> {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const links: string[] = [];
  for (const line of lines) {
    if (line.length > MILESTONE_LINK_MAX) return fail(`Mỗi đường link tối đa ${MILESTONE_LINK_MAX} ký tự.`);
    let url: URL;
    try {
      url = new URL(line);
    } catch {
      return fail(`"${line.slice(0, 60)}" không phải đường link. Dán link bắt đầu bằng https://`);
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return fail('Chỉ nhận đường link bắt đầu bằng https:// hoặc http://');
    }
    if (!links.includes(line)) links.push(line);
  }
  if (links.length > MILESTONE_EVIDENCE_MAX) return fail(`Tối đa ${MILESTONE_EVIDENCE_MAX} đường link bằng chứng cho một mốc.`);
  return { ok: true, value: links };
}

/** Ghi nhận xét và bằng chứng vào đúng một mốc. Mốc đã nghiệm thu thì không sửa. */
export function reviewMilestone(
  items: ContractResearchMilestone[],
  id: string,
  input: { note: string; evidenceText: string },
  uid: string,
  now: string
): Gate<ContractResearchMilestone[]> {
  const target = items.find((item) => item.id === id);
  if (!target) return fail('Không tìm thấy mốc. Có thể mốc vừa bị người khác xóa, tải lại để xem.');
  if (target.status === 'DA_NGHIEM_THU') return fail('Mốc đã nghiệm thu, không sửa nhận xét và bằng chứng nữa.');
  const note = input.note.trim();
  if (note.length > MILESTONE_NOTE_MAX) return fail(`Nhận xét tối đa ${MILESTONE_NOTE_MAX} ký tự.`);
  const links = parseEvidenceLinks(input.evidenceText);
  if (!links.ok) return links;
  return {
    ok: true,
    value: items.map((item) =>
      item.id === id
        ? { ...item, reviewNote: note, evidenceLinks: links.value, reviewedAt: now, reviewedByUid: uid }
        : item
    )
  };
}

/** Thêm mốc vào danh sách mới nhất (không mất mốc người khác vừa thêm). */
export function appendMilestone(
  items: ContractResearchMilestone[],
  item: ContractResearchMilestone
): Gate<ContractResearchMilestone[]> {
  if (items.some((existing) => existing.id === item.id)) return fail('Mốc này đã có.');
  return { ok: true, value: [...items, item] };
}

/**
 * Ai được ghi nhận xét, bằng chứng cho mốc: Kinh doanh sửa được hợp đồng, người được nghiệm thu,
 * hoặc nhân sự Ban Công nghệ (R&D) cùng đơn vị. Chỉ hiển thị; rules không xét riêng trường này.
 */
export function canReviewMilestone(user: Actor | null | undefined, entity: string): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (canEditContractSetup(user, entity) || canFreezeDesign(user, entity) || isExecutiveUser(user)) return true;
  return user.departmentCode === 'KHOI_RD_CONG_NGHE' && (user.entity === 'ALL' || user.entity === entity);
}

// ---- Bàn phối hợp đơn hàng cho Ban Công nghệ, QA, Sản xuất (thay cho mở cả mục KD06) ----

export type OrderDeskRole = 'RD' | 'QA' | 'SX' | 'BOARD';

export const ORDER_DESK_SUBSYSTEMS: Record<OrderDeskRole, string[]> = {
  RD: ['06_RD_NPI'],
  QA: ['12_CHAT_LUONG'],
  SX: ['11_THUC_HIEN_SX'],
  BOARD: ['06_RD_NPI', '11_THUC_HIEN_SX', '12_CHAT_LUONG']
};

export function orderDeskRole(user: (Actor & { accountKind?: string }) | null | undefined): OrderDeskRole | null {
  if (!isAccountActive(user) || !user) return null;
  if (user.accountKind && user.accountKind !== 'STAFF') return null;
  if (isExecutiveUser(user)) return 'BOARD';
  if (user.departmentCode === 'KHOI_RD_CONG_NGHE') return 'RD';
  if (user.departmentCode === 'PHONG_QA_QC') return 'QA';
  if (user.departmentCode === 'KHOI_SAN_XUAT_MES') return 'SX';
  return null;
}

/** Bàn phối hợp hiện ở phân hệ nào cho người này. */
export function showOrderDesk(user: Parameters<typeof orderDeskRole>[0], subsystem: string): boolean {
  const role = orderDeskRole(user);
  return !!role && ORDER_DESK_SUBSYSTEMS[role].includes(subsystem);
}

type DeskContract = Pick<ERPContract, 'id' | 'contractModel' | 'orderType'>;

/**
 * Hợp đồng cần phối hợp: Ban Công nghệ thấy đơn R&D hoặc hợp đồng có cổng chốt thiết kế / mốc đề tài;
 * QA và Sản xuất thấy hợp đồng đã có kế hoạch được duyệt (để làm mẫu, nghiệm thu, lập lô).
 */
export function orderDeskContracts<T extends DeskContract>(
  role: OrderDeskRole | null,
  contracts: T[],
  approvedPlanContractIds: Set<string>
): T[] {
  if (!role) return [];
  const rd = (contract: T) =>
    isRdOrderType(contract.orderType) ||
    contract.contractModel === 'THIET_KE_THEO_DAC_TA' ||
    contract.contractModel === 'GIAI_PHAP_DE_TAI' ||
    contract.contractModel === 'PROTO_HANG_MAU';
  const planned = (contract: T) => approvedPlanContractIds.has(contract.id);
  return contracts.filter((contract) => {
    // Ban Công nghệ chốt BOM cho mọi đơn đã duyệt kế hoạch (không chỉ đơn R&D): không có BOM chốt thì
    // không mua nguyên vật liệu và không lập lô được, mà Ban Công nghệ không mở được KD06.
    if (role === 'QA' || role === 'SX') return planned(contract);
    return rd(contract) || planned(contract);
  });
}

/** Dải thông báo trên màn hình NPI 8 giai đoạn (phân hệ 06): số liệu đang là mẫu tĩnh. */
export const NPI_DEMO_NOTICE =
  'Dữ liệu minh họa: quy trình NPI 8 giai đoạn, ngân sách và tiến độ bên dưới là số liệu mẫu, chưa nối với dự án thật. ' +
  'Hồ sơ thật xem ở Biên bản duyệt chuyển giai đoạn và Đơn hàng cần phối hợp.';
