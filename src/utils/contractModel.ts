import type {
  ContractCallOff,
  ContractCollabItem,
  ContractCollaboration,
  ContractDesignPhase,
  ContractModel,
  ContractResearchMilestone,
  ERPContract,
  ERPUserAccount
} from '../types/erp';
import { isAccountActive, isDeptHeadOf, isExecutiveUser } from './dutyRoles';
import { isDeptMember } from './extraDepartments';

type Gate<T> = { ok: true; value: T } | { ok: false; message: string };
type Actor = Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'>;
type LegalEntity = 'MIG' | 'MVN' | 'MSG';

const fail = (message: string): Gate<never> => ({ ok: false, message });

export const EXECUTING_ENTITIES: LegalEntity[] = ['MIG', 'MVN', 'MSG'];

export const CONTRACT_MODEL_ORDER: ContractModel[] = [
  'SAN_XUAT_ON_DINH',
  'PROTO_HANG_MAU',
  'THIET_KE_THEO_DAC_TA',
  'SAN_PHAM_TU_PHAT_TRIEN',
  'HOP_TAC_SAN_PHAM',
  'GIAI_PHAP_DE_TAI'
];

export const CONTRACT_MODEL_LABELS: Record<ContractModel, string> = {
  SAN_XUAT_ON_DINH: 'Sản xuất ổn định',
  PROTO_HANG_MAU: 'Prototype',
  THIET_KE_THEO_DAC_TA: 'Thiết kế theo đặc tả',
  SAN_PHAM_TU_PHAT_TRIEN: 'Sản phẩm tự phát triển, phân phối',
  HOP_TAC_SAN_PHAM: 'Hợp tác làm sản phẩm',
  GIAI_PHAP_DE_TAI: 'Giải pháp, đề tài khoa học'
};

export const DESIGN_PHASE_LABELS: Record<ContractDesignPhase, string> = {
  PHAT_TRIEN: 'Đang phát triển',
  CHOT_THIET_KE: 'Chờ chốt thiết kế',
  SAN_XUAT: 'Đã chốt, được sản xuất'
};

export interface ContractModelProfile {
  hint: string;
  callOffs: boolean;
  endsAfterSample: boolean;
  designGate: boolean;
  collaboration: boolean;
  milestones: boolean;
  /**
   * Bán sản phẩm MIG đã duyệt phân phối: đợt đặt hàng chọn sản phẩm trong danh mục, giao từ kho thành phẩm.
   * Xem src/utils/selfDevCallOff.ts và functions/src/selfDevProduct.ts.
   */
  distribution: boolean;
}

export const CONTRACT_MODEL_PROFILES: Record<ContractModel, ContractModelProfile> = {
  SAN_XUAT_ON_DINH: {
    hint: 'Sản phẩm đã định hình. Mỗi lần đặt chỉ khác số lượng, giá, ngày giao.',
    callOffs: true,
    endsAfterSample: false,
    designGate: false,
    collaboration: false,
    milestones: false,
    distribution: false
  },
  PROTO_HANG_MAU: {
    hint: 'Số lượng nhỏ, nhiều chủng loại. Đơn kết thúc khi khách nhận mẫu, không mở sản xuất loạt.',
    callOffs: false,
    endsAfterSample: true,
    designGate: false,
    collaboration: false,
    milestones: false,
    distribution: false
  },
  THIET_KE_THEO_DAC_TA: {
    hint: 'Công ty thiết kế và phát triển theo đặc tả. Phải chốt thiết kế rồi mới sản xuất loạt.',
    callOffs: false,
    endsAfterSample: false,
    designGate: true,
    collaboration: false,
    milestones: false,
    distribution: false
  },
  SAN_PHAM_TU_PHAT_TRIEN: {
    hint: 'Bán sản phẩm MIG đã duyệt phân phối cho đại lý, nhà phân phối hoặc khách. Đặt theo đợt, giao từ kho thành phẩm, không làm mẫu.',
    callOffs: true,
    endsAfterSample: false,
    designGate: false,
    collaboration: false,
    milestones: false,
    distribution: true
  },
  HOP_TAC_SAN_PHAM: {
    hint: 'Mỗi bên làm một phần sản phẩm. Ghi phần việc từng bên, hàng đối tác giao và cách chia tiền.',
    callOffs: false,
    endsAfterSample: false,
    designGate: false,
    collaboration: true,
    milestones: false,
    distribution: false
  },
  GIAI_PHAP_DE_TAI: {
    hint: 'Cùng khách hàng nghiên cứu ứng dụng. Theo dõi kinh phí, sản phẩm bàn giao và nghiệm thu từng mốc, không sản xuất loạt.',
    callOffs: false,
    endsAfterSample: true,
    designGate: false,
    collaboration: false,
    milestones: true,
    distribution: false
  }
};

export function isContractModel(value: unknown): value is ContractModel {
  return typeof value === 'string' && value in CONTRACT_MODEL_PROFILES;
}

export function contractModelLabel(value: string | undefined): string {
  return isContractModel(value) ? CONTRACT_MODEL_LABELS[value] : 'Chưa chọn loại hình';
}

/** Chỉ gợi ý khi loại đơn đủ rõ. Đơn sản phẩm mới có thể là dạng 2 hoặc 3 nên để người dùng chọn. */
export function suggestContractModel(orderType: string | undefined): ContractModel | '' {
  if (orderType === 'SAN_PHAM_CU' || orderType === 'GIA_CONG_CU') return 'SAN_XUAT_ON_DINH';
  if (orderType === 'NGHIEN_CUU_PHAT_TRIEN' || orderType === 'DON_PHAT_TRIEN') return 'THIET_KE_THEO_DAC_TA';
  return '';
}

/** Hợp đồng chưa chọn đơn vị thực hiện thì coi như đơn vị ký tự làm. */
export function executingEntitiesOf(contract: Pick<ERPContract, 'entity' | 'executingEntities'>): LegalEntity[] {
  return contract.executingEntities && contract.executingEntities.length > 0
    ? contract.executingEntities
    : [contract.entity];
}

export function canEditContractSetup(user: Actor | null | undefined, entity: string): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  return isDeptMember(user, 'PHONG_KINH_DOANH') && (user.entity === 'ALL' || user.entity === entity);
}

export function canFreezeDesign(user: Actor | null | undefined, entity: string): boolean {
  if (isExecutiveUser(user)) return true;
  if (!user || (user.entity !== 'ALL' && user.entity !== entity)) return false;
  return isDeptHeadOf(user, 'KHOI_RD_CONG_NGHE') || isDeptHeadOf(user, 'TT_NC_PTSP');
}

export interface ContractSetupInput {
  contractModel: string;
  executingEntities: string[];
  developmentFeeVnd: number;
}

export function buildContractSetup(input: ContractSetupInput): Gate<{
  contractModel: ContractModel;
  executingEntities: LegalEntity[];
  developmentFeeVnd: number;
}> {
  if (!isContractModel(input.contractModel)) return fail('Chọn loại hình hợp đồng.');
  const units = EXECUTING_ENTITIES.filter((item) => input.executingEntities.includes(item));
  if (units.length === 0) return fail('Chọn ít nhất một đơn vị thực hiện.');
  const fee = input.developmentFeeVnd;
  if (!Number.isFinite(fee) || fee < 0) return fail('Phí phát triển không hợp lệ.');
  return {
    ok: true,
    value: {
      contractModel: input.contractModel,
      executingEntities: units,
      developmentFeeVnd: CONTRACT_MODEL_PROFILES[input.contractModel].designGate ? Math.round(fee) : 0
    }
  };
}

export function currentDesignPhase(contract: Pick<ERPContract, 'designPhase'>): ContractDesignPhase {
  return contract.designPhase || 'PHAT_TRIEN';
}

export function nextDesignPhase(phase: ContractDesignPhase): ContractDesignPhase | null {
  if (phase === 'PHAT_TRIEN') return 'CHOT_THIET_KE';
  if (phase === 'CHOT_THIET_KE') return 'SAN_XUAT';
  return null;
}

/**
 * Cổng theo loại hình, áp dụng thêm vào cổng nghiệm thu hàng mẫu sẵn có.
 * Máy chủ chặn lại khi lập lô mới: functions/src/orderLotsContractGate.ts (writeOrderLots), gồm cả hàng đối tác cấp.
 * Sản phẩm tự phát triển: sản phẩm phải đã duyệt phân phối (cần danh mục Chi nhánh 1), máy chủ xét khi lập lô và khi xuất kho.
 */
export function contractMassProductionGate(
  contract: Pick<ERPContract, 'contractModel' | 'designPhase' | 'collaboration' | 'partnerReceipts'>
): Gate<true> {
  if (!isContractModel(contract.contractModel)) return { ok: true, value: true };
  const profile = CONTRACT_MODEL_PROFILES[contract.contractModel];
  if (profile.endsAfterSample) {
    return fail(
      contract.contractModel === 'GIAI_PHAP_DE_TAI'
        ? 'Hợp đồng giải pháp, đề tài không sản xuất loạt. Muốn sản xuất thì lập hợp đồng riêng.'
        : 'Hợp đồng prototype kết thúc khi khách nhận mẫu, không sản xuất loạt.'
    );
  }
  if (profile.designGate && currentDesignPhase(contract) !== 'SAN_XUAT') {
    return fail('Hợp đồng thiết kế theo đặc tả phải chốt thiết kế rồi mới sản xuất loạt.');
  }
  return collaborationMassGate(contract);
}

export function buildCallOff(input: {
  id: string;
  poCode: string;
  description: string;
  quantity: number;
  unitPriceVnd: number;
  deliveryDate: string;
  uid: string;
  now: string;
}): Gate<ContractCallOff> {
  const poCode = input.poCode.trim();
  const description = input.description.trim();
  if (!poCode || poCode.length > 64) return fail('Nhập số đơn đặt hàng, tối đa 64 ký tự.');
  if (!description || description.length > 300) return fail('Nhập sản phẩm, tối đa 300 ký tự.');
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) return fail('Số lượng phải là số nguyên dương.');
  if (!Number.isFinite(input.unitPriceVnd) || input.unitPriceVnd < 0) return fail('Đơn giá không hợp lệ.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.deliveryDate)) return fail('Chọn ngày giao.');
  return {
    ok: true,
    value: {
      id: input.id,
      poCode,
      description,
      quantity: input.quantity,
      unitPriceVnd: Math.round(input.unitPriceVnd),
      deliveryDate: input.deliveryDate,
      createdAt: input.now,
      createdByUid: input.uid
    }
  };
}

export function callOffAmount(item: Pick<ContractCallOff, 'quantity' | 'unitPriceVnd'>): number {
  return item.quantity * item.unitPriceVnd;
}

export function callOffTotal(items: Array<Pick<ContractCallOff, 'quantity' | 'unitPriceVnd'>> | undefined): number {
  return (items || []).reduce((sum, item) => sum + callOffAmount(item), 0);
}

export const COLLAB_OWNER_LABELS: Record<ContractCollabItem['owner'], string> = {
  CONG_TY: 'Công ty làm',
  DOI_TAC: 'Đối tác cấp'
};

export const SHARING_METHOD_LABELS: Record<ContractCollaboration['sharingMethod'], string> = {
  MOI_BEN_BAN_PHAN_MINH: 'Mỗi bên bán phần của mình',
  CHIA_LOI_NHUAN: 'Cùng chia lợi nhuận'
};

export function emptyCollaboration(): ContractCollaboration {
  return { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 0, items: [] };
}

export function buildSharing(input: {
  sharingMethod: string;
  companySharePercent: number;
}): Gate<Pick<ContractCollaboration, 'sharingMethod' | 'companySharePercent'>> {
  if (input.sharingMethod === 'MOI_BEN_BAN_PHAN_MINH') {
    return { ok: true, value: { sharingMethod: input.sharingMethod, companySharePercent: 0 } };
  }
  if (input.sharingMethod !== 'CHIA_LOI_NHUAN') return fail('Chọn cách chia tiền.');
  const share = input.companySharePercent;
  if (!Number.isFinite(share) || share <= 0 || share >= 100) {
    return fail('Phần của công ty phải lớn hơn 0% và nhỏ hơn 100%.');
  }
  return { ok: true, value: { sharingMethod: input.sharingMethod, companySharePercent: share } };
}

export function buildCollabItem(input: {
  id: string;
  owner: string;
  scope: string;
  uid: string;
  now: string;
}): Gate<ContractCollabItem> {
  if (input.owner !== 'CONG_TY' && input.owner !== 'DOI_TAC') return fail('Chọn bên phụ trách.');
  const scope = input.scope.trim();
  if (!scope || scope.length > 300) return fail('Nhập phần việc, tối đa 300 ký tự.');
  return {
    ok: true,
    value: { id: input.id, owner: input.owner, scope, status: 'CHO_GIAO', createdAt: input.now, createdByUid: input.uid }
  };
}

type PartnerReceipts = ERPContract['partnerReceipts'];

/**
 * Đã nhận hàng đối tác: có biên nhận máy chủ ghi (partnerReceipts, người và giờ nhận).
 * status DA_NHAN trên phần việc không đủ, vì trình duyệt ghi được. Khớp functions/src/partnerGoods.ts (receiptOf).
 */
export function partnerItemReceived(item: Pick<ContractCollabItem, 'id'>, receipts: PartnerReceipts): boolean {
  const r = receipts?.[item.id];
  return Boolean(r && typeof r.byUid === 'string' && r.byUid && typeof r.at === 'string' && r.at);
}

export function pendingPartnerItems(items: ContractCollabItem[] | undefined, receipts: PartnerReceipts): number {
  return (items || []).filter((item) => item.owner === 'DOI_TAC' && !partnerItemReceived(item, receipts)).length;
}

/** Kiểm số lượng, đơn vị, ghi chú trước khi gọi confirmPartnerGoods. */
export function buildPartnerReceiptInput(input: {
  qty: number;
  unit: string;
  note: string;
  stockVoucherCode: string;
}): Gate<{ qty: number; unit: string; note: string; stockVoucherCode: string }> {
  if (!Number.isFinite(input.qty) || input.qty <= 0 || input.qty > 1e9) return fail('Nhập số lượng đã nhận, lớn hơn 0.');
  const unit = input.unit.trim();
  if (unit.length > 20) return fail('Đơn vị tối đa 20 ký tự.');
  const note = input.note.trim();
  if (note.length > 500) return fail('Ghi chú tối đa 500 ký tự.');
  const stockVoucherCode = input.stockVoucherCode.trim();
  if (stockVoucherCode.length > 40) return fail('Số phiếu nhập kho không hợp lệ.');
  return { ok: true, value: { qty: input.qty, unit, note, stockVoucherCode } };
}

/** Hàng đối tác chưa về đủ thì chưa sản xuất loạt. Hợp đồng chưa khai phần việc nào thì không chặn. */
export function collaborationMassGate(
  contract: Pick<ERPContract, 'contractModel' | 'collaboration' | 'partnerReceipts'>
): Gate<true> {
  if (contract.contractModel !== 'HOP_TAC_SAN_PHAM') return { ok: true, value: true };
  const pending = pendingPartnerItems(contract.collaboration?.items, contract.partnerReceipts);
  if (pending > 0) return fail(`Còn ${pending} phần đối tác cấp chưa nhận, chưa sản xuất loạt được.`);
  return { ok: true, value: true };
}

export function buildMilestone(input: {
  id: string;
  title: string;
  deliverable: string;
  budgetVnd: number;
  dueDate: string;
  uid: string;
  now: string;
}): Gate<ContractResearchMilestone> {
  const title = input.title.trim();
  const deliverable = input.deliverable.trim();
  if (!title || title.length > 200) return fail('Nhập tên mốc, tối đa 200 ký tự.');
  if (!deliverable || deliverable.length > 500) return fail('Nhập sản phẩm bàn giao, tối đa 500 ký tự.');
  if (!Number.isFinite(input.budgetVnd) || input.budgetVnd < 0) return fail('Kinh phí không hợp lệ.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) return fail('Chọn hạn hoàn thành.');
  return {
    ok: true,
    value: {
      id: input.id,
      title,
      deliverable,
      budgetVnd: Math.round(input.budgetVnd),
      dueDate: input.dueDate,
      status: 'DANG_LAM',
      createdAt: input.now,
      createdByUid: input.uid
    }
  };
}

export function acceptMilestone(
  items: ContractResearchMilestone[],
  id: string,
  uid: string,
  now: string
): Gate<ContractResearchMilestone[]> {
  const target = items.find((item) => item.id === id);
  if (!target) return fail('Không tìm thấy mốc.');
  if (target.status === 'DA_NGHIEM_THU') return fail('Mốc này đã được nghiệm thu.');
  return {
    ok: true,
    value: items.map((item) =>
      item.id === id ? { ...item, status: 'DA_NGHIEM_THU' as const, acceptedAt: now, acceptedByUid: uid } : item
    )
  };
}

export function milestoneSummary(items: ContractResearchMilestone[] | undefined): {
  total: number;
  accepted: number;
  budgetVnd: number;
  acceptedBudgetVnd: number;
} {
  const list = items || [];
  const done = list.filter((item) => item.status === 'DA_NGHIEM_THU');
  return {
    total: list.length,
    accepted: done.length,
    budgetVnd: list.reduce((sum, item) => sum + item.budgetVnd, 0),
    acceptedBudgetVnd: done.reduce((sum, item) => sum + item.budgetVnd, 0)
  };
}
