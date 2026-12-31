/** Nhãn phòng chỉ dùng trên màn Mua sắm và Cấp phát của phân hệ Tài sản văn phòng. Mã quyền giữ nguyên. */

export const OFFICE_ASSET_DEPT_CODE = 'PHONG_HANH_CHINH_NHAN_SU';
export const OFFICE_ASSET_DEPT_LABEL = 'Văn phòng';

const OFFICE_NAME_KEYS = new Set([
  'van phong',
  'van phong nhan su',
  'van phong - nhan su',
  'p. van phong',
  'phong van phong',
  'hanh chinh nhan su',
  'hanh chinh - nhan su',
  'phong hanh chinh nhan su',
  'phong hanh chinh - nhan su',
  'phong hanh chinh - nhan su & quan ly tai san',
  'hanh chinh - nhan su (van phong)',
  'p. hanh chinh - nhan su',
  'p. hanh chinh – nhan su',
]);

function foldDeptName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isOfficeAssetDeptName(name: string): boolean {
  return OFFICE_NAME_KEYS.has(foldDeptName(name));
}

/** Đổi tên hiển thị phòng Hành chính nhân sự / Văn phòng nhân sự thành Văn phòng. Không đổi mã phòng. */
export function officeAssetVisibleDeptName(code: string, storedName = ''): string {
  if (code === OFFICE_ASSET_DEPT_CODE) return OFFICE_ASSET_DEPT_LABEL;
  if (storedName && isOfficeAssetDeptName(storedName)) return OFFICE_ASSET_DEPT_LABEL;
  return storedName || code;
}
