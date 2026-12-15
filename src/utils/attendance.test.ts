import assert from 'node:assert/strict';
import {
  annualLeaveCharges,
  applyDecision,
  applyDeduction,
  availableDays,
  buildMonthlySummary,
  canDecideAttendanceApproval,
  canUnlockMonth,
  annualBalanceIssue,
  approvalFor,
  countLeaveDays,
  countMarks,
  dayKindIssue,
  leaveDaysInMonth,
  leaveOverlaps,
  linkEmployee,
  otLimitWarning,
  normalizeDays,
  parseDayCode,
  parseTimesheetMatrix,
  requestStatusLabel,
  payrollExportRows,
  templateRows,
  withdrawRequest,
  workDayEquivalent,
  type AttActor,
  type LeaveDoc,
  type OtDoc,
  type TimesheetDoc
} from './attendance';
import { canDecideApprovalItem } from './dutyRoles';

const staff: AttActor = {
  uid: 'uid-nv',
  profileId: 'uid-nv',
  name: 'Nguyễn An Thử',
  role: 'STAFF',
  departmentCode: 'PHONG_KINH_DOANH',
  departmentName: 'Kinh doanh',
  entity: 'MIG',
  status: 'ACTIVE'
};
const manager: AttActor = {
  ...staff,
  uid: 'uid-tp',
  profileId: 'uid-tp',
  name: 'Trần Bình Demo',
  role: 'DEPT_HEAD'
};
const hr: AttActor = {
  ...staff,
  uid: 'uid-hc',
  profileId: 'uid-hc',
  name: 'Lê Chi Mẫu',
  role: 'STAFF',
  departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
  departmentName: 'Hành chính – Nhân sự'
};
const board: AttActor = {
  ...staff,
  uid: 'uid-bgd',
  profileId: 'uid-bgd',
  name: 'Phạm Giám Đốc',
  role: 'DEPT_HEAD',
  departmentCode: 'BAN_TONG_GIAM_DOC',
  departmentName: 'Ban Giám đốc',
  entity: 'ALL'
};

function leave(partial: Partial<LeaveDoc> = {}): LeaveDoc {
  return {
    id: 'lv-1',
    kind: 'LEAVE',
    entity: 'MIG',
    personKey: staff.profileId,
    ownerUid: staff.uid,
    profileId: staff.profileId,
    employeeId: 'e1',
    employeeCode: 'NV-DEMO',
    employeeName: staff.name,
    departmentCode: staff.departmentCode,
    departmentName: staff.departmentName,
    leaveType: 'PHEP_NAM',
    from: '2026-12-14',
    to: '2026-12-16',
    startHalf: 'FULL',
    endHalf: 'FULL',
    days: 3,
    year: 2026,
    reason: 'Việc gia đình',
    status: 'CHO_QUAN_LY',
    approvalId: 'apr-lv-1',
    createdByUid: staff.uid,
    managerUid: '',
    managerName: '',
    managerAt: '',
    managerNote: '',
    hrUid: '',
    hrName: '',
    hrAt: '',
    hrNote: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...partial
  };
}

assert.equal(parseDayCode('Công'), 'C');
assert.equal(parseDayCode('nửa ngày'), 'N');
assert.equal(parseDayCode('0,5'), 'N');
assert.equal(parseDayCode('không phép'), 'K');
assert.equal(parseDayCode('Lễ'), 'L');
assert.equal(parseDayCode('công tác'), 'T');
assert.equal(parseDayCode(''), '.');
const feb = normalizeDays('C'.repeat(31), '2026-02');
assert.equal(feb.length, 31);
assert.equal(feb.slice(0, 28), 'C'.repeat(28));
assert.equal(feb.slice(28), '...');
assert.equal(countMarks(feb, '2026-02').C, 28);
assert.equal(workDayEquivalent(countMarks('CNT', '2026-12')), 2.5);

assert.deepEqual(countLeaveDays('2026-12-14', '2026-12-18', 'FULL', 'FULL'), { days: 5 });
assert.deepEqual(countLeaveDays('2026-12-14', '2026-12-14', 'AM', 'FULL'), { days: 0.5 });
assert.deepEqual(countLeaveDays('2026-12-14', '2026-12-14', 'FULL', 'AM'), { days: 0.5 });
assert.deepEqual(countLeaveDays('2026-12-14', '2026-12-14', 'AM', 'PM'), { days: 1 });
assert.deepEqual(countLeaveDays('2026-12-14', '2026-12-18', 'PM', 'AM'), { days: 4 });
assert.equal(countLeaveDays('2026-12-19', '2026-12-20', 'FULL', 'FULL').days, 0);
assert.equal(leaveDaysInMonth(leave({ from: '2026-12-31', to: '2027-01-04', status: 'DUYET', days: 2 }), '2027-01'), 2);

const balance = { quota: 12, carryOver: 2, used: 1.5 };
assert.equal(availableDays(balance), 12.5);
const deducted = applyDeduction(balance, 3);
assert.equal(deducted.ok && deducted.next.used, 4.5);
assert.equal(applyDeduction(balance, 13).ok, false);

const step1 = applyDecision(leave(), 'APPROVE', manager, 'Đồng ý', '2026-12-02T00:00:00.000Z');
assert.equal(step1.ok && step1.result.doc.status, 'CHO_HCNS');
assert.equal(step1.ok && step1.result.openStep, 'HCNS');
assert.equal(applyDecision(leave(), 'APPROVE', staff, '', 't').ok, false);
assert.equal(applyDecision(leave(), 'APPROVE', hr, '', 't').ok, false);
if (!step1.ok) throw new Error('step1');
const step2 = applyDecision(step1.result.doc, 'APPROVE', hr, 'Đã đối chiếu quỹ', '2026-12-03T00:00:00.000Z');
assert.equal(step2.ok && step2.result.quotaDays, 3);
assert.equal(step2.ok && step2.result.doc.status, 'DUYET');
assert.equal(applyDecision(step1.result.doc, 'APPROVE', manager, 'lặp', 't').ok, false);
assert.equal(applyDecision(step1.result.doc, 'APPROVE', board, '', 't').ok, true);
assert.equal(applyDecision(leave(), 'REJECT', manager, '', 't').ok, false);
assert.equal(applyDecision(leave(), 'REJECT', manager, 'Bận việc', 't').ok, true);
assert.equal(requestStatusLabel(leave({ status: 'TU_CHOI' })), 'Đã rút');
assert.equal(requestStatusLabel(leave({ status: 'TU_CHOI', managerUid: 'uid-tp' })), 'Từ chối');
assert.equal(withdrawRequest(leave(), staff, 't').ok, true);
assert.equal(withdrawRequest(step1.result.doc, staff, 't').ok, false);
assert.equal(canUnlockMonth(hr), false);
assert.equal(canUnlockMonth(board), true);

const sheet: TimesheetDoc = {
  id: 'sh-1',
  kind: 'SHEET',
  entity: 'MIG',
  personKey: staff.profileId,
  ownerUid: staff.uid,
  profileId: staff.profileId,
  employeeId: 'e1',
  employeeCode: 'NV-DEMO',
  employeeName: staff.name,
  departmentCode: staff.departmentCode,
  departmentName: staff.departmentName,
  yearMonth: '2026-12',
  days: 'C'.repeat(31),
  note: '',
  updatedBy: 'hc',
  updatedAt: 't'
};
const ot: OtDoc = {
  id: 'ot-1',
  kind: 'OT',
  entity: 'MIG',
  personKey: staff.profileId,
  ownerUid: staff.uid,
  profileId: staff.profileId,
  employeeId: 'e1',
  employeeCode: 'NV-DEMO',
  employeeName: staff.name,
  departmentCode: staff.departmentCode,
  departmentName: staff.departmentName,
  date: '2026-12-14',
  yearMonth: '2026-12',
  hours: 2,
  dayKind: 'LE',
  reason: 'Chốt sổ',
  status: 'DUYET',
  approvalId: 'apr-ot-1',
  createdByUid: staff.uid,
  managerUid: manager.uid,
  managerName: manager.name,
  managerAt: 't',
  managerNote: '',
  hrUid: hr.uid,
  hrName: hr.name,
  hrAt: 't',
  hrNote: '',
  createdAt: 't',
  updatedAt: 't'
};
const rows = buildMonthlySummary({
  entity: 'MIG',
  yearMonth: '2026-12',
  sheets: [sheet],
  leaves: [leave({ status: 'DUYET' })],
  ots: [ot],
  locked: true
});
assert.equal(rows.length, 1);
assert.equal(rows[0].ngayCong, 31);
assert.equal(rows[0].phepNamDuyet, 3);
assert.equal(rows[0].otLe, 2);
assert.equal(rows[0].otTong, 2);
assert.equal(rows[0].timesheetLocked, true);
const exported = payrollExportRows(rows);
assert.equal(exported[1][12], 'Ngày công');
assert.equal(exported[2][12], '31');

const matrix = parseTimesheetMatrix(
  [
    ['Mã nhân sự', 'Họ tên', 'Email', 'Pháp nhân', 'Tháng', '1', '2', '3'],
    ['NV-DEMO', 'Nguyễn An Thử', 'an.thu@example.test', 'MIG', '12/2026', 'Công', 'N', 'Lễ']
  ],
  [{ id: 'e1', code: 'NV-DEMO', fullName: 'Nguyễn An Thử', email: 'an.thu@example.test', entity: 'MIG', department: 'Kinh doanh' }],
  [{ id: 'uid-nv', email: 'an.thu@example.test', fullName: staff.name, departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh', entity: 'MIG', status: 'ACTIVE' }],
  { entity: 'MIG', yearMonth: '2026-12' }
);
assert.equal(matrix.rows.length, 1);
assert.equal(matrix.rows[0].errors.length, 0);
assert.equal(matrix.rows[0].days[0], 'C');
assert.equal(matrix.rows[0].days[1], 'N');
assert.equal(matrix.rows[0].days[2], 'L');
assert.equal(matrix.rows[0].link?.personKey, 'e1');
assert.equal(matrix.rows[0].link?.ownerUid, 'uid-nv');
assert.equal(String(matrix.rows[0].link?.personKey).startsWith('e-'), false);
const badMonth = parseTimesheetMatrix(
  [
    ['Mã nhân sự', 'Họ tên', 'Pháp nhân', 'Tháng', '1'],
    ['NV-DEMO', 'Nguyễn An Thử', 'MIG', 'tháng lẻ', 'C']
  ],
  [{ id: 'e1', code: 'NV-DEMO', fullName: 'Nguyễn An Thử', email: 'an.thu@example.test', entity: 'MIG', department: 'Kinh doanh' }],
  [],
  { entity: 'MIG', yearMonth: '2026-12' }
);
assert.equal(badMonth.rows[0].errors.some((item) => item.includes('Tháng')), true);
const otherEntity = parseTimesheetMatrix(
  [
    ['Mã nhân sự', 'Họ tên', 'Pháp nhân', 'Tháng', '1'],
    ['NV-DEMO', 'Nguyễn An Thử', 'MVN', '2026-12', 'C']
  ],
  [{ id: 'e1', code: 'NV-DEMO', fullName: 'Nguyễn An Thử', email: 'an.thu@example.test', entity: 'MVN', department: 'Kinh doanh' }],
  [],
  { entity: 'MIG', yearMonth: '2026-12' }
);
assert.equal(otherEntity.rows[0].errors.some((item) => item.includes('pháp nhân')), true);
const crossing = leave({ from: '2026-12-31', to: '2027-01-04', days: 3, status: 'DUYET' });
assert.deepEqual(annualLeaveCharges(crossing), [{ year: 2026, days: 1 }, { year: 2027, days: 2 }]);
assert.equal(parseTimesheetMatrix([['Không có cột ngày']], [], [], { entity: 'MIG', yearMonth: '2026-12' }).error?.includes('tiêu đề'), true);
assert.equal(templateRows()[0][0], 'Mã nhân sự');

assert.equal(canDecideAttendanceApproval(manager, {
  sourceType: 'erp_attendance',
  attStep: 'QUAN_LY',
  deptCode: 'PHONG_KINH_DOANH',
  entity: 'MIG',
  requesterUid: staff.profileId
}), true);
assert.equal(canDecideAttendanceApproval(hr, {
  sourceType: 'erp_attendance',
  attStep: 'QUAN_LY',
  deptCode: 'PHONG_KINH_DOANH',
  entity: 'MIG',
  requesterUid: staff.profileId
}), false);
assert.equal(canDecideAttendanceApproval(hr, {
  sourceType: 'erp_attendance',
  attStep: 'HCNS',
  deptCode: 'PHONG_KINH_DOANH',
  entity: 'MIG',
  requesterUid: staff.profileId,
  managerUid: manager.uid
}), true);
assert.equal(canDecideAttendanceApproval(manager, {
  sourceType: 'erp_attendance',
  attStep: 'HCNS',
  deptCode: 'PHONG_KINH_DOANH',
  entity: 'MVN',
  requesterUid: staff.profileId
}), false);
const managerUser = { id: manager.uid, role: 'DEPT_HEAD' as const, departmentCode: 'PHONG_KINH_DOANH' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const staffUser = { id: staff.uid, role: 'STAFF' as const, departmentCode: 'PHONG_KINH_DOANH' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
assert.equal(canDecideApprovalItem(managerUser, {
  sourceType: 'erp_attendance',
  moduleCode: '24_CHAM_CONG',
  status: 'Chờ phê duyệt',
  attStep: 'QUAN_LY',
  deptCode: 'PHONG_KINH_DOANH',
  entity: 'MIG',
  requesterUid: staff.profileId
}), true);
assert.equal(canDecideApprovalItem(staffUser, {
  sourceType: 'erp_attendance',
  status: 'Chờ phê duyệt',
  attStep: 'QUAN_LY',
  deptCode: 'PHONG_KINH_DOANH',
  entity: 'MIG',
  requesterUid: staff.profileId
}), false);

const span = countLeaveDays('2026-03-31', '2026-04-01', 'PM', 'FULL');
assert.equal(span.days, 1.5);
const march = leaveDaysInMonth(leave({ from: '2026-03-31', to: '2026-04-01', startHalf: 'PM', endHalf: 'FULL', days: 1.5, status: 'DUYET' }), '2026-03');
const april = leaveDaysInMonth(leave({ from: '2026-03-31', to: '2026-04-01', startHalf: 'PM', endHalf: 'FULL', days: 1.5, status: 'DUYET' }), '2026-04');
assert.equal(march + april, 1.5);
assert.equal(countLeaveDays('2026-03-18', '2026-03-18', 'PM', 'PM').days, 0.5);
assert.equal(countLeaveDays('2026-03-21', '2026-03-21', 'FULL', 'FULL', { saturday: 'HALF', holidays: [] }).days, 0.5);
assert.equal(countLeaveDays('2026-03-18', '2026-03-18', 'FULL', 'FULL', { saturday: 'OFF', holidays: ['2026-03-18'] }).error?.includes('ngày lễ') || countLeaveDays('2026-03-18', '2026-03-18', 'FULL', 'FULL', { saturday: 'OFF', holidays: ['2026-03-18'] }).days === 0, true);
assert.equal(leaveOverlaps({ from: '2026-03-02', to: '2026-03-04', status: 'CHO_QUAN_LY' }, { id: 'a', from: '2026-03-04', to: '2026-03-04', status: 'DUYET' }), true);
assert.equal(leaveOverlaps({ from: '2026-03-02', to: '2026-03-04', status: 'CHO_QUAN_LY' }, { id: 'a', from: '2026-03-04', to: '2026-03-04', status: 'HUY' }), false);
assert.equal(annualBalanceIssue([{ year: 2026, days: 2 }], [{ year: 2026, quota: 1, carryOver: 0, used: 0 }])?.includes('Không đủ'), true);
assert.equal(dayKindIssue('2026-03-21', 'THUONG')?.includes('ngày nghỉ'), true);
assert.equal(otLimitWarning(41, 10)?.includes('40'), true);
const linked = linkEmployee(
  { id: 'emp-1', code: 'NV1', fullName: 'Le Van Mau', email: 'khac@example.test', entity: 'MIG', department: 'Kinh doanh' },
  [
    { id: 'mail-only', email: 'khac@example.test', fullName: 'Mail', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh', entity: 'MIG', status: 'ACTIVE' },
    { id: 'emp-1', email: 'dung@example.test', fullName: 'Dung', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh', entity: 'MIG', status: 'ACTIVE' }
  ]
);
assert.equal(linked.personKey, 'emp-1');
assert.equal(linked.ownerUid, 'emp-1');
const unlinked = linkEmployee(
  { id: 'emp-2', code: 'NV2', fullName: 'Tran Thi Mau', email: '', entity: 'MIG', department: 'Kinh doanh' },
  []
);
assert.equal(unlinked.personKey, 'emp-2');
assert.equal(unlinked.personKey.startsWith('e-'), false);
const ticket = approvalFor(leave({ reason: 'Ly do rieng tu' }), 'QUAN_LY', staff);
assert.equal(ticket.title.includes('Ly do'), false);
assert.equal(ticket.title.startsWith('Đơn nghỉ phép'), true);
assert.equal(ticket.brief, '');

console.log('attendance.test: OK');
