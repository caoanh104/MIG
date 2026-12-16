/**
 * Chấm công, nghỉ phép, làm thêm giờ.
 * Bảng lương sau này đọc `PayrollMonthRow` (không tính lương ở đây).
 * Ngày công = công + nửa ngày × 0,5 + công tác. Phép và OT lấy từ đơn đã duyệt, không cộng vào ngày công.
 */
import type { ERPApprovalRequest } from '../types/erp';
import { asciiLettersAndDigits } from './vietnamese';
import { approvalEntity, buildApprovalRequest } from './approvals';
import { buildPersonKeyResolver, type PersonIdentityDoc } from './attendancePerson';

export const ATTENDANCE_COLLECTION = 'erp_attendance';
export const ATTENDANCE_MODULE = '24_CHAM_CONG';

export type EntityCode = 'MIG' | 'MVN' | 'MSG';
export type AttendanceKind = 'SHEET' | 'LEAVE' | 'QUOTA' | 'OT' | 'LOCK' | 'CAL';
export type DayCode = 'C' | 'N' | 'P' | 'K' | 'L' | 'T' | '.';
export type LeaveType =
  | 'PHEP_NAM'
  | 'OM'
  | 'VIEC_RIENG_LUONG'
  | 'VIEC_RIENG_KHONG_LUONG'
  | 'THAI_SAN'
  | 'KHAC';
export type Half = 'FULL' | 'AM' | 'PM';
export type RequestStatus = 'CHO_QUAN_LY' | 'CHO_HCNS' | 'DUYET' | 'TU_CHOI' | 'HUY';
export type OtDayKind = 'THUONG' | 'NGHI' | 'LE';
export type ApprovalStep = 'QUAN_LY' | 'HCNS';

export const DAY_LABEL: Record<DayCode, string> = {
  C: 'Công',
  N: 'Nửa ngày',
  P: 'Nghỉ phép',
  K: 'Không phép',
  L: 'Lễ',
  T: 'Công tác',
  '.': 'Trống'
};

export const LEAVE_LABEL: Record<LeaveType, string> = {
  PHEP_NAM: 'Phép năm',
  OM: 'Ốm',
  VIEC_RIENG_LUONG: 'Việc riêng có lương',
  VIEC_RIENG_KHONG_LUONG: 'Việc riêng không lương',
  THAI_SAN: 'Thai sản',
  KHAC: 'Khác'
};

export const OT_LABEL: Record<OtDayKind, string> = {
  THUONG: 'Ngày thường',
  NGHI: 'Ngày nghỉ',
  LE: 'Ngày lễ'
};

export const STATUS_LABEL: Record<RequestStatus, string> = {
  CHO_QUAN_LY: 'Chờ quản lý',
  CHO_HCNS: 'Chờ Hành chính – Nhân sự',
  DUYET: 'Đã duyệt',
  TU_CHOI: 'Từ chối',
  HUY: 'Đã hủy'
};

export function requestStatusLabel(item: { status: RequestStatus; managerUid?: string; hrUid?: string }): string {
  if (item.status === 'TU_CHOI' && !item.managerUid && !item.hrUid) return 'Đã rút';
  return STATUS_LABEL[item.status];
}

const DAY_ALIAS: Record<string, DayCode> = {
  '': '.',
  '.': '.',
  '-': '.',
  X: 'C',
  C: 'C',
  CONG: 'C',
  CONGNGAY: 'C',
  '1': 'C',
  N: 'N',
  NUA: 'N',
  NUANGAY: 'N',
  '05': 'N',
  '0.5': 'N',
  P: 'P',
  PHEP: 'P',
  NGHI: 'P',
  NGHIPHEP: 'P',
  NGHICOPHEP: 'P',
  K: 'K',
  KP: 'K',
  KHONGPHEP: 'K',
  NGHIKHONGPHEP: 'K',
  L: 'L',
  LE: 'L',
  NGHILE: 'L',
  T: 'T',
  CT: 'T',
  CONGTAC: 'T'
};

export interface AttActor {
  uid: string;
  profileId: string;
  name: string;
  role: string;
  departmentCode: string;
  departmentName: string;
  entity: string;
  status?: string;
}

export interface PersonLink {
  personKey: string;
  ownerUid: string;
  profileId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentCode: string;
  departmentName: string;
  entity: EntityCode;
}

export interface TimesheetDoc {
  id: string;
  kind: 'SHEET';
  entity: EntityCode;
  personKey: string;
  ownerUid: string;
  profileId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentCode: string;
  departmentName: string;
  yearMonth: string;
  days: string;
  note: string;
  updatedBy: string;
  updatedAt: string;
}

export interface LeaveDoc {
  id: string;
  kind: 'LEAVE';
  entity: EntityCode;
  personKey: string;
  ownerUid: string;
  profileId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentCode: string;
  departmentName: string;
  leaveType: LeaveType;
  from: string;
  to: string;
  startHalf: Half;
  endHalf: Half;
  days: number;
  year: number;
  reason: string;
  status: RequestStatus;
  approvalId: string;
  createdByUid: string;
  managerUid: string;
  managerName: string;
  managerAt: string;
  managerNote: string;
  hrUid: string;
  hrName: string;
  hrAt: string;
  hrNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface OtDoc {
  id: string;
  kind: 'OT';
  entity: EntityCode;
  personKey: string;
  ownerUid: string;
  profileId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentCode: string;
  departmentName: string;
  date: string;
  yearMonth: string;
  hours: number;
  dayKind: OtDayKind;
  reason: string;
  status: RequestStatus;
  approvalId: string;
  createdByUid: string;
  managerUid: string;
  managerName: string;
  managerAt: string;
  managerNote: string;
  hrUid: string;
  hrName: string;
  hrAt: string;
  hrNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuotaDoc {
  id: string;
  kind: 'QUOTA';
  entity: EntityCode;
  personKey: string;
  ownerUid: string;
  profileId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentCode: string;
  departmentName: string;
  year: number;
  quota: number;
  carryOver: number;
  used: number;
  adjustNote?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface LockDoc {
  id: string;
  kind: 'LOCK';
  entity: EntityCode;
  yearMonth: string;
  locked: boolean;
  lockedBy: string;
  lockedAt: string;
  unlockedBy: string;
  unlockedAt: string;
  updatedAt: string;
}

export interface CalendarDoc {
  id: string;
  kind: 'CAL';
  entity: EntityCode;
  saturday: 'OFF' | 'HALF' | 'WORK';
  holidays: string[];
  updatedBy: string;
  updatedAt: string;
}

export type AttendanceDoc = TimesheetDoc | LeaveDoc | OtDoc | QuotaDoc | LockDoc | CalendarDoc;
export type RequestDoc = LeaveDoc | OtDoc;

export interface PayrollMonthRow {
  entity: EntityCode;
  yearMonth: string;
  departmentCode: string;
  departmentName: string;
  personKey: string;
  employeeCode: string;
  employeeName: string;
  ownerUid: string;
  cong: number;
  nuaNgay: number;
  nghiPhep: number;
  khongPhep: number;
  le: number;
  congTac: number;
  ngayCong: number;
  phepNamDuyet: number;
  phepKhacDuyet: number;
  otThuong: number;
  otNghi: number;
  otLe: number;
  otTong: number;
  timesheetLocked: boolean;
}

export interface EmployeeMatch {
  id: string;
  code: string;
  fullName: string;
  email: string;
  entity: string;
  department: string;
}

export interface AccountMatch {
  id: string;
  email: string;
  fullName: string;
  departmentCode: string;
  departmentName: string;
  entity: string;
  status?: string;
}

export function isActiveActor(actor: AttActor | null | undefined): actor is AttActor {
  return !!actor && !!actor.uid && actor.status !== 'LOCKED' && actor.status !== 'DELETED';
}

export function isBoardActor(actor: AttActor): boolean {
  return actor.role === 'SUPREME_ADMIN' || actor.departmentCode === 'BAN_TONG_GIAM_DOC';
}

export function isHrActor(actor: AttActor): boolean {
  return isBoardActor(actor) || actor.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU';
}

export function sameEntity(actor: AttActor, entity: string): boolean {
  return isBoardActor(actor) || actor.entity === 'ALL' || actor.entity === entity;
}

export function canLockMonth(actor: AttActor | null | undefined): boolean {
  return isActiveActor(actor) && isHrActor(actor);
}

export function canUnlockMonth(actor: AttActor | null | undefined): boolean {
  return isActiveActor(actor) && isBoardActor(actor);
}

export function canEditTimesheet(actor: AttActor | null | undefined, locked: boolean): boolean {
  return canLockMonth(actor) && !locked;
}

export function entityCode(value: string | undefined | null): EntityCode {
  return value === 'MVN' || value === 'MSG' ? value : 'MIG';
}

export function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

export function daysInMonth(yearMonth: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return 0;
  return new Date(year, month, 0).getDate();
}

export function emptyDays(): string {
  return '.'.repeat(31);
}

export function parseDayCode(raw: string): DayCode | null {
  const text = raw.trim();
  if (text === '0,5' || text === '0.5') return 'N';
  const key = asciiLettersAndDigits(text);
  if (key in DAY_ALIAS) return DAY_ALIAS[key];
  return null;
}

export function normalizeDays(raw: string, yearMonth: string): string {
  const limit = daysInMonth(yearMonth);
  const chars = raw.padEnd(31, '.').slice(0, 31).split('');
  return chars
    .map((char, index) => {
      if (limit && index >= limit) return '.';
      return parseDayCode(char) || '.';
    })
    .join('');
}

export function countMarks(days: string, yearMonth: string): Record<DayCode, number> {
  const limit = daysInMonth(yearMonth);
  const counts: Record<DayCode, number> = { C: 0, N: 0, P: 0, K: 0, L: 0, T: 0, '.': 0 };
  for (let i = 0; i < limit; i += 1) {
    const code = parseDayCode(days[i] || '.') || '.';
    counts[code] += 1;
  }
  return counts;
}

export function workDayEquivalent(counts: Record<DayCode, number>): number {
  return roundHalf(counts.C + counts.N * 0.5 + counts.T);
}

export function docIdSafe(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

export function sheetDocId(entity: EntityCode, personKey: string, yearMonth: string): string {
  return `sh-${entity}-${docIdSafe(personKey)}-${yearMonth}`.slice(0, 120);
}

export function quotaDocId(entity: EntityCode, personKey: string, year: number): string {
  return `qt-${entity}-${docIdSafe(personKey)}-${year}`.slice(0, 120);
}

export function lockDocId(entity: EntityCode, yearMonth: string): string {
  return `lk-${entity}-${yearMonth}`;
}

export function otDocId(entity: EntityCode, personKey: string, date: string): string {
  return `ot-${entity}-${personKey}-${date}`;
}

export function calendarDocId(entity: EntityCode): string {
  return `cal-${entity}`;
}

export function newRequestId(prefix: 'lv' | 'ot', uid: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${docIdSafe(uid).slice(0, 24)}-${Date.now().toString(36)}-${rand}`.slice(0, 100);
}

function parseIso(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export type SaturdayMode = 'OFF' | 'HALF' | 'WORK';

export interface WorkCalendar {
  saturday: SaturdayMode;
  holidays: readonly string[];
}

export const DEFAULT_CALENDAR: WorkCalendar = { saturday: 'OFF', holidays: [] };

export function isWeekend(iso: string): boolean {
  const date = parseIso(iso);
  if (!date) return false;
  const day = date.getDay();
  return day === 0 || day === 6;
}

function isoOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dayWeight(date: Date, calendar: WorkCalendar): number {
  if (calendar.holidays.includes(isoOf(date))) return 0;
  const weekday = date.getDay();
  if (weekday === 0) return 0;
  if (weekday === 6) return calendar.saturday === 'WORK' ? 1 : calendar.saturday === 'HALF' ? 0.5 : 0;
  return 1;
}

export function countLeaveDays(
  from: string,
  to: string,
  startHalf: Half,
  endHalf: Half,
  calendar: WorkCalendar = DEFAULT_CALENDAR
): { days: number; error?: string } {
  const start = parseIso(from);
  const end = parseIso(to);
  if (!start || !end) return { days: 0, error: 'Ngày không hợp lệ.' };
  if (end < start) return { days: 0, error: 'Ngày kết thúc phải sau ngày bắt đầu.' };
  const span = Math.round((end.getTime() - start.getTime()) / 86400000);
  if (span > 366) return { days: 0, error: 'Khoảng nghỉ quá 366 ngày.' };
  const weights: number[] = [];
  for (let i = 0; i <= span; i += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    weights.push(dayWeight(date, calendar));
  }
  if (!weights.some((weight) => weight > 0)) {
    return { days: 0, error: 'Khoảng chọn không có ngày làm việc (đã trừ ngày nghỉ và ngày lễ).' };
  }
  if (from === to) {
    const weight = weights[0];
    if (startHalf !== 'FULL' && endHalf !== 'FULL' && startHalf !== endHalf) return { days: weight >= 1 ? 1 : weight };
    if (startHalf === 'FULL' && endHalf === 'FULL') return { days: weight };
    return { days: weight >= 1 ? 0.5 : weight };
  }
  if (startHalf !== 'FULL' && weights[0] >= 1) weights[0] = 0.5;
  if (endHalf !== 'FULL' && weights[weights.length - 1] >= 1) weights[weights.length - 1] = 0.5;
  const days = roundHalf(weights.reduce((sum, weight) => sum + weight, 0));
  if (days <= 0) return { days: 0, error: 'Số ngày nghỉ không hợp lệ.' };
  return { days };
}

export function annualLeaveCharges(doc: Pick<LeaveDoc, 'from' | 'to' | 'startHalf' | 'endHalf' | 'days' | 'leaveType'>, calendar: WorkCalendar = DEFAULT_CALENDAR): Array<{ year: number; days: number }> {
  if (doc.leaveType !== 'PHEP_NAM' || !(doc.days > 0)) return [];
  const start = Number(doc.from.slice(0, 4));
  const end = Number(doc.to.slice(0, 4));
  if (!start || !end || end < start || end - start > 2) return [];
  if (start === end) return [{ year: start, days: doc.days }];
  const charges: Array<{ year: number; days: number }> = [];
  for (let year = start; year <= end; year += 1) {
    let days = 0;
    for (let month = 1; month <= 12; month += 1) {
      days += leaveDaysInMonth(
        { ...doc, status: 'DUYET' },
        `${year}-${String(month).padStart(2, '0')}`,
        calendar
      );
    }
    const rounded = roundHalf(days);
    if (rounded > 0) charges.push({ year, days: rounded });
  }
  return charges;
}

export function leaveDaysInMonth(doc: Pick<LeaveDoc, 'from' | 'to' | 'startHalf' | 'endHalf' | 'status'>, yearMonth: string, calendar: WorkCalendar = DEFAULT_CALENDAR): number {
  if (doc.status !== 'DUYET') return 0;
  const limit = daysInMonth(yearMonth);
  if (!limit) return 0;
  const [year, month] = yearMonth.split('-').map(Number);
  const monthStart = `${yearMonth}-01`;
  const monthEnd = `${yearMonth}-${String(limit).padStart(2, '0')}`;
  const from = doc.from > monthStart ? doc.from : monthStart;
  const to = doc.to < monthEnd ? doc.to : monthEnd;
  if (from > to) return 0;
  const startHalf: Half = from === doc.from ? doc.startHalf : 'FULL';
  const endHalf: Half = to === doc.to ? doc.endHalf : 'FULL';
  return countLeaveDays(from, to, startHalf, endHalf, calendar).days;
}

export function leaveOverlaps(candidate: Pick<LeaveDoc, 'from' | 'to' | 'status'>, existing: Pick<LeaveDoc, 'from' | 'to' | 'status' | 'id'>): boolean {
  if (candidate.status === 'TU_CHOI' || candidate.status === 'HUY' || existing.status === 'TU_CHOI' || existing.status === 'HUY') return false;
  return candidate.from <= existing.to && existing.from <= candidate.to;
}

export function otLimitWarning(monthHours: number, yearHours: number): string | null {
  const notes: string[] = [];
  if (monthHours > 40) notes.push(`Tháng này ${monthHours} giờ, vượt 40 giờ.`);
  if (yearHours > 300) notes.push(`Năm nay ${yearHours} giờ, vượt 300 giờ.`);
  return notes.length ? notes.join(' ') : null;
}

export function dayKindIssue(date: string, dayKind: OtDayKind, calendar: WorkCalendar = DEFAULT_CALENDAR): string | null {
  const parsed = parseIso(date);
  if (!parsed) return 'Ngày không hợp lệ.';
  const weight = dayWeight(parsed, calendar);
  const off = weight === 0;
  const half = weight === 0.5;
  if (dayKind === 'THUONG' && off) return 'Ngày này là ngày nghỉ hoặc lễ, không phải ngày thường.';
  if (dayKind === 'LE' && !calendar.holidays.includes(date)) return 'Ngày này chưa có trong danh sách ngày lễ.';
  if (dayKind === 'NGHI' && !off && !half) return 'Ngày này là ngày làm việc, không phải ngày nghỉ.';
  return null;
}

export function validOtHours(hours: number): boolean {
  if (!Number.isFinite(hours) || hours <= 0 || hours > 12) return false;
  return Math.abs(hours * 2 - Math.round(hours * 2)) < 1e-6;
}

export interface QuotaBalance {
  quota: number;
  carryOver: number;
  used: number;
}

export function availableDays(balance: QuotaBalance): number {
  return roundHalf(balance.quota + balance.carryOver - balance.used);
}

export function applyDeduction(
  balance: QuotaBalance,
  days: number
): { ok: true; next: QuotaBalance } | { ok: false; error: string } {
  if (!(days > 0)) return { ok: false, error: 'Số ngày phép không hợp lệ.' };
  const nextUsed = roundHalf(balance.used + days);
  if (nextUsed > roundHalf(balance.quota + balance.carryOver) + 1e-9) {
    return { ok: false, error: 'Không đủ quỹ phép năm (gồm phép tồn).' };
  }
  return { ok: true, next: { ...balance, used: nextUsed } };
}

export function canDecideAttendanceApproval(
  user: { id?: string; uid?: string; role?: string; departmentCode?: string; entity?: string; status?: string } | null | undefined,
  item: {
    sourceType?: string;
    moduleCode?: string;
    requesterUid?: string;
    createdByUid?: string;
    attStep?: string;
    deptCode?: string;
    entity?: string;
    managerUid?: string;
  }
): boolean {
  if (!user || user.status === 'LOCKED' || user.status === 'DELETED') return false;
  if (item.sourceType !== 'erp_attendance' && item.moduleCode !== ATTENDANCE_MODULE) return false;
  const selfIds = [user.id, user.uid].filter((id): id is string => !!id);
  if (selfIds.some((id) => id === item.requesterUid || id === item.createdByUid)) return false;
  const board = user.role === 'SUPREME_ADMIN' || user.departmentCode === 'BAN_TONG_GIAM_DOC';
  const entOk = board || user.entity === 'ALL' || !item.entity || user.entity === item.entity;
  if (!entOk) return false;
  if (item.attStep === 'QUAN_LY') {
    return board || (user.role === 'DEPT_HEAD' && !!item.deptCode && user.departmentCode === item.deptCode);
  }
  if (item.attStep === 'HCNS') {
    if (!board && user.id && item.managerUid && item.managerUid === user.id) return false;
    return board || user.departmentCode === 'PHONG_HANH_CHINH_NHAN_SU';
  }
  return false;
}

export function canActOnRequest(actor: AttActor, doc: RequestDoc): boolean {
  if (!isActiveActor(actor) || !sameEntity(actor, doc.entity)) return false;
  if (actor.uid === doc.ownerUid || actor.uid === doc.createdByUid || actor.profileId === doc.profileId) return false;
  if (doc.status === 'CHO_QUAN_LY') {
    return isBoardActor(actor) || (actor.role === 'DEPT_HEAD' && actor.departmentCode === doc.departmentCode && actor.departmentCode !== '');
  }
  if (doc.status === 'CHO_HCNS') {
    if (!isBoardActor(actor) && actor.uid === doc.managerUid) return false;
    return isHrActor(actor);
  }
  return false;
}

export function canCancelApproved(actor: AttActor, doc: LeaveDoc): boolean {
  if (!isActiveActor(actor) || !isHrActor(actor) || !sameEntity(actor, doc.entity) || doc.status !== 'DUYET') return false;
  return actor.uid !== doc.ownerUid && actor.uid !== doc.profileId && actor.profileId !== doc.profileId && actor.profileId !== doc.ownerUid;
}

export function annualBalanceIssue(charges: readonly { year: number; days: number }[], balances: readonly { year: number; quota: number; carryOver: number; used: number }[]): string | null {
  for (const charge of charges) {
    const balance = balances.find((item) => item.year === charge.year) || { quota: 0, carryOver: 0, used: 0 };
    if (charge.days > availableDays(balance)) {
      return `Không đủ phép năm ${charge.year}. Còn ${availableDays(balance)} ngày, đơn cần ${charge.days} ngày.`;
    }
  }
  return null;
}

export interface DecisionResult {
  doc: RequestDoc;
  quotaDays: number;
  closeStep: ApprovalStep;
  openStep?: ApprovalStep;
}

export function applyDecision(
  doc: RequestDoc,
  action: 'APPROVE' | 'REJECT',
  actor: AttActor,
  note: string,
  at: string
): { ok: true; result: DecisionResult } | { ok: false; error: string } {
  if (!canActOnRequest(actor, doc)) return { ok: false, error: 'Bạn không được duyệt đơn này.' };
  const comment = note.trim();
  if (action === 'REJECT' && !comment) return { ok: false, error: 'Cần nhập lý do từ chối.' };
  if (action === 'REJECT') {
    const next: RequestDoc = {
      ...doc,
      status: 'TU_CHOI',
      updatedAt: at,
      ...(doc.status === 'CHO_QUAN_LY'
        ? { managerUid: actor.uid, managerName: actor.name, managerAt: at, managerNote: comment }
        : { hrUid: actor.uid, hrName: actor.name, hrAt: at, hrNote: comment })
    };
    return { ok: true, result: { doc: next, quotaDays: 0, closeStep: doc.status === 'CHO_QUAN_LY' ? 'QUAN_LY' : 'HCNS' } };
  }
  if (doc.status === 'CHO_QUAN_LY') {
    const next: RequestDoc = {
      ...doc,
      status: 'CHO_HCNS',
      managerUid: actor.uid,
      managerName: actor.name,
      managerAt: at,
      managerNote: comment,
      updatedAt: at
    };
    return { ok: true, result: { doc: next, quotaDays: 0, closeStep: 'QUAN_LY', openStep: 'HCNS' } };
  }
  const next: RequestDoc = {
    ...doc,
    status: 'DUYET',
    hrUid: actor.uid,
    hrName: actor.name,
    hrAt: at,
    hrNote: comment,
    updatedAt: at
  };
  const quotaDays = doc.kind === 'LEAVE' && doc.leaveType === 'PHEP_NAM' ? doc.days : 0;
  return { ok: true, result: { doc: next, quotaDays, closeStep: 'HCNS' } };
}

export function withdrawRequest(doc: RequestDoc, actor: AttActor, at: string): { ok: true; doc: RequestDoc } | { ok: false; error: string } {
  if (actor.uid !== doc.ownerUid && actor.uid !== doc.createdByUid) return { ok: false, error: 'Chỉ người gửi đơn được rút.' };
  if (doc.status !== 'CHO_QUAN_LY') return { ok: false, error: 'Đơn đã được xử lý, không rút được.' };
  return { ok: true, doc: { ...doc, status: 'TU_CHOI', updatedAt: at } };
}

export function managerFilesForOther(actor: AttActor, subject: Pick<PersonLink, 'profileId' | 'personKey' | 'ownerUid'>): boolean {
  if (actor.role !== 'DEPT_HEAD') return false;
  if (subject.ownerUid && subject.ownerUid === actor.uid) return false;
  if (subject.profileId && subject.profileId === actor.profileId) return false;
  return subject.personKey !== (actor.profileId || actor.uid);
}

export function linkEmployee(employee: EmployeeMatch, accounts: readonly AccountMatch[]): PersonLink {
  const email = employee.email.trim().toLowerCase();
  const active = (item: AccountMatch) => item.status !== 'LOCKED' && item.status !== 'DELETED';
  const byId = accounts.find((item) => active(item) && item.id === employee.id);
  const byEmail = email ? accounts.find((item) => active(item) && item.email.trim().toLowerCase() === email) : undefined;
  const account = byId || byEmail;
  const entity = entityCode(account && account.entity !== 'ALL' ? account.entity : employee.entity);
  const stable = docIdSafe(employee.id);
  return {
    personKey: stable || account?.id || 'nv',
    ownerUid: account?.id || '',
    profileId: account?.id || '',
    employeeId: employee.id,
    employeeCode: employee.code,
    employeeName: employee.fullName,
    departmentCode: account?.departmentCode || '',
    departmentName: account?.departmentName || employee.department,
    entity
  };
}

export function selfLink(actor: AttActor, employee?: EmployeeMatch | null): PersonLink {
  const matched = employee ? linkEmployee(employee, [{
    id: actor.profileId || actor.uid,
    email: employee.email,
    fullName: actor.name,
    departmentCode: actor.departmentCode,
    departmentName: actor.departmentName,
    entity: actor.entity,
    status: 'ACTIVE'
  }]) : null;
  return {
    personKey: actor.profileId || actor.uid,
    ownerUid: actor.uid,
    profileId: actor.profileId || actor.uid,
    employeeId: matched?.employeeId || actor.profileId || actor.uid,
    employeeCode: matched?.employeeCode || '',
    employeeName: actor.name,
    departmentCode: actor.departmentCode,
    departmentName: actor.departmentName,
    entity: entityCode(actor.entity === 'ALL' ? matched?.entity : actor.entity)
  };
}

function stampBase(link: PersonLink, id: string, at: string) {
  return {
    id,
    entity: link.entity,
    personKey: link.personKey,
    ownerUid: link.ownerUid,
    profileId: link.profileId,
    employeeId: link.employeeId,
    employeeCode: link.employeeCode,
    employeeName: link.employeeName,
    departmentCode: link.departmentCode,
    departmentName: link.departmentName,
    updatedAt: at
  };
}

export function blankSheet(link: PersonLink, yearMonth: string, at: string): TimesheetDoc {
  return {
    ...stampBase(link, sheetDocId(link.entity, link.personKey, yearMonth), at),
    kind: 'SHEET',
    yearMonth,
    days: emptyDays(),
    note: '',
    updatedBy: ''
  };
}

export function blankQuota(link: PersonLink, year: number, at: string): QuotaDoc {
  return {
    ...stampBase(link, quotaDocId(link.entity, link.personKey, year), at),
    kind: 'QUOTA',
    year,
    quota: 0,
    carryOver: 0,
    used: 0,
    updatedBy: ''
  };
}

export function blankCalendar(entity: EntityCode, at: string): CalendarDoc {
  return { id: calendarDocId(entity), kind: 'CAL', entity, saturday: 'OFF', holidays: [], updatedBy: '', updatedAt: at };
}

export function calendarOf(doc: CalendarDoc | null | undefined): WorkCalendar {
  if (!doc) return DEFAULT_CALENDAR;
  const saturday = doc.saturday === 'HALF' || doc.saturday === 'WORK' ? doc.saturday : 'OFF';
  const holidays = (doc.holidays || []).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)).slice(0, 40);
  return { saturday, holidays };
}

export function blankLock(entity: EntityCode, yearMonth: string, at: string): LockDoc {
  return {
    id: lockDocId(entity, yearMonth),
    kind: 'LOCK',
    entity,
    yearMonth,
    locked: false,
    lockedBy: '',
    lockedAt: '',
    unlockedBy: '',
    unlockedAt: '',
    updatedAt: at
  };
}

export interface ImportRow {
  line: number;
  link: PersonLink | null;
  yearMonth: string;
  days: string;
  note: string;
  errors: string[];
}

function dayColumn(header: string): number | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(header.trim());
  if (iso) {
    const day = Number(iso[3]);
    return day >= 1 && day <= 31 ? day : null;
  }
  const dmy = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(header.trim());
  if (dmy) {
    const day = Number(dmy[1]);
    return day >= 1 && day <= 31 ? day : null;
  }
  const folded = asciiLettersAndDigits(header);
  const match = /^(?:NGAY|D|DAY)?(\d{1,2})$/.exec(folded);
  if (!match) return null;
  const day = Number(match[1]);
  return day >= 1 && day <= 31 ? day : null;
}

function headerKind(header: string): 'code' | 'name' | 'email' | 'entity' | 'dept' | 'month' | 'note' | 'day' | '' {
  const day = dayColumn(header);
  if (day) return 'day';
  const key = asciiLettersAndDigits(header);
  if (['MANV', 'MANHANSU', 'MANHANVIEN', 'MASO', 'CODE', 'MA'].includes(key)) return 'code';
  if (['HOTEN', 'TEN', 'HOVATEN', 'NHANSU', 'NHANVIEN'].includes(key)) return 'name';
  if (key === 'EMAIL' || key === 'MAIL') return 'email';
  if (['PHAPNHAN', 'ENTITY', 'CONGTY'].includes(key)) return 'entity';
  if (['PHONGBAN', 'PHONG', 'BOPHAN', 'MAPHONG', 'DONVI'].includes(key)) return 'dept';
  if (['THANG', 'THANGNAM', 'KYCONG', 'THANGCONG'].includes(key)) return 'month';
  if (['GHICHU', 'NOTE', 'DIENGIAI'].includes(key)) return 'note';
  return '';
}

function parseYearMonth(value: string, fallback: string): { yearMonth: string; error?: string } {
  const text = value.trim();
  if (!text) return { yearMonth: fallback };
  const iso = /^(\d{4})-(\d{2})$/.exec(text);
  if (iso && daysInMonth(text)) return { yearMonth: text };
  const my = /^(\d{1,2})[/.](\d{4})$/.exec(text);
  if (my) {
    const month = my[1].padStart(2, '0');
    const next = `${my[2]}-${month}`;
    if (daysInMonth(next)) return { yearMonth: next };
  }
  return { yearMonth: '', error: 'Tháng không hợp lệ.' };
}

export function parseTimesheetMatrix(
  matrix: readonly (readonly string[])[],
  employees: readonly EmployeeMatch[],
  accounts: readonly AccountMatch[],
  fallback: { entity: EntityCode; yearMonth: string }
): { rows: ImportRow[]; error?: string } {
  let headerAt = -1;
  for (let i = 0; i < Math.min(matrix.length, 8); i += 1) {
    const kinds = (matrix[i] || []).map((cell) => headerKind(String(cell || '')));
    if (kinds.includes('day') && (kinds.includes('code') || kinds.includes('name') || kinds.includes('email'))) {
      headerAt = i;
      break;
    }
  }
  if (headerAt < 0) return { rows: [], error: 'Không thấy hàng tiêu đề (mã nhân sự hoặc họ tên, và cột ngày 1–31).' };
  const header = matrix[headerAt] || [];
  const cols = header.map((cell) => ({ kind: headerKind(String(cell || '')), day: dayColumn(String(cell || '')) }));
  const rows: ImportRow[] = [];
  for (let r = headerAt + 1; r < matrix.length; r += 1) {
    const line = matrix[r] || [];
    if (line.every((cell) => !String(cell || '').trim())) continue;
    const pick = (kind: 'code' | 'name' | 'email' | 'entity' | 'dept' | 'month' | 'note') => {
      const index = cols.findIndex((col) => col.kind === kind);
      return index < 0 ? '' : String(line[index] || '').trim();
    };
    const marks = emptyDays().split('');
    cols.forEach((col, index) => {
      if (col.kind !== 'day' || !col.day) return;
      const code = parseDayCode(String(line[index] || ''));
      marks[col.day - 1] = code || (String(line[index] || '').trim() ? '?' : '.');
    });
    const parsedMonth = parseYearMonth(pick('month'), fallback.yearMonth);
    const yearMonth = parsedMonth.yearMonth || fallback.yearMonth;
    const entityCell = pick('entity').toUpperCase();
    const entity = entityCell === 'MVN' || entityCell === 'MSG' || entityCell === 'MIG' ? entityCell : fallback.entity;
    const code = pick('code');
    const name = pick('name');
    const email = pick('email').toLowerCase();
    const errors: string[] = [];
    if (parsedMonth.error) errors.push(parsedMonth.error);
    else if (!daysInMonth(yearMonth)) errors.push('Tháng không hợp lệ.');
    if (entity !== fallback.entity) errors.push('Dòng thuộc pháp nhân khác với pháp nhân đang mở.');
    if (marks.includes('?')) errors.push('Có ô ngày không nhận được (dùng C, N, P, K, L, T hoặc để trống).');
    const candidates = employees.filter((item) => entityCode(item.entity) === entity);
    let found = email ? candidates.find((item) => item.email.trim().toLowerCase() === email) : undefined;
    if (!found && code) found = candidates.find((item) => item.code.trim().toLowerCase() === code.toLowerCase());
    if (!found && name) {
      const byName = candidates.filter((item) => item.fullName.trim().toLowerCase() === name.toLowerCase());
      if (byName.length === 1) found = byName[0];
      else if (byName.length > 1) errors.push('Trùng họ tên, cần mã nhân sự hoặc email.');
    }
    if (!found) errors.push('Không khớp hồ sơ nhân sự trong pháp nhân này.');
    const days = marks.map((mark) => (mark === '?' ? '.' : mark)).join('');
    rows.push({
      line: r + 1,
      link: found ? linkEmployee({ ...found, entity }, accounts) : null,
      yearMonth,
      days: normalizeDays(days, yearMonth || fallback.yearMonth),
      note: pick('note').slice(0, 500),
      errors
    });
  }
  if (!rows.length) return { rows: [], error: 'File không có dòng dữ liệu.' };
  return { rows };
}

export function templateRows(): string[][] {
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1));
  return [
    ['Mã nhân sự', 'Họ tên', 'Email', 'Pháp nhân', 'Tháng', ...days, 'Ghi chú'],
    ['', '', '', 'MIG', '', ...Array(31).fill(''), 'C công, N nửa ngày, P phép, K không phép, L lễ, T công tác']
  ];
}

export interface SummarySource {
  entity: EntityCode;
  yearMonth: string;
  sheets: readonly TimesheetDoc[];
  leaves: readonly LeaveDoc[];
  ots: readonly OtDoc[];
  locked: boolean;
  departmentCode?: string;
}

export function buildMonthlySummary(source: SummarySource, calendar: WorkCalendar = DEFAULT_CALENDAR): PayrollMonthRow[] {
  const people = new Map<string, PayrollMonthRow>();
  // Một người có thể mang personKey khác nhau giữa bảng công (mã hồ sơ) và đơn phép/OT (uid): gộp về một khóa.
  const resolveKey = buildPersonKeyResolver([...source.sheets, ...source.leaves, ...source.ots].filter((doc) => doc.entity === source.entity));
  const ensure = (seed: PersonIdentityDoc & {
    personKey: string;
    employeeCode: string;
    employeeName: string;
    ownerUid: string;
    departmentCode: string;
    departmentName: string;
  }) => {
    const key = resolveKey(seed) || seed.personKey;
    const current = people.get(key);
    if (current) {
      current.employeeCode = current.employeeCode || seed.employeeCode;
      current.employeeName = current.employeeName || seed.employeeName;
      current.ownerUid = current.ownerUid || seed.ownerUid;
      return current;
    }
    const row: PayrollMonthRow = {
      entity: source.entity,
      yearMonth: source.yearMonth,
      departmentCode: seed.departmentCode,
      departmentName: seed.departmentName,
      personKey: key,
      employeeCode: seed.employeeCode,
      employeeName: seed.employeeName,
      ownerUid: seed.ownerUid,
      cong: 0,
      nuaNgay: 0,
      nghiPhep: 0,
      khongPhep: 0,
      le: 0,
      congTac: 0,
      ngayCong: 0,
      phepNamDuyet: 0,
      phepKhacDuyet: 0,
      otThuong: 0,
      otNghi: 0,
      otLe: 0,
      otTong: 0,
      timesheetLocked: source.locked
    };
    people.set(key, row);
    return row;
  };
  const deptOk = (code: string) => !source.departmentCode || code === source.departmentCode;
  source.sheets
    .filter((sheet) => sheet.entity === source.entity && sheet.yearMonth === source.yearMonth && deptOk(sheet.departmentCode))
    .forEach((sheet) => {
      const counts = countMarks(sheet.days, sheet.yearMonth);
      const row = ensure(sheet);
      row.cong = counts.C;
      row.nuaNgay = counts.N;
      row.nghiPhep = counts.P;
      row.khongPhep = counts.K;
      row.le = counts.L;
      row.congTac = counts.T;
      row.ngayCong = workDayEquivalent(counts);
      row.employeeCode = sheet.employeeCode || row.employeeCode;
      row.employeeName = sheet.employeeName || row.employeeName;
      row.departmentName = sheet.departmentName || row.departmentName;
    });
  source.leaves
    .filter((leave) => leave.entity === source.entity && leave.status === 'DUYET' && deptOk(leave.departmentCode))
    .forEach((leave) => {
      const days = leaveDaysInMonth(leave, source.yearMonth, calendar);
      if (!days) return;
      const row = ensure(leave);
      if (leave.leaveType === 'PHEP_NAM') row.phepNamDuyet = roundHalf(row.phepNamDuyet + days);
      else row.phepKhacDuyet = roundHalf(row.phepKhacDuyet + days);
    });
  source.ots
    .filter((ot) => ot.entity === source.entity && ot.status === 'DUYET' && ot.yearMonth === source.yearMonth && deptOk(ot.departmentCode))
    .forEach((ot) => {
      const row = ensure(ot);
      if (ot.dayKind === 'THUONG') row.otThuong = roundHalf(row.otThuong + ot.hours);
      else if (ot.dayKind === 'NGHI') row.otNghi = roundHalf(row.otNghi + ot.hours);
      else row.otLe = roundHalf(row.otLe + ot.hours);
      row.otTong = roundHalf(row.otThuong + row.otNghi + row.otLe);
    });
  return Array.from(people.values()).sort((a, b) => a.departmentName.localeCompare(b.departmentName, 'vi') || a.employeeName.localeCompare(b.employeeName, 'vi'));
}

export const PAYROLL_HEADERS = [
  'Pháp nhân',
  'Tháng',
  'Mã phòng',
  'Phòng',
  'Mã nhân sự',
  'Họ tên',
  'Công',
  'Nửa ngày',
  'Nghỉ phép (bảng công)',
  'Không phép',
  'Lễ',
  'Công tác',
  'Ngày công',
  'Phép năm đã duyệt',
  'Phép khác đã duyệt',
  'OT ngày thường',
  'OT ngày nghỉ',
  'OT ngày lễ',
  'OT tổng',
  'Đã chốt công'
] as const;

export function payrollExportRows(rows: readonly PayrollMonthRow[]): string[][] {
  return [
    ['Bảng tổng hợp công – phép – làm thêm. Ngày công không gồm phép. Phép và OT chỉ tính đơn đã duyệt. Dùng cho lương sau này.'],
    [...PAYROLL_HEADERS],
    ...rows.map((row) => [
      row.entity,
      row.yearMonth,
      row.departmentCode,
      row.departmentName,
      row.employeeCode,
      row.employeeName,
      String(row.cong),
      String(row.nuaNgay),
      String(row.nghiPhep),
      String(row.khongPhep),
      String(row.le),
      String(row.congTac),
      String(row.ngayCong),
      String(row.phepNamDuyet),
      String(row.phepKhacDuyet),
      String(row.otThuong),
      String(row.otNghi),
      String(row.otLe),
      String(row.otTong),
      row.timesheetLocked ? 'Đã chốt' : 'Chưa chốt'
    ])
  ];
}

export function approvalFor(
  doc: RequestDoc,
  step: ApprovalStep,
  actor: AttActor
): ERPApprovalRequest & { attStep: ApprovalStep; deptCode: string; managerUid: string } {
  const span = doc.kind === 'LEAVE' ? `${doc.from} → ${doc.to}` : doc.date;
  const what = doc.kind === 'LEAVE'
    ? `Đơn nghỉ phép – ${doc.employeeName} – ${span}`
    : `Đơn làm thêm giờ – ${doc.employeeName} – ${span}`;
  const title = step === 'HCNS' ? `${what} – bước Hành chính – Nhân sự` : what;
  const id = step === 'HCNS' ? `${doc.approvalId}-hr`.slice(0, 120) : doc.approvalId;
  return {
    ...buildApprovalRequest({
      id,
      title,
      dept: doc.departmentName || doc.departmentCode || 'Phòng ban',
      requester: doc.employeeName,
      requesterUid: doc.profileId || actor.profileId || actor.uid,
      entity: approvalEntity(doc.entity),
      sourceType: 'erp_attendance',
      sourceId: doc.id,
      moduleCode: ATTENDANCE_MODULE
    }),
    createdByUid: doc.createdByUid,
    attStep: step,
    deptCode: doc.departmentCode,
    managerUid: doc.managerUid,
    brief: ''
  };
}

export function closedApproval(
  approval: ERPApprovalRequest,
  decision: 'Đã phê duyệt' | 'Từ chối',
  actor: AttActor,
  note: string,
  at: string
): ERPApprovalRequest {
  return {
    ...approval,
    status: decision,
    rejectReason: decision === 'Từ chối' ? note : approval.rejectReason,
    decisionComment: note || approval.decisionComment,
    approvedBy: actor.name,
    approvedAt: at,
    updatedAt: at
  };
}

export function otHoursOnDate(items: readonly OtDoc[], personKey: string, date: string, ignoreId?: string): number {
  return roundHalf(items
    .filter((item) => item.personKey === personKey && item.date === date && item.id !== ignoreId && item.status !== 'TU_CHOI' && item.status !== 'HUY')
    .reduce((sum, item) => sum + item.hours, 0));
}

export function otPeriodHours(items: readonly OtDoc[], personKey: string, yearMonth: string, year: number): { month: number; yearTotal: number } {
  const open = items.filter((item) => item.personKey === personKey && item.status !== 'TU_CHOI' && item.status !== 'HUY');
  const month = roundHalf(open.filter((item) => item.yearMonth === yearMonth).reduce((sum, item) => sum + item.hours, 0));
  const yearTotal = roundHalf(open.filter((item) => item.date.startsWith(`${year}-`)).reduce((sum, item) => sum + item.hours, 0));
  return { month, yearTotal };
}
