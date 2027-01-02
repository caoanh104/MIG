/** Kiểm tra form giao việc dự án (phân hệ 13) và cấp mã nhân sự (phân hệ 16). Hàm thuần. */
import { nextSeriesCode } from './seriesCode';
import { parseViDate } from './viDate';

/**
 * Câu báo lỗi, null nếu lưu được. Trước đây ô "Giao cho" hiện người đầu danh sách nhưng phần mềm giữ một tên gõ sẵn
 * không có thật: bấm Giao Việc mà không chọn lại thì việc ghi cho tên đó.
 */
export function projectTaskIssue(assignee: string, dueDate: string, names: readonly string[]): string | null {
  if (!assignee.trim() || !names.includes(assignee)) return 'Chọn người thực hiện trong danh sách.';
  if (!parseViDate(dueDate)) return 'Hạn hoàn thành ghi dạng ngày/tháng/năm, ví dụ 15/01/2027.';
  return null;
}

/** Mã nhân sự nối tiếp số lớn nhất của đúng pháp nhân, không đếm số hồ sơ (xóa một hồ sơ là trùng mã). */
export function nextEmployeeCode(employees: readonly { code?: string }[], entity: string): string {
  return nextSeriesCode(employees.map((item) => item.code), `${entity}-HR-`, { floor: 110 });
}
