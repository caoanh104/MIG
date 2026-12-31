/**
 * Việc được giao (phân hệ 23, thẻ Giao việc) nằm chung kho erp_projects với việc dự án, có dấu assigned = true.
 * File nhỏ, không phụ thuộc gì, để ERPContext và phân hệ 13 dùng được.
 */
import type { ERPTask } from '../types/erp';
import type { AssignFile } from '../../functions/src/workAssignFiles';

export type AssignSource = 'MEETING' | 'DIRECTIVE' | 'OTHER';

export interface AssignLog {
  at: string;
  by: string;
  byUid: string;
  act: string;
  text: string;
}

export interface AssignedTask extends ERPTask {
  assigned?: boolean;
  open?: boolean;
  entity: string;
  content: string;
  assigneeUid: string;
  departmentCode: string;
  targetKind: 'PERSON' | 'DEPT';
  coordUids: string[];
  coordNames: string[];
  giverUid: string;
  giverName: string;
  giverBoard: boolean;
  viaUid?: string;
  viaName?: string;
  sourceKind: AssignSource;
  sourceText: string;
  /** Dự án, hợp đồng của việc do người giao ghi; '' = chưa ghi. */
  workProject: string;
  /** Tệp kết quả, tệp trao đổi. */
  files: AssignFile[];
  /** YYYY-MM-DD; '' = chưa đặt hạn (kết luận họp cũ). */
  dueIso: string;
  createdAt: string;
  lateReason?: string;
  /** Hạn mà lý do chậm đã ghi cho. */
  lateFor?: string;
  returnReason?: string;
  doneNote?: string;
  reportedAt?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  cancelledAt?: string;
  cancelReason?: string;
  log: AssignLog[];
}

/** Bản ghi do hàm máy chủ quản lý: trình duyệt không ghi trực tiếp được. */
export function isAssigned(task: { id: string }): boolean {
  return (task as { assigned?: unknown }).assigned === true;
}

export function isMeetingTask(task: { id: string }): boolean {
  return task.id.startsWith('tsk-oa-');
}

/** Danh sách việc dự án: bỏ việc giao trực tiếp (xem ở phân hệ 23), giữ việc từ biên bản họp như trước. */
export function projectTasks<T extends { id: string }>(items: T[]): T[] {
  return items.filter((item) => !isAssigned(item) || isMeetingTask(item));
}
