/**
 * Giao việc: phần hiển thị (lọc, đếm, xếp hạn, danh sách người chọn được). Quyền dùng chung mã với máy chủ
 * (functions/src/workAssign.ts); ở đây chỉ để ẩn/hiện nút, máy chủ xét lại mọi thao tác.
 */
import type { ERPTask, ERPUserAccount } from '../types/erp';
import {
  canAssignTo,
  headOfTask,
  makeActor,
  person,
  sameEntity,
  type Actor,
} from '../../functions/src/workAssign';
import { isAssigned, isMeetingTask, type AssignedTask, type AssignSource } from './assignedTask';

export { canDelegate, canManageTask, canWorkOn, viDay, vnDay, MAX_COORDS, MAX_TARGETS, type Actor } from '../../functions/src/workAssign';
export type { AssignedTask, AssignSource } from './assignedTask';

type Rec = Record<string, unknown>;

export const SOON_DAYS = 3;
export const PRIORITY_TEXT: Record<ERPTask['priority'], string> = { HIGH: 'Cao', MEDIUM: 'Bình thường', LOW: 'Thấp' };
export const SOURCE_TEXT: Record<AssignSource, string> = {
  MEETING: 'Cuộc họp',
  DIRECTIVE: 'Kết luận, chỉ đạo của lãnh đạo',
  OTHER: 'Việc khác',
};

/** Hồ sơ cũ thiếu trạng thái được coi là đang làm việc, như rules và máy chủ. */
const working = (a: Pick<ERPUserAccount, 'status'>): boolean => (a.status || 'ACTIVE') === 'ACTIVE';

export function viewerActor(user: ERPUserAccount | null | undefined, authUid: string, nowMs = Date.now()): Actor | null {
  if (!user || !working(user) || (user.accountKind || 'STAFF') !== 'STAFF') return null;
  return makeActor(user.id, user as unknown as Rec, [authUid, user.id], user.role === 'SUPREME_ADMIN', nowMs);
}

export const mayAssign = (me: Actor | null): boolean => !!me && (me.board || me.heads.length > 0);

export type AssignQuery = Array<{ path: string[]; value: string | boolean }>;

/**
 * Các truy vấn mà rules chứng minh được. Chỉ so bằng nên không cần chỉ mục ghép.
 * Ban TGĐ: cả công ty. Người khác: việc có tên mình; trưởng phòng thêm việc của phòng mình.
 */
export function assignQueries(me: Actor, open: boolean): AssignQuery[] {
  const base: AssignQuery = [{ path: ['assigned'], value: true }, { path: ['open'], value: open }];
  if (me.board) return [base];
  const ent: AssignQuery = me.entity === 'ALL' ? [] : [{ path: ['entity'], value: me.entity }];
  return [
    ...me.ids.map((id) => [...base, ...ent, { path: ['members', id], value: true }]),
    ...me.heads.map((dept) => [...base, ...ent, { path: ['departmentCode'], value: dept }]),
  ];
}

/** '5/12/2026' hoặc '2026-12-05' -> '2026-12-05'; không đọc được thì ''. */
export function isoOf(value: string): string {
  const v = (value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}

/** Hồ sơ thiếu trường (bản ghi cũ) vẫn mở được. */
export function normalizeTask(raw: Rec & { id: string }): AssignedTask {
  const t = raw as unknown as Partial<AssignedTask> & { id: string };
  return {
    ...(t as AssignedTask),
    title: t.title || '(Chưa có tên việc)',
    content: t.content || '',
    assignee: t.assignee || 'Chưa giao',
    assigneeUid: t.assigneeUid || '',
    department: t.department || '',
    departmentCode: t.departmentCode || '',
    targetKind: t.targetKind === 'DEPT' ? 'DEPT' : 'PERSON',
    coordUids: Array.isArray(t.coordUids) ? t.coordUids : [],
    coordNames: Array.isArray(t.coordNames) ? t.coordNames : [],
    giverUid: t.giverUid || '',
    giverName: t.giverName || '',
    giverBoard: t.giverBoard === true,
    sourceKind: t.sourceKind || 'OTHER',
    sourceText: t.sourceText || '',
    dueIso: typeof t.dueIso === 'string' ? t.dueIso : isoOf(t.dueDate || ''),
    priority: t.priority && t.priority in PRIORITY_TEXT ? t.priority : 'MEDIUM',
    status: t.status || 'TODO',
    progress: typeof t.progress === 'number' ? t.progress : 0,
    entity: t.entity || 'MIG',
    createdAt: t.createdAt || '',
    updatedAt: t.updatedAt || '',
    log: Array.isArray(t.log) ? t.log : [],
  };
}

const runsMeeting = (me: Actor, t: AssignedTask): boolean => isInformal(t) && (t.meetingUids || []).some((id) => me.ids.includes(id));

/** Việc sinh từ biên bản họp trước khi có màn Giao việc: chỉ có tên người nhận, nối về tài khoản khi tên không trùng. */
export function meetingTasks(tasks: readonly ERPTask[], accounts: readonly ERPUserAccount[], me: Actor): AssignedTask[] {
  const rows: AssignedTask[] = [];
  for (const task of tasks) {
    if (!isMeetingTask(task) || isAssigned(task)) continue;
    const known = (task as Partial<AssignedTask>).assigneeUid || '';
    const hits = accounts.filter((a) => a.accountKind !== 'CUSTOMER' && working(a) && (known ? a.id === known : a.fullName === task.assignee));
    const who = hits.length === 1 ? hits[0] : null;
    const row = normalizeTask({
      ...(task as unknown as Rec),
      id: task.id,
      // Trạng thái chờ duyệt ghi từ bảng việc dự án chưa qua máy chủ: coi như đang làm.
      status: task.status === 'REVIEW' ? 'IN_PROGRESS' : task.status,
      assigneeUid: who?.id || known,
      departmentCode: who?.departmentCode || '',
      department: who?.departmentName || task.department,
      sourceKind: 'MEETING',
      sourceText: task.projectName,
      giverName: 'Biên bản họp',
      open: task.status !== 'DONE',
    });
    if (me.board || me.ids.includes(row.assigneeUid) || runsMeeting(me, row) || headOfTask(me, row as unknown as Rec)) rows.push(row);
  }
  return rows;
}

export type Scope = 'mine' | 'given' | 'dept' | 'coord' | 'all';
export const SCOPE_TEXT: Record<Scope, string> = {
  mine: 'Việc của tôi',
  given: 'Tôi đã giao',
  dept: 'Phòng tôi',
  coord: 'Tôi phối hợp',
  all: 'Toàn công ty',
};

export function inScope(me: Actor, t: AssignedTask, scope: Scope): boolean {
  switch (scope) {
    case 'mine': return me.ids.includes(t.assigneeUid);
    case 'given': return me.ids.includes(t.giverUid) || runsMeeting(me, t);
    case 'coord': return t.coordUids.some((id) => me.ids.includes(id));
    case 'dept': return headOfTask(me, t as unknown as Rec);
    default: return me.board;
  }
}

export function scopesFor(me: Actor, tasks: readonly AssignedTask[]): Scope[] {
  const has = (scope: Scope) => tasks.some((t) => inScope(me, t, scope));
  return [
    'mine',
    ...(mayAssign(me) || has('given') ? ['given' as const] : []),
    ...(me.heads.length ? ['dept' as const] : []),
    ...(has('coord') ? ['coord' as const] : []),
    ...(me.board ? ['all' as const] : []),
  ];
}

function addDay(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const plusDays = addDay;

export type DueState = 'overdue' | 'soon' | 'ok' | 'none';

/** Việc đã báo xong đang chờ xác nhận thì không tính quá hạn cho người làm. */
export function dueState(t: Pick<AssignedTask, 'dueIso' | 'status' | 'cancelledAt'>, today: string): DueState {
  if (t.status === 'DONE' || t.status === 'REVIEW' || t.cancelledAt || !t.dueIso) return 'none';
  if (t.dueIso < today) return 'overdue';
  return t.dueIso <= addDay(today, SOON_DAYS) ? 'soon' : 'ok';
}

export function daysLate(dueIso: string, today: string): number {
  return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueIso}T00:00:00Z`)) / 86400000));
}

export type StatusFilter = 'open' | 'overdue' | 'soon' | 'review' | 'closed';

export function matchesFilter(t: AssignedTask, filter: StatusFilter, today: string): boolean {
  // Việc họp trình duyệt ghi đã xong nhưng chưa ai xác nhận: nằm ở Chờ xác nhận, không nằm ở Đã xong.
  const claimed = isInformal(t) && t.status === 'DONE';
  const closed = (t.status === 'DONE' && !claimed) || !!t.cancelledAt;
  if (filter === 'closed') return closed;
  if (closed) return false;
  if (filter === 'overdue') return dueState(t, today) === 'overdue';
  if (filter === 'soon') return dueState(t, today) === 'soon';
  if (filter === 'review') return t.status === 'REVIEW' || claimed;
  return true;
}

/** Việc từ biên bản họp chưa qua máy chủ: trạng thái do trình duyệt ghi, chưa ai có quyền xác nhận. */
export function isInformal(t: Pick<AssignedTask, 'assigned'>): boolean {
  return t.assigned !== true;
}

export function statusText(t: Pick<AssignedTask, 'status' | 'cancelledAt' | 'returnReason' | 'assigned'>): string {
  if (isInformal(t)) return t.status === 'DONE' ? 'Chưa giao chính thức, có ghi đã làm xong' : 'Chưa giao chính thức';
  if (t.cancelledAt) return 'Đã hủy';
  if (t.status === 'DONE') return 'Hoàn thành';
  if (t.status === 'REVIEW') return 'Chờ xác nhận';
  if (t.returnReason) return 'Trả lại, đang làm';
  return t.status === 'IN_PROGRESS' ? 'Đang làm' : 'Chưa bắt đầu';
}

/** Việc mở: hạn gần trước, chưa có hạn để cuối. Việc đã đóng: mới nhất trước. */
export function sortTasks(rows: readonly AssignedTask[], closed: boolean): AssignedTask[] {
  return [...rows].sort((a, b) => (closed
    ? b.updatedAt.localeCompare(a.updatedAt)
    : (a.dueIso || '9999').localeCompare(b.dueIso || '9999') || b.updatedAt.localeCompare(a.updatedAt)));
}

const fold = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

export function searchTask(t: AssignedTask, q: string): boolean {
  const key = fold(q.trim());
  return !key || fold([t.title, t.assignee, t.department, t.sourceText, t.giverName, t.code].join(' ')).includes(key);
}

export interface Candidate {
  id: string;
  name: string;
  title: string;
  departmentCode: string;
  departmentName: string;
  entity: string;
  head: boolean;
  /** Các phòng người này làm trưởng phòng, gồm phòng kiêm nhiệm. */
  headDepts: string[];
}

/** Người mà `me` chọn được làm người phụ trách / phối hợp. */
export function candidates(me: Actor, accounts: readonly ERPUserAccount[], nowMs = Date.now()): Candidate[] {
  return accounts
    .filter((a) => working(a) && (a.accountKind || 'STAFF') === 'STAFF')
    .map((a) => ({ a, p: person(a.id, a as unknown as Rec) }))
    .filter(({ p }) => canAssignTo(me, p, nowMs))
    .map(({ a, p }) => ({ a, p, headDepts: makeActor(p.id, a as unknown as Rec, [], false, nowMs).heads }))
    .map(({ p, headDepts }) => ({
      id: p.id, name: p.name, title: p.title, departmentCode: p.departmentCode, departmentName: p.departmentName, entity: p.entity,
      head: headDepts.length > 0 || p.departmentCode === 'BAN_TONG_GIAM_DOC',
      headDepts,
    }))
    .sort((x, y) => x.departmentName.localeCompare(y.departmentName, 'vi') || Number(y.head) - Number(x.head) || x.name.localeCompare(y.name, 'vi'));
}

/** Cùng điều kiện với mayAdopt của máy chủ: trong quyền giao, hoặc trưởng phòng lập / chủ trì họp giao cho người dự họp cùng pháp nhân. */
function mayFormalize(actor: Actor, t: AssignedTask, who: ERPUserAccount | undefined, nowMs: number): boolean {
  if (actor.board) return true;
  if (!actor.heads.length) return false;
  const runs = (t.meetingUids || []).some((id) => actor.ids.includes(id));
  if (!t.assigneeUid) return runs;
  if (!who || !working(who)) return false;
  const p = person(who.id, who as unknown as Rec);
  return canAssignTo(actor, p, nowMs) || (runs && t.attended === true && sameEntity(actor.entity, p.entity));
}

/** Hiện nút Giao chính thức (máy chủ xét lại theo biên bản). */
export function canFormalize(me: Actor, t: AssignedTask, accounts: readonly ERPUserAccount[], nowMs = Date.now()): boolean {
  return isInformal(t) && mayFormalize(me, t, accounts.find((a) => a.id === t.assigneeUid), nowMs);
}

/** Ai bấm được Giao chính thức cho việc này, để người ghi biên bản và người nhận biết cần nhờ ai. */
export function formalizerNames(t: AssignedTask, accounts: readonly ERPUserAccount[], nowMs = Date.now()): string {
  const who = accounts.find((a) => a.id === t.assigneeUid);
  const names = accounts.filter((a) => working(a) && (a.accountKind || 'STAFF') === 'STAFF').filter((a) => {
    const actor = makeActor(a.id, a as unknown as Rec, [a.id], false, nowMs);
    return !actor.board && mayFormalize(actor, t, who, nowMs);
  }).map((a) => (a.id === t.chairUid ? `${a.fullName} (chủ trì)` : a.fullName));
  return [...names.slice(0, 4), 'Ban Tổng Giám đốc'].join(', ');
}

export function searchCandidate(c: Candidate, q: string): boolean {
  const key = fold(q.trim());
  return !key || fold(`${c.name} ${c.title} ${c.departmentName}`).includes(key);
}

export interface AssignCounts { mine: number; mineLate: number; review: number; all: number; allLate: number }

export function countTasks(me: Actor, tasks: readonly AssignedTask[], today: string): AssignCounts {
  const open = tasks.filter((t) => matchesFilter(t, 'open', today));
  const mine = open.filter((t) => inScope(me, t, 'mine') && t.status !== 'REVIEW');
  const late = (t: AssignedTask) => dueState(t, today) === 'overdue';
  return {
    mine: mine.length,
    mineLate: mine.filter(late).length,
    review: open.filter((t) => t.status === 'REVIEW' && inScope(me, t, 'given')).length,
    all: open.length,
    allLate: open.filter(late).length,
  };
}
