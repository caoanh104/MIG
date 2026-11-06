import type {
  ContractCallOff,
  ContractDesignPhase,
  ContractModel,
  ERPContract,
  ERPUserAccount
} from '../types/erp';
import { isAccountActive, isDeptHeadOf, isExecutiveUser } from './dutyRoles';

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
  PROTO_HANG_MAU: 'Proto, hàng mẫu',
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
  /** Dạng chưa có luồng riêng: hiện chỉ phân loại để báo cáo. */
  labelOnly: boolean;
}

export const CONTRACT_MODEL_PROFILES: Record<ContractModel, ContractModelProfile> = {
  SAN_XUAT_ON_DINH: {
    hint: 'Sản phẩm đã định hình. Mỗi lần đặt chỉ khác số lượng, giá, ngày giao.',
    callOffs: true,
    endsAfterSample: false,
    designGate: false,
    labelOnly: false
  },
  PROTO_HANG_MAU: {
    hint: 'Số lượng nhỏ, nhiều chủng loại. Đơn kết thúc khi khách nhận mẫu, không mở sản xuất loạt.',
    callOffs: false,
    endsAfterSample: true,
    designGate: false,
    labelOnly: false
  },
  THIET_KE_THEO_DAC_TA: {
    hint: 'Công ty thiết kế và phát triển theo đặc tả. Phải chốt thiết kế rồi mới sản xuất loạt.',
    callOffs: false,
    endsAfterSample: false,
    designGate: true,
    labelOnly: false
  },
  SAN_PHAM_TU_PHAT_TRIEN: {
    hint: 'Chưa có luồng riêng, hiện chỉ dùng để phân loại.',
    callOffs: false,
    endsAfterSample: false,
    designGate: false,
    labelOnly: true
  },
  HOP_TAC_SAN_PHAM: {
    hint: 'Chưa có luồng riêng, hiện chỉ dùng để phân loại.',
    callOffs: false,
    endsAfterSample: false,
    designGate: false,
    labelOnly: true
  },
  GIAI_PHAP_DE_TAI: {
    hint: 'Chưa có luồng riêng, hiện chỉ dùng để phân loại.',
    callOffs: false,
    endsAfterSample: false,
    designGate: false,
    labelOnly: true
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
  return user.departmentCode === 'PHONG_KINH_DOANH' && (user.entity === 'ALL' || user.entity === entity);
}

export function canFreezeDesign(user: Actor | null | undefined, entity: string): boolean {
  if (isExecutiveUser(user)) return true;
  if (!user || (user.entity !== 'ALL' && user.entity !== entity)) return false;
  return isDeptHeadOf(user, 'KHOI_RD_CONG_NGHE');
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

/** Cổng theo loại hình, áp dụng thêm vào cổng nghiệm thu hàng mẫu sẵn có. Chỉ kiểm ở giao diện. */
export function contractMassProductionGate(
  contract: Pick<ERPContract, 'contractModel' | 'designPhase'>
): Gate<true> {
  if (!isContractModel(contract.contractModel)) return { ok: true, value: true };
  const profile = CONTRACT_MODEL_PROFILES[contract.contractModel];
  if (profile.endsAfterSample) {
    return fail('Hợp đồng proto, hàng mẫu kết thúc khi khách nhận mẫu, không sản xuất loạt.');
  }
  if (profile.designGate && currentDesignPhase(contract) !== 'SAN_XUAT') {
    return fail('Hợp đồng thiết kế theo đặc tả phải chốt thiết kế rồi mới sản xuất loạt.');
  }
  return { ok: true, value: true };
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
