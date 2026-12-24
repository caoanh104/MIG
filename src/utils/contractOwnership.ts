/**
 * Phòng phụ trách hợp đồng và việc nhận hàng đối tác cấp, theo cơ cấu phòng ban mới.
 *
 * Kinh doanh và Chi nhánh 1 dùng chung nhóm quyền nên hợp đồng ghi rõ phòng nào phụ trách.
 * Hàng đối tác cấp (hợp đồng hợp tác làm sản phẩm) do Mua hàng – Kho hoặc QA xác nhận đã nhận qua hàm máy chủ
 * confirmPartnerGoods. Ở đây chỉ để phân việc và hiện nút; quyền ghi xét ở máy chủ và firestore.rules.
 */
import type { ContractCollaboration, ERPContract } from '../types/erp';
import { isAccountActive, isExecutiveUser } from './dutyRoles';
import { orgUnitOfAccount, type OrgUnit } from './orgStructure';
import { pendingPartnerItems } from './contractModel';
import { warrantyOwnerUnits } from './serviceOwnership';
import { isDeptMember } from './extraDepartments';

type Actor = Parameters<typeof isExecutiveUser>[0];
type AccountLike = Parameters<typeof orgUnitOfAccount>[0];

/** Các phòng có thể phụ trách hợp đồng của một pháp nhân (đơn vị kinh doanh của pháp nhân đó). */
export const contractOwnerUnits = (entity: string | undefined): OrgUnit[] => warrantyOwnerUnits(entity);

/** Hợp đồng cũ chưa gán thì coi như phòng kinh doanh đầu tiên của pháp nhân phụ trách. */
export const contractOwnerOf = (contract: Pick<ERPContract, 'entity' | 'ownerUnitId'>): OrgUnit | undefined => {
  const options = contractOwnerUnits(contract.entity);
  return options.find((unit) => unit.id === contract.ownerUnitId) || options[0];
};

export const isContractOwnerOption = (entity: string | undefined, unitId: string): boolean =>
  contractOwnerUnits(entity).some((unit) => unit.id === unitId);

/** Hợp đồng có thuộc phòng mà tài khoản này đang ở không. */
export const contractOwnedByAccount = (
  contract: Pick<ERPContract, 'entity' | 'ownerUnitId'>,
  account: AccountLike | null | undefined
): boolean => {
  if (!account) return false;
  const unit = orgUnitOfAccount(account);
  return Boolean(unit) && contractOwnerOf(contract)?.id === unit?.id;
};

/**
 * Xác nhận đã nhận hàng đối tác cấp: P. Mua hàng – Kho, P. QA/QC của đúng pháp nhân (MVN thêm P. KH-SX-KD giữ kho),
 * hoặc Ban Tổng Giám đốc. Chỉ để hiện nút; máy chủ xét lại (functions/src/partnerGoods.ts canConfirmPartnerGoods).
 */
export function canReceivePartnerGoods(user: Actor, entity: string): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (isExecutiveUser(user)) return true;
  const actor = user as { departmentCode?: string; entity?: string };
  if (actor.entity !== 'ALL' && actor.entity !== entity) return false;
  const depts = ['PHONG_MUA_HANG_KHO', 'PHONG_QA_QC', ...(entity === 'MVN' ? ['PHONG_KINH_DOANH'] : [])];
  return depts.some((dept) => isDeptMember(user, dept));
}

/** Hợp đồng hợp tác còn hàng đối tác chưa có biên nhận máy chủ, để Mua hàng – Kho theo dõi. */
export function partnerGoodsQueue<T extends Pick<ERPContract, 'contractModel' | 'collaboration' | 'partnerReceipts'>>(contracts: T[]): T[] {
  return contracts.filter(
    (contract) =>
      contract.contractModel === 'HOP_TAC_SAN_PHAM' &&
      pendingPartnerItems(contract.collaboration?.items, contract.partnerReceipts) > 0
  );
}

/**
 * Kinh doanh và Mua hàng cùng ghi vào phần hợp tác. Khi Kinh doanh lưu, phần Mua hàng đã xác nhận
 * nhận hàng trong bản mới nhất được giữ nguyên, không bị bản đang mở ghi đè về "chờ giao".
 */
export function keepReceivedItems(
  next: ContractCollaboration,
  latest: ContractCollaboration | undefined | null
): ContractCollaboration {
  const received = new Map((latest?.items || []).filter((item) => item.status === 'DA_NHAN').map((item) => [item.id, item]));
  if (received.size === 0) return next;
  return { ...next, items: next.items.map((item) => received.get(item.id) || item) };
}
