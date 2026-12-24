/**
 * Cấu hình quyền phòng ban (erp_departments) còn thiếu trên dữ liệu thật so với danh mục phòng trong phần mềm.
 * Dữ liệu thật đã có thì phần mềm không tự ghi bản mặc định (chỉ emulator mới seed), nên phòng mới thêm
 * (ví dụ Trung tâm Nghiên cứu PTSP, 12/2026) phải được quản trị tạo một lần ở phân hệ 20.
 */
import type { ERPDepartmentPermission } from '../types/erp';

export function missingDeptPermissions(
  existing: ReadonlyArray<Pick<ERPDepartmentPermission, 'id' | 'deptCode'>>,
  defaults: readonly ERPDepartmentPermission[]
): ERPDepartmentPermission[] {
  // Danh sách rỗng là chưa tải xong (hoặc emulator sẽ tự seed): không nhắc.
  if (existing.length === 0) return [];
  const ids = new Set(existing.map((p) => p.id));
  const codes = new Set(existing.map((p) => p.deptCode));
  return defaults.filter((d) => !ids.has(d.id) && !codes.has(d.deptCode));
}
