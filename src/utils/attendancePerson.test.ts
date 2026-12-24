import assert from 'node:assert/strict';
import { buildMonthlySummary, type LeaveDoc, type OtDoc, type TimesheetDoc } from './attendance';
import { buildPersonKeyResolver } from './attendancePerson';

const base = { entity: 'MIG', departmentCode: 'KD', departmentName: 'Kinh doanh', yearMonth: '2026-11' };
// Bảng công lập từ hồ sơ nhân sự: personKey = mã hồ sơ nhân sự.
const sheet = {
  ...base, id: 's1', personKey: 'emp-7', ownerUid: 'uid-7', profileId: 'uid-7', employeeId: 'emp-7',
  employeeCode: 'NV007', employeeName: 'Nguyễn Văn A', days: 'C'.repeat(20) + '.'.repeat(10)
} as unknown as TimesheetDoc;
// Đơn phép tự lập: personKey = uid tài khoản.
const leave = {
  ...base, id: 'l1', personKey: 'uid-7', ownerUid: 'uid-7', profileId: 'uid-7', employeeId: 'uid-7',
  employeeCode: '', employeeName: 'Nguyễn Văn A', status: 'DUYET', leaveType: 'PHEP_NAM',
  from: '2026-11-10', to: '2026-11-10', startHalf: 'FULL', endHalf: 'FULL', days: 1
} as unknown as LeaveDoc;
// Đơn OT chỉ có mã nhân viên khác khóa, nhưng cùng mã NV007.
const ot = {
  ...base, id: 'o1', personKey: 'NV007', ownerUid: '', profileId: '', employeeId: '', employeeCode: 'NV007',
  employeeName: 'Nguyễn Văn A', status: 'DUYET', dayKind: 'THUONG', hours: 2, date: '2026-11-12'
} as unknown as OtDoc;
const other = { ...sheet, id: 's2', personKey: 'emp-8', ownerUid: 'uid-8', profileId: 'uid-8', employeeId: 'emp-8', employeeCode: 'NV008', employeeName: 'Trần Thị B' } as TimesheetDoc;

const rows = buildMonthlySummary({ entity: 'MIG', yearMonth: '2026-11', sheets: [sheet, other], leaves: [leave], ots: [ot], locked: false });
assert.equal(rows.length, 2, 'một người chỉ được 1 dòng');
const a = rows.find((r) => r.employeeName === 'Nguyễn Văn A');
assert.ok(a);
assert.equal(a.personKey, 'emp-7');
assert.equal(a.cong, 20);
assert.equal(a.phepNamDuyet, 1);
assert.equal(a.otTong, 2);
assert.equal(a.employeeCode, 'NV007');

// Thứ tự đưa vào không làm đổi kết quả.
const rev = buildMonthlySummary({ entity: 'MIG', yearMonth: '2026-11', sheets: [other, sheet], leaves: [leave], ots: [ot], locked: false });
assert.deepEqual(rev.map((r) => r.personKey).sort(), rows.map((r) => r.personKey).sort());

// Chỉ có đơn phép (chưa có bảng công) vẫn ra 1 dòng, không mất.
const only = buildMonthlySummary({ entity: 'MIG', yearMonth: '2026-11', sheets: [], leaves: [leave], ots: [], locked: false });
assert.equal(only.length, 1);

// Hai người khác nhau không bị gộp.
const resolve = buildPersonKeyResolver([sheet, other]);
assert.notEqual(resolve(sheet), resolve(other));
assert.equal(resolve(leave), resolve(sheet));
assert.equal(resolve({}), '');
console.log('attendancePerson.test OK');
