import type { ERPApprovalRequest, ERPUserAccount } from '../types/erp';
import { canDecideAttendanceApproval } from './attendance';
import { isSalesProcessKind } from './salesProcess';
import { isExtraDeptHead } from './extraDepartments';

export type FinanceDuty = 'KE_TOAN_VIEN' | 'KE_TOAN_TRUONG';

type DutyUser = Pick<ERPUserAccount, 'role' | 'departmentCode' | 'entity' | 'status'> & {
  financeDuty?: FinanceDuty | string;
  id?: string;
  email?: string;
};

/** Hồ sơ tài chính chưa gắn chức danh được coi là Kế toán viên. */
export function financeDutyOf(user: DutyUser | null | undefined): FinanceDuty | null {
  if (!user || user.departmentCode !== 'PHONG_TAI_CHINH_KE_TOAN') return null;
  return user.financeDuty === 'KE_TOAN_TRUONG' ? 'KE_TOAN_TRUONG' : 'KE_TOAN_VIEN';
}

export function isAccountActive(user: DutyUser | null | undefined): boolean {
  if (!user) return false;
  return user.status !== 'LOCKED' && user.status !== 'DELETED';
}

export function isExecutiveUser(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

/** Trưởng phòng chính (rules so role/departmentCode trực tiếp). */
export function isDeptHeadOf(user: DutyUser | null | undefined, departmentCode: string): boolean {
  if (!isAccountActive(user) || !user) return false;
  return user.role === 'DEPT_HEAD' && user.departmentCode === departmentCode;
}

/**
 * Như isDeptHeadOf của firestore.rules (activeDeptHead): trưởng phòng chính hoặc trưởng phòng kiêm nhiệm còn hạn
 * (extraDeptHeadUntil). Chỉ dùng ở chỗ rules gọi isDeptHeadOf: duyệt ECN, NCR, xác nhận quét, chính sách giá KD.
 */
export function isRulesDeptHeadOf(user: DutyUser | null | undefined, departmentCode: string): boolean {
  if (!isAccountActive(user) || !user) return false;
  return isDeptHeadOf(user, departmentCode) || isExtraDeptHead(user as { extraDeptHeadUntil?: unknown }, departmentCode);
}

/** Sửa hệ thống tài khoản: Kế toán trưởng, Ban Giám đốc, quản trị viên. */
export function canEditChart(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return isExecutiveUser(user) || financeDutyOf(user) === 'KE_TOAN_TRUONG';
}

/**
 * Kế toán trưởng, Ban Giám đốc, quản trị viên, hoặc claim canConfirmAccountingCash
 * (đã cấp trước khi có financeDuty) được xác nhận tiền và duyệt phiếu chi.
 */
export function canConfirmCash(user: DutyUser | null | undefined, tokenClaim?: boolean): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (tokenClaim === true) return true;
  return isExecutiveUser(user) || financeDutyOf(user) === 'KE_TOAN_TRUONG';
}

/** Hồ sơ tài chính chưa gắn chức danh giữ Kế toán viên. --promote mới nâng Kế toán trưởng. */
export function nextFinanceDuty(
  current: unknown,
  profileId: string,
  promoteIds: ReadonlySet<string>
): FinanceDuty {
  if (promoteIds.has(profileId)) return 'KE_TOAN_TRUONG';
  if (current === 'KE_TOAN_TRUONG') return 'KE_TOAN_TRUONG';
  return 'KE_TOAN_VIEN';
}

/** Kế toán viên trở lên được lập phiếu thu/chi ở trạng thái chờ. */
export function canPrepareFinance(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return isExecutiveUser(user) || user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN';
}

export function canApproveEcn(user: DutyUser | null | undefined): boolean {
  return isExecutiveUser(user) || isRulesDeptHeadOf(user, 'KHOI_RD_CONG_NGHE');
}

export function canApproveNcr(user: DutyUser | null | undefined): boolean {
  return isExecutiveUser(user) || isRulesDeptHeadOf(user, 'PHONG_QA_QC');
}

export function canConfirmScan(user: DutyUser | null | undefined): boolean {
  return (
    isExecutiveUser(user) ||
    isRulesDeptHeadOf(user, 'KHOI_SAN_XUAT_MES') ||
    isRulesDeptHeadOf(user, 'PHONG_QA_QC')
  );
}

export function canReadPayroll(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return (
    isExecutiveUser(user) ||
    user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN' ||
    user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU'
  );
}

export function canReadAllCommissions(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return (
    isExecutiveUser(user) ||
    user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN' ||
    isDeptHeadOf(user, 'PHONG_KINH_DOANH')
  );
}

export type EntityListFilter = { field: string; value: string };

/** null = được xem mọi pháp nhân (admin, BGĐ, hồ sơ entity ALL). */
export function listEntityScope(user: DutyUser | null | undefined): 'MIG' | 'MVN' | 'MSG' | null {
  if (!user) return 'MIG';
  if (isExecutiveUser(user) || user.entity === 'ALL') return null;
  if (user.entity === 'MVN' || user.entity === 'MSG' || user.entity === 'MIG') return user.entity;
  return 'MIG';
}

/**
 * Pháp nhân khóa trên header. null khi chưa đăng nhập, hoặc khi được chọn mọi pháp nhân
 * (quản trị, Ban TGĐ, hồ sơ entity ALL). Nhân sự một pháp nhân — kể cả kế toán có hồ sơ
 * MIG/MVN/MSG — trả về đúng pháp nhân đó. Không dùng listEntityScope(null): hàm đó trả MIG
 * để truy vấn an toàn khi chưa có người dùng, không phải để đổi bộ chọn.
 */
export function pinnedOperatingEntity(user: DutyUser | null | undefined): 'MIG' | 'MVN' | 'MSG' | null {
  if (!user) return null;
  return listEntityScope(user);
}

/**
 * Pháp nhân ghi lên bản ghi mới.
 * Nhân sự bị khóa một pháp nhân luôn ghi pháp nhân hồ sơ, dù header đang ALL hay pháp nhân khác.
 * Người được chọn mọi pháp nhân: ALL ghi MIG, còn lại ghi pháp nhân đang chọn.
 */
export function recordEntityFor(
  user: DutyUser | null | undefined,
  selectedEntity: string | null | undefined
): 'MIG' | 'MVN' | 'MSG' {
  const scope = listEntityScope(user);
  if (scope) return scope;
  if (selectedEntity === 'MIG' || selectedEntity === 'MVN' || selectedEntity === 'MSG') return selectedEntity;
  return 'MIG';
}

function entityListFilter(user: DutyUser | null | undefined): EntityListFilter[] {
  const scope = listEntityScope(user);
  return scope ? [{ field: 'entity', value: scope }] : [];
}

/** Nhật ký đăng nhập và kiểm toán: admin, Ban TGĐ, phòng nhân sự. */
export function isSecurityLogReader(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return (
    user.role === 'SUPREME_ADMIN' ||
    user.departmentCode === 'BAN_TONG_GIAM_DOC' ||
    user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU'
  );
}

/** Hàng tờ trình: trưởng phòng, tài chính, Ban TGĐ, quản trị. */
export function isApprovalQueueReader(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return (
    isExecutiveUser(user) ||
    user.role === 'DEPT_HEAD' ||
    user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN'
  );
}

export function auditLogListEquals(
  user: DutyUser | null | undefined,
  authUid: string | undefined
): EntityListFilter[] {
  if (isSecurityLogReader(user)) return entityListFilter(user);
  return [{ field: 'actorUid', value: authUid || '__none__' }];
}

export function loginLogListEquals(
  user: DutyUser | null | undefined,
  authUid: string | undefined
): EntityListFilter[] {
  if (isSecurityLogReader(user)) return entityListFilter(user);
  return [{ field: 'uid', value: authUid || '__none__' }];
}

export function approvalListEquals(user: DutyUser | null | undefined): EntityListFilter[] {
  if (isApprovalQueueReader(user)) return entityListFilter(user);
  return [{ field: 'requesterUid', value: user?.id || '__none__' }];
}

export function approvalNeedsChiefAccountant(item: Pick<ERPApprovalRequest, 'sourceType' | 'moduleCode'>): boolean {
  return item.sourceType === 'erp_finance_entries' || item.moduleCode === '15_TAI_CHINH';
}

/** Ban TGĐ / quản trị sửa ngưỡng duyệt theo pháp nhân. */
export function canEditSalesThreshold(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

/**
 * Duyệt nhận đơn, tờ trình giá và kế hoạch.
 * Tuyến trưởng phòng: Trưởng phòng KD. Riêng duyệt nhận làm đơn của MVN: Trưởng phòng KH-SX-KD
 * (phòng Kinh doanh của MVN). Tờ trình giá và kế hoạch MVN vẫn để trưởng khối sản xuất duyệt.
 * Ban TGĐ luôn duyệt thay bậc này. Từ ngưỡng trở lên: chỉ Ban TGĐ.
 */
export function canDecideSalesProcess(
  user: DutyUser | null | undefined,
  item: Pick<ERPApprovalRequest, 'routeTo' | 'entity' | 'requesterUid' | 'kind'>
): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (item.requesterUid && user.id && item.requesterUid === user.id) return false;
  if (user.role === 'SUPREME_ADMIN') return true;
  const itemEntity = item.entity === 'MVN' || item.entity === 'MSG' || item.entity === 'MIG' ? item.entity : 'MIG';
  if (user.departmentCode === 'BAN_TONG_GIAM_DOC' && (item.routeTo === 'BAN_TONG_GIAM_DOC' || item.routeTo === 'TRUONG_PHONG_KD')) {
    return true;
  }
  if (item.routeTo === 'TRUONG_PHONG_KD') {
    if (user.entity !== 'ALL' && user.entity !== itemEntity) return false;
    const salesHead = user.role === 'DEPT_HEAD' && user.departmentCode === 'PHONG_KINH_DOANH';
    const mvnProductionHead =
      item.kind !== 'FEASIBILITY' &&
      itemEntity === 'MVN' &&
      user.role === 'DEPT_HEAD' &&
      user.departmentCode === 'KHOI_SAN_XUAT_MES';
    return salesHead || mvnProductionHead;
  }
  return false;
}

/** Ban TGĐ thấy phiếu bậc trưởng phòng trong nhóm duyệt thay. */
export function seesSalesCoverQueue(user: DutyUser | null | undefined): boolean {
  if (!isAccountActive(user) || !user) return false;
  return user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
}

export function isSalesCoverItem(item: Pick<ERPApprovalRequest, 'kind' | 'routeTo'>): boolean {
  return isSalesProcessKind(item.kind) && item.routeTo === 'TRUONG_PHONG_KD';
}

export function canDecideApprovalItem(
  user: DutyUser | null | undefined,
  item: Pick<ERPApprovalRequest, 'sourceType' | 'moduleCode' | 'requesterUid' | 'createdByUid' | 'status' | 'kind' | 'routeTo' | 'entity' | 'approverUids' | 'attStep' | 'deptCode' | 'managerUid'>,
  tokenCanConfirmCash?: boolean
): boolean {
  if (!isAccountActive(user) || !user) return false;
  if (item.sourceType === 'erp_attendance' || item.moduleCode === '24_CHAM_CONG') {
    return canDecideAttendanceApproval(user, item);
  }
  // Hồ sơ năng lực (18): chỉ Ban TGĐ, không tự duyệt trừ quản trị tối cao. Máy chủ (writeCapability) xét lại.
  if (item.sourceType === 'erp_capability_docs') {
    // Người Văn phòng mang role SUPREME_ADMIN là bên trình, không phải bên duyệt.
    if (user.role === 'SUPREME_ADMIN') return user.departmentCode !== 'PHONG_HANH_CHINH_NHAN_SU';
    return user.departmentCode === 'BAN_TONG_GIAM_DOC' && user.id !== item.requesterUid && user.id !== item.createdByUid;
  }
  if (item.requesterUid && item.requesterUid === user.id) return false;
  if (item.sourceType === 'erp_doc_revisions' || item.moduleCode === '21_KIEM_SOAT_TAI_LIEU') {
    if (item.createdByUid && item.createdByUid === user.id) return false;
    const board = user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
    return board || Boolean(user.id && (item.approverUids || []).includes(user.id));
  }
  if (isSalesProcessKind(item.kind)) return canDecideSalesProcess(user, item);
  // Đề nghị mua (08): dưới ngưỡng Trưởng P. Mua hàng, từ ngưỡng Ban TGĐ. Máy chủ (writeStock prDecide) xét lại.
  if (item.sourceType === 'erp_stock') {
    if (item.createdByUid && item.createdByUid === user.id) return false;
    return isExecutiveUser(user) || (String(item.routeTo) === 'TRUONG_PHONG_MH' && isDeptHeadOf(user, 'PHONG_MUA_HANG_KHO'));
  }
  // Lưu đồ đơn hàng V10.03 bước IV: hợp đồng do Ban TGĐ duyệt.
  if (item.sourceType === 'erp_contracts') return isExecutiveUser(user);
  if (approvalNeedsChiefAccountant(item)) return canConfirmCash(user, tokenCanConfirmCash);
  // Biên bản chuyển giai đoạn (06) phải quyết định tại màn hình của nó: ở đó mới có Go có điều kiện,
  // "trình Ban TGĐ" và ghi điều kiện. Hộp phê duyệt chỉ để nhìn thấy việc đang chờ.
  if (item.sourceType === 'erp_ecn' && item.moduleCode === '06_RD_NPI') return false;
  // Ý tưởng sản phẩm (KD04) đi nhờ luồng erp_ecn nhưng chủ trương do Ban Tổng Giám đốc quyết định.
  if (item.sourceType === 'erp_ecn' && item.moduleCode === 'KD04') return isExecutiveUser(user);
  // Kế hoạch kinh doanh của Chi nhánh 1 (lưu đồ VIII.2) cũng đi nhờ erp_ecn, Ban Tổng Giám đốc duyệt.
  if (item.sourceType === 'erp_ecn' && item.moduleCode === 'CN1') return isExecutiveUser(user);
  if (item.sourceType === 'erp_ecn' || item.moduleCode === '07_SAN_PHAM_CAU_HINH') return canApproveEcn(user);
  if (item.sourceType === 'erp_ncr' || item.moduleCode === '12_CHAT_LUONG') return canApproveNcr(user);
  if (item.sourceType === 'erp_scan_events' || item.moduleCode === '11_THUC_HIEN_SX') return canConfirmScan(user);
  if (item.moduleCode === '27_HANH_CHINH' || item.sourceType === 'erp_office_admin') {
    const office = item as typeof item & { departmentCode?: string; brief?: string; amountVnd?: number };
    if (item.requesterUid && item.requesterUid === user.id) return false;
    if (office.brief === 'BOARD') return isExecutiveUser(user);
    if (office.brief === 'CLAIM') return isDeptHeadOf(user, office.departmentCode || '');
    return isExecutiveUser(user) || isDeptHeadOf(user, 'PHONG_HANH_CHINH_NHAN_SU');
  }
  if (item.sourceType === 'erp_hr_office' || item.moduleCode === '25_TUYEN_DUNG_KPI') {
    return isExecutiveUser(user) || isDeptHeadOf(user, 'PHONG_HANH_CHINH_NHAN_SU');
  }
  // Đề nghị thanh toán, biên bản nghiệm thu (KD06): Kế toán viên không duyệt thay Kế toán trưởng.
  if (item.sourceType === 'payment_request' || item.sourceType === 'acceptance') {
    return user.role === 'DEPT_HEAD' || canConfirmCash(user, tokenCanConfirmCash);
  }
  return isExecutiveUser(user) || user.role === 'DEPT_HEAD' || user.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN';
}

export const FINANCE_DUTY_OPTIONS: Array<{ value: FinanceDuty; label: string; hint: string }> = [
  {
    value: 'KE_TOAN_VIEN',
    label: 'Kế toán viên',
    hint: 'Lập phiếu thu/chi và ghi nhận tiền về ở trạng thái chờ xác nhận.'
  },
  {
    value: 'KE_TOAN_TRUONG',
    label: 'Kế toán trưởng',
    hint: 'Xác nhận tiền về ở KD08, duyệt hoặc từ chối phiếu chi.'
  }
];

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
