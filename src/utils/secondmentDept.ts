/**
 * Mã phòng nhận (nhóm quyền ERPDepartmentCode) của một mục kiêm nhiệm / điều chuyển.
 *
 * Mục mới lưu thẳng `hostDepartmentCodes` (một mục có thể tính vào nhiều phòng, tối đa 4) kèm
 * `hostDepartmentCode` = phòng đầu tiên cho bản giao diện cũ. Mục cũ chỉ có `hostUnit` (chuỗi tự do) thì suy ra
 * thận trọng: trước hết khớp đúng tên đơn vị trong cơ cấu tổ chức (utils/orgStructure.ts) của
 * pháp nhân nhận, sau đó mới khớp từ khóa. Khớp ra hai phòng khác nhau hoặc không khớp: để trống.
 *
 * Chỉ dùng cho danh sách hiển thị / chọn người. Không dùng để kiểm quyền.
 */
import type { ERPDepartmentCode } from '../types/erp';
import { findOrgUnitById, orgUnitsFor } from './orgStructure';
// Bảng từ khóa và đơn vị gộp dùng chung với máy chủ (nhóm chat phòng ban), để hai nơi suy giống nhau.
import {
  canonicalUnit,
  foldVi,
  keywordDeptCode,
  MAX_HOST_DEPARTMENTS,
  multiDeptCodesOf
} from '../../functions/src/secondmentRooms';

export { foldVi, MAX_HOST_DEPARTMENTS };

export const DEPARTMENT_CODES: readonly ERPDepartmentCode[] = [
  'BAN_TONG_GIAM_DOC',
  'PHONG_KINH_DOANH',
  'KHOI_RD_CONG_NGHE',
  'PHONG_TAI_CHINH_KE_TOAN',
  'KHOI_SAN_XUAT_MES',
  'PHONG_MUA_HANG_KHO',
  'PHONG_QA_QC',
  'PHONG_HANH_CHINH_NHAN_SU',
  'PHONG_CSKH_BAO_HANH',
  'TT_NC_PTSP'
];

export const DEPARTMENT_LABELS: Record<ERPDepartmentCode, string> = {
  BAN_TONG_GIAM_DOC: 'Ban Tổng Giám đốc / Ban Giám đốc',
  PHONG_KINH_DOANH: 'Kinh doanh',
  KHOI_RD_CONG_NGHE: 'Công nghệ – R&D – Kỹ thuật',
  PHONG_TAI_CHINH_KE_TOAN: 'Tài chính – Kế toán',
  KHOI_SAN_XUAT_MES: 'Sản xuất (Quản lý sản xuất)',
  PHONG_MUA_HANG_KHO: 'Mua hàng – Kho',
  PHONG_QA_QC: 'Chất lượng (QA/QC)',
  PHONG_HANH_CHINH_NHAN_SU: 'Hành chính – Nhân sự (Văn phòng)',
  PHONG_CSKH_BAO_HANH: 'Bảo hành & CSKH',
  TT_NC_PTSP: 'Trung tâm Nghiên cứu PTSP'
};

export function isDepartmentCode(v: unknown): v is ERPDepartmentCode {
  return typeof v === 'string' && (DEPARTMENT_CODES as readonly string[]).includes(v);
}

/**
 * Suy mã phòng từ tên phòng ban tại đơn vị nhận. Trả '' khi không chắc chắn.
 * Ví dụ: "Kinh doanh" → PHONG_KINH_DOANH; "Quản lý sản xuất" → KHOI_SAN_XUAT_MES;
 * "Ban Giám đốc" → BAN_TONG_GIAM_DOC; "Đầu tư" → '' (chưa có nhóm quyền).
 */
export function inferHostDepartmentCode(hostUnit: string | undefined, hostEntity?: string): ERPDepartmentCode | '' {
  const unit = canonicalUnit(hostUnit);
  if (!unit) return '';

  // 1. Đúng tên đơn vị trong cơ cấu của pháp nhân nhận.
  // Đơn vị cũ đã có đơn vị thay thế thì tính theo đơn vị mới; đơn vị hiện hành trước, đơn vị cũ chỉ dùng khi
  // không khớp đơn vị hiện hành nào.
  const matched = orgUnitsFor(hostEntity)
    .filter((u) => [u.name, ...(u.aliases || [])].map(canonicalUnit).includes(unit))
    .map((u) => (u.replacedBy ? findOrgUnitById(u.replacedBy) || u : u));
  const current = matched.filter((u) => !u.legacy);
  const byName = new Set<ERPDepartmentCode | null>((current.length > 0 ? current : matched).map((u) => u.permissionDept));
  if (byName.size === 1) {
    const only = [...byName][0];
    return only || '';
  }
  if (byName.size > 1) return '';

  // 2. Từ khóa (bảng chung với máy chủ).
  return keywordDeptCode(hostUnit);
}

/**
 * Suy CÁC phòng nhận từ tên đơn vị. Đơn vị gộp như MVN "KH-SX-KD" (kế hoạch – sản xuất – kinh doanh)
 * tính vào cả Kinh doanh và Sản xuất; còn lại như inferHostDepartmentCode (một phòng hoặc không).
 */
export function inferHostDepartmentCodes(hostUnit: string | undefined, hostEntity?: string): ERPDepartmentCode[] {
  const multi = multiDeptCodesOf(hostUnit);
  if (multi.length) return multi;
  const one = inferHostDepartmentCode(hostUnit, hostEntity);
  return one ? [one] : [];
}

/** Lọc mã hợp lệ, bỏ trùng, giữ thứ tự, tối đa MAX_HOST_DEPARTMENTS. */
export function cleanDepartmentCodes(raw: unknown): ERPDepartmentCode[] {
  if (!Array.isArray(raw)) return [];
  const out: ERPDepartmentCode[] = [];
  for (const v of raw) {
    if (isDepartmentCode(v) && !out.includes(v)) out.push(v);
    if (out.length >= MAX_HOST_DEPARTMENTS) break;
  }
  return out;
}

type HostDeptFields = {
  hostDepartmentCode?: ERPDepartmentCode | '';
  hostDepartmentCodes?: ERPDepartmentCode[];
  hostUnit: string;
  hostEntity: string;
};

/**
 * Các phòng nhận dùng cho danh sách:
 * - có mảng `hostDepartmentCodes` (kể cả rỗng) thì dùng mảng;
 * - không có mảng: `hostDepartmentCode` hợp lệ thì dùng; `''` là "không thuộc phòng nào";
 * - thiếu cả hai (mục cũ) thì suy từ `hostUnit`.
 */
export function effectiveHostDepartmentCodes(s: HostDeptFields): ERPDepartmentCode[] {
  if (Array.isArray(s.hostDepartmentCodes)) return cleanDepartmentCodes(s.hostDepartmentCodes);
  if (s.hostDepartmentCode === '') return [];
  if (isDepartmentCode(s.hostDepartmentCode)) return [s.hostDepartmentCode];
  return inferHostDepartmentCodes(s.hostUnit, s.hostEntity);
}

/** Phòng nhận đầu tiên (tương thích chỗ cũ chỉ cần một phòng). '' nếu không có. */
export function effectiveHostDepartmentCode(s: HostDeptFields): ERPDepartmentCode | '' {
  return effectiveHostDepartmentCodes(s)[0] || '';
}
