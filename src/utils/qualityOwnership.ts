/**
 * Phòng phụ trách biên bản hàng không phù hợp (NCR) theo khâu kiểm tra.
 *
 * Cơ cấu MIG giai đoạn 1: kiểm tra hàng đầu vào (IQC) do phòng chịu trách nhiệm lô hàng
 * phụ trách (Mua hàng, Kinh doanh, Chi nhánh 1; bên MVN là P. Mua hàng – XNK, P. KH-SX-KD);
 * kiểm tra trong sản xuất và trước khi xuất (IPQC, OQC) do khối kỹ thuật phụ trách
 * (MIG: Ban Công nghệ). Thông tin này chỉ để phân việc và lọc danh sách;
 * quyền đọc/ghi và quyền duyệt đóng NCR vẫn do firestore.rules quyết định.
 */
import type { ERPDepartmentCode } from '../types/erp';
import { orgUnitOfAccount, orgUnitsFor, type OrgUnit } from './orgStructure';

export type QcStage = 'IQC' | 'IPQC' | 'OQC';

export const QC_STAGES: Array<{ stage: QcStage; label: string }> = [
  { stage: 'IQC', label: 'IQC – Hàng đầu vào' },
  { stage: 'IPQC', label: 'IPQC – Trong sản xuất' },
  { stage: 'OQC', label: 'OQC – Trước khi xuất' }
];

type RecordLike = { entity?: string; stage?: string; ownerUnitId?: string };
type AccountLike = { entity?: string; departmentCode: ERPDepartmentCode; departmentName?: string };

const STAGE_DEPTS: Record<QcStage, ERPDepartmentCode[]> = {
  IQC: ['PHONG_MUA_HANG_KHO', 'PHONG_KINH_DOANH'],
  IPQC: ['KHOI_RD_CONG_NGHE', 'PHONG_QA_QC'],
  OQC: ['KHOI_RD_CONG_NGHE', 'PHONG_QA_QC']
};

export const isQcStage = (value: unknown): value is QcStage =>
  value === 'IQC' || value === 'IPQC' || value === 'OQC';

export const qcStageLabel = (stage: unknown): string =>
  QC_STAGES.find((s) => s.stage === stage)?.label || '';

/** Các đơn vị có thể phụ trách một khâu kiểm tra của pháp nhân, theo đúng thứ tự ưu tiên. */
export const qcOwnerUnits = (entity: string | undefined, stage: QcStage): OrgUnit[] => {
  const units = orgUnitsFor(entity).filter((u) => !u.legacy);
  return STAGE_DEPTS[stage].flatMap((dept) => units.filter((u) => u.permissionDept === dept));
};

/**
 * Đơn vị phụ trách mặc định khi lập biên bản: đơn vị của người lập nếu đơn vị đó được phụ trách
 * khâu này ở đúng pháp nhân của biên bản, không thì đơn vị đầu tiên trong danh sách.
 */
export const defaultQcOwner = (
  entity: string | undefined,
  stage: QcStage,
  creator: AccountLike | null | undefined
): OrgUnit | undefined => {
  const options = qcOwnerUnits(entity, stage);
  const own = creator ? orgUnitOfAccount(creator) : undefined;
  return options.find((u) => u.id === own?.id) || options[0];
};

/** Đơn vị phụ trách của biên bản. Biên bản cũ chưa ghi khâu kiểm tra thì chưa có phòng phụ trách. */
export const qcOwnerOf = (record: RecordLike): OrgUnit | undefined => {
  if (!isQcStage(record.stage)) return undefined;
  const options = qcOwnerUnits(record.entity, record.stage);
  return options.find((u) => u.id === record.ownerUnitId) || options[0];
};

/** Biên bản có thuộc việc của đơn vị mà tài khoản này đang ở không. */
export const qcRecordOfAccountUnit = (record: RecordLike, account: AccountLike | null | undefined): boolean => {
  if (!account) return false;
  const unit = orgUnitOfAccount(account);
  return Boolean(unit) && qcOwnerOf(record)?.id === unit?.id;
};
