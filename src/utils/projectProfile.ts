/**
 * Lưu đồ V10.03, bước I (đơn MIG và đơn R&D): Kinh doanh khai thác yêu cầu của khách, trao đổi
 * mô hình hợp tác và lập "bản thông tin dự án" (tính năng, số lượng, thời gian, target price).
 * Hồ sơ lưu trên cơ hội (erp_leads.projectProfile). Phiếu duyệt nhận làm đơn chép lại một bản tóm tắt.
 * Mô hình hợp đồng được gợi ý từ mô hình hợp tác, không có thì từ loại đơn.
 */
import type { ContractModel, CooperationModel, ProjectProfile } from '../types/erp';
import { CONTRACT_MODEL_LABELS, suggestContractModel } from './contractModel';

export const COOPERATION_ORDER: CooperationModel[] = [
  'SAN_PHAM_CO_SAN',
  'SAN_XUAT_THEO_THIET_KE_KHACH',
  'LAM_MAU',
  'THIET_KE_THEO_YEU_CAU',
  'HOP_TAC_PHAT_TRIEN',
  'DE_TAI_GIAI_PHAP'
];

export const COOPERATION_LABELS: Record<CooperationModel, string> = {
  SAN_PHAM_CO_SAN: 'Bán sản phẩm, thiết kế có sẵn của công ty',
  SAN_XUAT_THEO_THIET_KE_KHACH: 'Sản xuất, gia công theo thiết kế của khách',
  LAM_MAU: 'Làm mẫu, prototype số lượng nhỏ',
  THIET_KE_THEO_YEU_CAU: 'Thiết kế theo yêu cầu của khách',
  HOP_TAC_PHAT_TRIEN: 'Hợp tác cùng làm sản phẩm',
  DE_TAI_GIAI_PHAP: 'Giải pháp, đề tài nghiên cứu'
};

const COOPERATION_CONTRACT: Record<CooperationModel, ContractModel> = {
  SAN_PHAM_CO_SAN: 'SAN_PHAM_TU_PHAT_TRIEN',
  SAN_XUAT_THEO_THIET_KE_KHACH: 'SAN_XUAT_ON_DINH',
  LAM_MAU: 'PROTO_HANG_MAU',
  THIET_KE_THEO_YEU_CAU: 'THIET_KE_THEO_DAC_TA',
  HOP_TAC_PHAT_TRIEN: 'HOP_TAC_SAN_PHAM',
  DE_TAI_GIAI_PHAP: 'GIAI_PHAP_DE_TAI'
};

export const PROFILE_REQUIREMENTS_MAX = 1200;
export const PROFILE_MARKET_MAX = 600;

export function isCooperationModel(value: unknown): value is CooperationModel {
  return typeof value === 'string' && (COOPERATION_ORDER as string[]).includes(value);
}

/** Mô hình hợp tác quyết định trước; chưa chọn thì gợi ý theo loại đơn (như ContractModelPanel). */
export function suggestProjectContractModel(
  orderType: string | undefined,
  cooperation: string | undefined
): ContractModel | '' {
  if (isCooperationModel(cooperation)) return COOPERATION_CONTRACT[cooperation];
  return suggestContractModel(orderType);
}

/** Cảnh báo khi mô hình hợp tác và loại đơn lệch nhau (vẫn cho lưu, người duyệt đọc được). */
export function cooperationMismatch(orderType: string | undefined, cooperation: string | undefined): string {
  if (!isCooperationModel(cooperation) || !orderType) return '';
  const rd = orderType === 'NGHIEN_CUU_PHAT_TRIEN' || orderType === 'DON_PHAT_TRIEN';
  const legacy = orderType === 'SAN_PHAM_CU' || orderType === 'GIA_CONG_CU';
  if (rd && (cooperation === 'SAN_PHAM_CO_SAN' || cooperation === 'SAN_XUAT_THEO_THIET_KE_KHACH')) {
    return 'Đơn cần nghiên cứu phát triển nhưng mô hình hợp tác là sản phẩm có sẵn hoặc sản xuất theo thiết kế khách. Kiểm tra lại.';
  }
  if (legacy && (cooperation === 'THIET_KE_THEO_YEU_CAU' || cooperation === 'DE_TAI_GIAI_PHAP')) {
    return 'Đơn sản phẩm cũ nhưng mô hình hợp tác cần thiết kế mới. Kiểm tra lại loại đơn.';
  }
  return '';
}

export function emptyProjectProfile(lead: {
  customerNeed?: string;
  productInterest?: string;
  expectedCloseDate?: string;
  projectProfile?: ProjectProfile;
}): ProjectProfile {
  if (lead.projectProfile) return { ...lead.projectProfile };
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(lead.expectedCloseDate || '') ? (lead.expectedCloseDate as string) : '';
  return {
    requirements: (lead.customerNeed || lead.productInterest || '').slice(0, PROFILE_REQUIREMENTS_MAX),
    expectedQuantity: 0,
    targetUnitPriceVnd: 0,
    desiredDeadline: deadline,
    cooperationModel: '',
    suggestedContractModel: '',
    marketNote: ''
  };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Các mục còn thiếu, theo thứ tự hiện trên form. Rỗng: đủ để trình duyệt nhận làm đơn. */
export function projectProfileIssues(profile: ProjectProfile | undefined | null): string[] {
  if (!profile) return ['Chưa lập hồ sơ dự án.'];
  const issues: string[] = [];
  const requirements = (profile.requirements || '').trim();
  if (requirements.length < 10) issues.push('Ghi yêu cầu của khách (ít nhất 10 ký tự).');
  if (requirements.length > PROFILE_REQUIREMENTS_MAX) issues.push(`Yêu cầu của khách tối đa ${PROFILE_REQUIREMENTS_MAX} ký tự.`);
  if (!(Number(profile.expectedQuantity) > 0)) issues.push('Nhập số lượng dự kiến lớn hơn 0.');
  if (!(Number(profile.targetUnitPriceVnd) >= 0)) issues.push('Giá mục tiêu không được âm.');
  if (!validDate(profile.desiredDeadline || '')) issues.push('Chọn thời hạn khách mong muốn.');
  if (!isCooperationModel(profile.cooperationModel)) issues.push('Chọn mô hình hợp tác với khách.');
  if ((profile.marketNote || '').length > PROFILE_MARKET_MAX) issues.push(`Ghi chú thị trường tối đa ${PROFILE_MARKET_MAX} ký tự.`);
  return issues;
}

export function normalizeProjectProfile(
  profile: ProjectProfile,
  orderType: string | undefined,
  by: string,
  now: Date = new Date()
): ProjectProfile {
  const cooperation = isCooperationModel(profile.cooperationModel) ? profile.cooperationModel : '';
  return {
    requirements: (profile.requirements || '').trim().slice(0, PROFILE_REQUIREMENTS_MAX),
    expectedQuantity: Math.max(0, Math.round(Number(profile.expectedQuantity) || 0)),
    targetUnitPriceVnd: Math.max(0, Math.round(Number(profile.targetUnitPriceVnd) || 0)),
    desiredDeadline: profile.desiredDeadline || '',
    cooperationModel: cooperation,
    suggestedContractModel: suggestProjectContractModel(orderType, cooperation),
    marketNote: (profile.marketNote || '').trim().slice(0, PROFILE_MARKET_MAX),
    updatedAt: now.toISOString(),
    updatedBy: by.slice(0, 120)
  };
}

function viDate(value: string): string {
  const [y, m, d] = (value || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : value;
}

function vnd(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

/** Bản tóm tắt cho phiếu duyệt nhận làm đơn (brief tối đa 2000 ký tự theo firestore.rules). */
export function projectProfileBrief(profile: ProjectProfile, orderType: string | undefined, extra = ''): string {
  const cooperation = isCooperationModel(profile.cooperationModel) ? COOPERATION_LABELS[profile.cooperationModel] : 'chưa chọn';
  const model = profile.suggestedContractModel || suggestProjectContractModel(orderType, profile.cooperationModel);
  const target = profile.targetUnitPriceVnd > 0
    ? `${vnd(profile.targetUnitPriceVnd)}/đơn vị (≈ ${vnd(profile.targetUnitPriceVnd * profile.expectedQuantity)})`
    : 'khách chưa đưa';
  const parts = [
    `Yêu cầu khách: ${profile.requirements.trim()}`,
    `Số lượng dự kiến: ${profile.expectedQuantity.toLocaleString('vi-VN')}`,
    `Giá mục tiêu: ${target}`,
    `Thời hạn mong muốn: ${viDate(profile.desiredDeadline)}`,
    `Mô hình hợp tác: ${cooperation}`,
    `Hợp đồng gợi ý: ${model ? CONTRACT_MODEL_LABELS[model] : 'chưa xác định'}`
  ];
  if (profile.marketNote?.trim()) parts.push(`Thị trường: ${profile.marketNote.trim()}`);
  if (extra.trim()) parts.push(`Ghi chú: ${extra.trim()}`);
  const text = parts.join('\n');
  return text.length > 2000 ? `${text.slice(0, 1997)}...` : text;
}

/** Giá trị đơn ước tính từ hồ sơ (để gợi ý ô giá trị khi trình). 0 nếu chưa có giá mục tiêu. */
export function profileEstimatedValue(profile: Pick<ProjectProfile, 'expectedQuantity' | 'targetUnitPriceVnd'>): number {
  const total = (Number(profile.expectedQuantity) || 0) * (Number(profile.targetUnitPriceVnd) || 0);
  return total > 0 ? Math.round(total) : 0;
}

