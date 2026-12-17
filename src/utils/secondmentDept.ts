/**
 * Mã phòng nhận (nhóm quyền ERPDepartmentCode) của một mục kiêm nhiệm / điều chuyển.
 *
 * Mục mới lưu thẳng `hostDepartmentCode`. Mục cũ chỉ có `hostUnit` (chuỗi tự do) thì suy ra
 * thận trọng: trước hết khớp đúng tên đơn vị trong cơ cấu tổ chức (utils/orgStructure.ts) của
 * pháp nhân nhận, sau đó mới khớp từ khóa. Khớp ra hai phòng khác nhau hoặc không khớp: để trống.
 *
 * Chỉ dùng cho danh sách hiển thị / chọn người. Không dùng để kiểm quyền.
 */
import type { ERPDepartmentCode } from '../types/erp';
import { orgUnitsFor } from './orgStructure';

export const DEPARTMENT_CODES: readonly ERPDepartmentCode[] = [
  'BAN_TONG_GIAM_DOC',
  'PHONG_KINH_DOANH',
  'KHOI_RD_CONG_NGHE',
  'PHONG_TAI_CHINH_KE_TOAN',
  'KHOI_SAN_XUAT_MES',
  'PHONG_MUA_HANG_KHO',
  'PHONG_QA_QC',
  'PHONG_HANH_CHINH_NHAN_SU',
  'PHONG_CSKH_BAO_HANH'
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
  PHONG_CSKH_BAO_HANH: 'Bảo hành & CSKH'
};

export function isDepartmentCode(v: unknown): v is ERPDepartmentCode {
  return typeof v === 'string' && (DEPARTMENT_CODES as readonly string[]).includes(v);
}

/** Bỏ dấu tiếng Việt, chữ thường, ký tự khác chữ/số thành dấu cách. */
export function foldVi(s: string | undefined): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Tên đơn vị để so: bỏ tiền tố "P."/"Phòng", bỏ đuôi tên pháp nhân. */
function canonicalUnit(s: string | undefined): string {
  return foldVi(s).replace(/^(p|phong)\s+/, '').replace(/\s+(mig|mvn|msg)$/, '').trim();
}

/** Thứ tự ưu tiên: nhóm từ khóa cụ thể trước, chung chung sau. */
const KEYWORD_PHASES: ReadonlyArray<ReadonlyArray<[ERPDepartmentCode, readonly string[]]>> = [
  [
    ['PHONG_QA_QC', ['kiem tra chat luong', 'chat luong', 'qa qc', 'qa', 'qc']],
    // MVN "P. KH-SX-KD" dùng nhóm quyền Kinh doanh theo utils/orgStructure.ts.
    ['PHONG_KINH_DOANH', ['kh sx kd']],
    ['PHONG_CSKH_BAO_HANH', ['cskh', 'cham soc khach hang', 'bao hanh']]
  ],
  [
    ['BAN_TONG_GIAM_DOC', ['ban tong giam doc', 'ban giam doc', 'tong giam doc', 'ban tgd', 'bgd', 'btgd']],
    ['PHONG_KINH_DOANH', ['kinh doanh', 'chi nhanh 1', 'chi nhanh so 1']],
    ['PHONG_MUA_HANG_KHO', ['mua hang', 'kho']],
    ['KHOI_SAN_XUAT_MES', ['quan ly san xuat', 'san xuat', 'qlsx', 'mes']],
    ['PHONG_TAI_CHINH_KE_TOAN', ['tai chinh', 'ke toan']],
    ['KHOI_RD_CONG_NGHE', ['ban cong nghe', 'cong nghe', 'r d', 'nghien cuu phat trien', 'ky thuat']],
    ['PHONG_HANH_CHINH_NHAN_SU', ['hanh chinh', 'nhan su', 'van phong', 'hcns']]
  ]
];

function hasPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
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
  const byName = new Set<ERPDepartmentCode | null>();
  for (const u of orgUnitsFor(hostEntity)) {
    const names = [u.name, ...(u.aliases || [])].map(canonicalUnit);
    if (names.includes(unit)) byName.add(u.permissionDept);
  }
  if (byName.size === 1) {
    const only = [...byName][0];
    return only || '';
  }
  if (byName.size > 1) return '';

  // 2. Từ khóa. Trong cùng một nhóm mà ra hai phòng khác nhau thì không đoán.
  for (const phase of KEYWORD_PHASES) {
    const hits = new Set<ERPDepartmentCode>();
    for (const [code, phrases] of phase) {
      if (phrases.some((p) => hasPhrase(unit, p))) hits.add(code);
    }
    if (hits.size === 1) return [...hits][0];
    if (hits.size > 1) return '';
  }
  return '';
}

/**
 * Mã phòng nhận dùng cho danh sách: mục có `hostDepartmentCode` hợp lệ thì dùng;
 * `''` là người nhập đã chọn "không thuộc phòng nào"; thiếu trường thì suy từ `hostUnit`.
 */
export function effectiveHostDepartmentCode(s: {
  hostDepartmentCode?: ERPDepartmentCode | '';
  hostUnit: string;
  hostEntity: string;
}): ERPDepartmentCode | '' {
  if (s.hostDepartmentCode === '') return '';
  if (isDepartmentCode(s.hostDepartmentCode)) return s.hostDepartmentCode;
  return inferHostDepartmentCode(s.hostUnit, s.hostEntity);
}
