/**
 * Phòng phụ trách phiếu bảo hành / CSKH.
 *
 * Cơ cấu MIG giai đoạn 1 không còn phòng CSKH riêng: phiếu do Kinh doanh hoặc
 * Chi nhánh 1 phụ trách theo sản phẩm, Ban Công nghệ phối hợp. Thông tin này chỉ để
 * phân việc và lọc danh sách; quyền đọc/ghi phiếu vẫn do firestore.rules quyết định.
 */
import type { ERPDepartmentCode } from '../types/erp';
import { findOrgUnitById, orgUnitOfAccount, orgUnitsFor, type OrgUnit } from './orgStructure';

type TicketLike = { entity?: string; ownerUnitId?: string; coopUnitIds?: string[] };
type AccountLike = { entity?: string; departmentCode: ERPDepartmentCode; departmentName?: string };

/** Các đơn vị có thể phụ trách phiếu của một pháp nhân (đơn vị kinh doanh của pháp nhân đó). */
export const warrantyOwnerUnits = (entity: string | undefined): OrgUnit[] =>
  orgUnitsFor(entity).filter((u) => u.permissionDept === 'PHONG_KINH_DOANH' && !u.legacy);

/** Đơn vị kỹ thuật phối hợp mặc định của pháp nhân. */
export const defaultCoopUnit = (entity: string | undefined): OrgUnit | undefined =>
  orgUnitsFor(entity).find((u) => u.permissionDept === 'KHOI_RD_CONG_NGHE' && !u.legacy);

/**
 * Đơn vị phụ trách mặc định khi lập phiếu: đơn vị của người lập nếu đó là đơn vị kinh doanh
 * của đúng pháp nhân trên phiếu, không thì đơn vị kinh doanh đầu tiên của pháp nhân.
 */
export const defaultWarrantyOwner = (
  ticketEntity: string | undefined,
  creator: AccountLike | null | undefined
): OrgUnit | undefined => {
  const options = warrantyOwnerUnits(ticketEntity);
  const own = creator ? orgUnitOfAccount(creator) : undefined;
  return options.find((u) => u.id === own?.id) || options[0];
};

/** Đơn vị phụ trách hiện tại của phiếu (phiếu cũ chưa gán thì lấy mặc định của pháp nhân). */
export const warrantyOwnerOf = (ticket: TicketLike): OrgUnit | undefined => {
  const options = warrantyOwnerUnits(ticket.entity);
  return options.find((u) => u.id === ticket.ownerUnitId) || options[0];
};

export const warrantyCoopUnitsOf = (ticket: TicketLike): OrgUnit[] => {
  const picked = (ticket.coopUnitIds || [])
    .map((id) => findOrgUnitById(id))
    .filter((u): u is OrgUnit => Boolean(u));
  if (picked.length > 0) return picked;
  const fallback = defaultCoopUnit(ticket.entity);
  return fallback ? [fallback] : [];
};

/** Phiếu có thuộc việc của đơn vị mà tài khoản này đang ở không (phụ trách hoặc phối hợp). */
export const ticketInvolvesAccount = (ticket: TicketLike, account: AccountLike | null | undefined): boolean => {
  if (!account) return false;
  const unit = orgUnitOfAccount(account);
  if (!unit) return false;
  return (
    warrantyOwnerOf(ticket)?.id === unit.id || warrantyCoopUnitsOf(ticket).some((u) => u.id === unit.id)
  );
};

/**
 * Gộp các lần sửa liên tiếp trên cùng một bản ghi khi lần lưu trước chưa xong.
 * Mỗi ô chọn chỉ gửi phần nó đổi; lần lưu sau mang theo phần đang lưu dở của lần trước,
 * nên đổi "bước" rồi đổi "phòng phụ trách" ngay sau đó không ghi đè lẫn nhau.
 */
export function makePatchSaver<T extends { id: string }>() {
  const pending: Record<string, Partial<T>> = {};
  return async (item: T, patch: Partial<T>, save: (next: T) => Promise<void>): Promise<void> => {
    const merged = { ...pending[item.id], ...patch };
    pending[item.id] = merged;
    try {
      await save({ ...item, ...merged, updatedAt: new Date().toISOString() } as T);
    } finally {
      if (pending[item.id] === merged) delete pending[item.id];
    }
  };
}
