/**
 * Chia danh sách giao việc theo phòng ban hoặc theo dự án (phiếu GY-0024). Chỉ hiển thị.
 */
import type { ERPDepartmentCode } from '../types/erp';
import { orgUnitLabel } from './orgStructure';
import { dueState, matchesFilter, type AssignedTask } from './workAssign';

export type GroupBy = '' | 'dept' | 'project';
export const GROUP_TEXT: Record<GroupBy, string> = { '': 'Không chia', dept: 'Phòng ban', project: 'Dự án' };
export const NO_PROJECT = 'Chưa ghi dự án';
export const NO_DEPT = 'Chưa rõ phòng ban';
const BOARD = 'BAN_TONG_GIAM_DOC';

const fold = (v: string) => v.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/** Tên phòng của việc theo cơ cấu hiện hành; phòng của MVN, MSG ghi thêm tên công ty. */
export function taskDept(t: Pick<AssignedTask, 'department' | 'departmentCode' | 'entity'>): string {
  // Tên chức danh trong Ban Tổng Giám đốc (Phó TGĐ 1, 2, 3) gom về một nhóm.
  const name = t.departmentCode === BOARD
    ? (t.entity === 'MVN' || t.entity === 'MSG' ? 'Ban Giám đốc' : 'Ban Tổng Giám đốc')
    : t.departmentCode
      ? orgUnitLabel({ entity: t.entity, departmentCode: t.departmentCode as ERPDepartmentCode, departmentName: t.department })
      : t.department;
  if (!name) return NO_DEPT;
  return (t.entity === 'MVN' || t.entity === 'MSG') && !name.includes(t.entity) ? `${name} (${t.entity})` : name;
}

export function taskProject(t: Pick<AssignedTask, 'workProject'>): string {
  return (t.workProject || '').trim().replace(/\s+/g, ' ') || NO_PROJECT;
}

export interface TaskGroup {
  key: string;
  name: string;
  tasks: AssignedTask[];
  overdue: number;
}

const nameOf = (t: AssignedTask, by: Exclude<GroupBy, ''>) => (by === 'dept' ? taskDept(t) : taskProject(t));

/** Giữ nguyên thứ tự việc trong nhóm. Ban Tổng Giám đốc đứng đầu, nhóm chưa ghi đứng cuối. */
export function groupTasks(tasks: readonly AssignedTask[], by: Exclude<GroupBy, ''>, today: string): TaskGroup[] {
  // Cùng một dự án mà gõ hoa thường khác nhau: lấy cách viết của việc giao sớm nhất.
  const map = new Map<string, TaskGroup & { rank: number; first: string }>();
  for (const t of tasks) {
    const name = nameOf(t, by);
    const key = fold(name);
    const rank = name === NO_DEPT || name === NO_PROJECT ? 2 : by === 'dept' && t.departmentCode === BOARD ? 0 : 1;
    const g = map.get(key) || { key, name, tasks: [], overdue: 0, rank, first: t.createdAt };
    if (t.createdAt < g.first) { g.first = t.createdAt; g.name = name; }
    g.tasks.push(t);
    if (dueState(t, today) === 'overdue') g.overdue += 1;
    map.set(key, g);
  }
  return [...map.values()]
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'vi'))
    .map(({ rank: _rank, first: _first, ...g }) => g);
}

/** Lựa chọn lọc: tên và số việc đang mở. */
export function groupOptions(tasks: readonly AssignedTask[], by: Exclude<GroupBy, ''>, today: string): Array<{ key: string; name: string; open: number }> {
  return groupTasks(tasks, by, today).map((g) => ({ key: g.key, name: g.name, open: g.tasks.filter((t) => matchesFilter(t, 'open', today)).length }));
}

export function inGroup(t: AssignedTask, by: Exclude<GroupBy, ''>, key: string): boolean {
  return !key || fold(nameOf(t, by)) === key;
}

/** Gợi ý tên dự án khi giao việc: tên đã dùng trước, rồi tới hợp đồng. */
export function projectSuggestions(tasks: readonly AssignedTask[], contracts: ReadonlyArray<{ code?: string; partnerName?: string }>): string[] {
  const out = new Map<string, string>();
  const add = (v: string) => { const name = v.trim().replace(/\s+/g, ' ').slice(0, 200); if (name && !out.has(fold(name))) out.set(fold(name), name); };
  tasks.forEach((t) => add(t.workProject || ''));
  contracts.forEach((c) => add([c.code, c.partnerName].filter(Boolean).join(' – ')));
  return [...out.values()].slice(0, 200);
}
