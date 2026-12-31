import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { ERPEmployee } from '../types/erp';
import {
  LABOUR_BOOK_DEFAULTS,
  PART_TIME_CONTRACT,
  acceptedContractType,
  partTimeType,
  planSureLinks,
  LABOUR_COLUMNS,
  assessContract,
  blankHr,
  blankPrivate,
  coercePrivate,
  currentContract,
  daysBetween,
  hrDocument,
  labourDraftIsStale,
  hrFieldIssues,
  inCalendarMonth,
  isRecentSelfEdit,
  salaryListEntity,
  isYmd,
  addMonths,
  excelDate,
  labourBookCells,
  labourBookOccurrenceCount,
  labourDepartments,
  suggestContractExpiry,
  labourBookColumnTitles,
  latestDatedRow,
  matchesExpiryStatus,
  personalFieldIssues,
  profileIdTaken,
  selfEditChanges,
  sortByNearestExpiry,
  splitEmails,
  sameLabourDepartment,
  suggestAccountLink,
  summarizeAssessments,
  vietnamToday
} from './labourBook';

const column = (key: string) => LABOUR_COLUMNS.findIndex((item) => item.key === key);
assert.equal(LABOUR_COLUMNS.length, 47);
assert.equal(labourBookColumnTitles().length, 47);
assert.equal(labourBookColumnTitles()[0], 'STT');
assert.equal(labourBookColumnTitles()[1], 'Họ và Tên');
assert.equal(labourBookColumnTitles()[column('baseSalary')], 'Mức lương chính');
assert.equal(labourBookColumnTitles()[column('insuranceSalary')], LABOUR_BOOK_DEFAULTS.insuranceSalaryColumn);
assert.equal(labourBookColumnTitles()[column('insuranceStartMonth')], LABOUR_BOOK_DEFAULTS.insuranceStartColumn);
assert.equal(labourBookColumnTitles()[column('terminationReason')], 'Lý Do');
assert.equal(labourBookColumnTitles()[column('contract3Type')], 'Loại HĐLĐ');
assert.ok(new Set(labourBookColumnTitles()).size < 47);
assert.equal(LABOUR_COLUMNS.some((column) => column.key === 'email' || column.key === 'permanentAddress'), false);
assert.equal(LABOUR_COLUMNS.find((column) => column.key === 'serviceNo')?.group, 'Hợp đồng dịch vụ');
const excelDay = excelDate('2024-01-15');
assert.ok(excelDay);
assert.equal(excelDay.getUTCFullYear(), 2024);
assert.equal(excelDay.getUTCMonth(), 0);
assert.equal(excelDay.getUTCDate(), 15);
assert.equal(excelDay.getUTCHours(), 0);
assert.equal(addMonths('2024-01-15', 12), '2025-01-15');
assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
assert.equal(addMonths('2025-01-31', 1), '2025-02-28');
assert.equal(suggestContractExpiry('Hợp đồng xác định thời hạn 24 tháng', '2024-03-01'), '2026-03-01');
assert.equal(suggestContractExpiry(LABOUR_BOOK_DEFAULTS.indefiniteContractType, '2024-03-01'), '');
assert.equal(suggestContractExpiry(partTimeType(36), '2024-01-15'), '2027-01-15');
assert.equal(acceptedContractType(partTimeType(36)), true);
assert.equal(acceptedContractType(PART_TIME_CONTRACT), false);
assert.equal(acceptedContractType('Xác định thời hạn'), true);
assert.equal(sameLabourDepartment('Ban Tổng Giám đốc', 'Ban Giám đốc'), true);
assert.equal(sameLabourDepartment('Tài chính – Kế toán', 'Tài chính - Kế toán'), true);
assert.equal(sameLabourDepartment('Kinh doanh', 'Marketing & Sales'), true);
assert.equal(sameLabourDepartment('Phòng Kinh doanh', 'Kinh doanh'), true);
assert.equal('baseSalary' in hrDocument({ ...blankHr({ id: 'e', entity: 'MIG', profileId: '' }, 'h'), baseSalary: 9, insuranceSalary: 8, insuranceFee: 7, raises: [], payUpdatedAt: '2026-12-01', payIssued: true }), false);
assert.equal('payIssued' in hrDocument({ ...blankHr({ id: 'e', entity: 'MIG', profileId: '' }, 'h'), payIssued: true }), false);
assert.equal(labourDraftIsStale(
  { employeeAt: '2026-12-01T00:00:00.000Z', privateAt: '', payAt: '' },
  { employeeAt: '2026-12-01T00:00:00.000Z', privateExists: true, privateAt: '2026-12-02T00:00:00.000Z', payExists: false, payAt: '' }
), true);
assert.equal(labourDraftIsStale(
  { employeeAt: '2026-12-01T00:00:00.000Z', privateAt: '', payAt: '' },
  { employeeAt: '2026-12-01T00:00:00.000Z', privateExists: false, privateAt: '', payExists: false, payAt: '' }
), false);
assert.equal(labourDepartments('MIG').includes('Ban Giám đốc'), true);
assert.equal(labourDepartments('MIG').some((name) => name.startsWith('Phó Tổng')), false);
assert.equal(labourDepartments('MIG').includes('Văn phòng – Nhân sự'), true);

const employee = (patch: Partial<ERPEmployee> = {}): ERPEmployee => ({
  id: 'emp-1',
  code: 'MIG-HR-1',
  fullName: 'Nguyễn Văn An',
  degree: 'Kỹ sư',
  position: 'Kỹ sư',
  department: 'Sản xuất',
  entity: 'MIG',
  phone: '0901000001',
  email: 'an.nv@example.test',
  joinDate: '01/01/2024',
  skills: [],
  status: 'ACTIVE',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...patch
});

const hrOf = (patch: Partial<ReturnType<typeof blankHr>> = {}) => ({ ...blankHr(employee(), 'hr-1'), ...patch });

assert.equal(isYmd('2026-02-28'), true);
assert.equal(isYmd('2026-02-29'), false);
assert.equal(isYmd('2024-02-29'), true);
assert.equal(daysBetween('2026-01-31', '2026-03-02'), 30);
assert.equal(daysBetween('2024-01-31', '2024-03-01'), 30);
assert.equal(daysBetween('2026-12-20', '2027-01-19'), 30);
assert.equal(daysBetween('2026-12-11', '2026-12-11'), 0);

const today = '2026-12-11';
const active = hrOf({
  contract1: { type: 'Xác định thời hạn', no: 'HD-1', signDate: '2024-01-01', expiryDate: '2026-12-11' }
});
const dueToday = assessContract(employee(), active, today);
assert.equal(dueToday.state, 'ACTIVE');
assert.equal(dueToday.days, 0);
assert.equal(dueToday.within30, true);
assert.equal(dueToday.within60, true);
assert.equal(dueToday.activeContract, true);
assert.equal(dueToday.statusLabel, 'Hết hạn hôm nay');

const in30 = assessContract(
  employee(),
  hrOf({ contract1: { type: 'Xác định thời hạn', no: 'HD-30', signDate: '2024-01-01', expiryDate: '2027-01-10' } }),
  today
);
assert.equal(in30.days, 30);
assert.equal(in30.within30, true);
assert.equal(in30.within60, LABOUR_BOOK_DEFAULTS.bucket60Includes30);

const in31 = assessContract(
  employee(),
  hrOf({ contract1: { type: 'Xác định thời hạn', no: 'HD-31', signDate: '2024-01-01', expiryDate: '2027-01-11' } }),
  today
);
assert.equal(in31.days, 31);
assert.equal(in31.within30, false);
assert.equal(in31.within60, true);

const in60 = assessContract(
  employee(),
  hrOf({ contract1: { type: 'Xác định thời hạn', no: 'HD-60', signDate: '2024-01-01', expiryDate: '2027-02-09' } }),
  today
);
assert.equal(in60.days, 60);
assert.equal(in60.within60, true);
assert.equal(in60.within30, false);

const in61 = assessContract(
  employee(),
  hrOf({ contract1: { type: 'Xác định thời hạn', no: 'HD-61', signDate: '2024-01-01', expiryDate: '2027-02-10' } }),
  today
);
assert.equal(in61.days, 61);
assert.equal(in61.within30, false);
assert.equal(in61.within60, false);
assert.equal(in61.activeContract, true);

const expired = assessContract(
  employee(),
  hrOf({ contract1: { type: 'Xác định thời hạn', no: 'HD-old', signDate: '2024-01-01', expiryDate: '2026-12-10' } }),
  today
);
assert.equal(expired.state, 'EXPIRED');
assert.equal(expired.days, -1);
assert.equal(expired.statusLabel, 'Đã hết hạn 1 ngày');
assert.equal(expired.within30, false);
assert.equal(expired.activeContract, false);

const indefinite = assessContract(
  employee(),
  hrOf({
    contract2: { type: 'Hợp đồng không xác định thời hạn', no: 'HD-2', signDate: '2026-01-01', expiryDate: '2026-12-01' },
    contract1: { type: 'Xác định thời hạn', no: 'HD-1', signDate: '2024-01-01', expiryDate: '2025-01-01' }
  }),
  today
);
assert.equal(indefinite.state, 'INDEFINITE');
assert.equal(indefinite.contractNo, 'HD-2');
assert.equal(indefinite.activeContract, true);
assert.equal(indefinite.expiryDate, '');
assert.equal(currentContract(hrOf({
  contract2: { type: '', no: 'HD-2', signDate: '', expiryDate: '' },
  probation: { no: 'TV', signDate: '2026-01-01', expiryDate: '2026-03-01' }
}))?.key, 'contract2');
assert.equal(currentContract(hrOf({
  contract3: { type: 'Hợp đồng xác định thời hạn 12 tháng', no: '', signDate: '', expiryDate: '' },
  contract1: { type: 'Xác định thời hạn', no: 'HD-1', signDate: '2024-01-01', expiryDate: '2025-06-01' }
}))?.key, 'contract1');

const missing = assessContract(
  employee(),
  hrOf({ probation: { no: 'TV-1', signDate: '2026-11-01', expiryDate: '' } }),
  today
);
assert.equal(missing.state, 'MISSING_DATE');
assert.equal(missing.activeContract, false);

const futureEnd = assessContract(
  employee(),
  hrOf({
    termination: { date: '2026-12-12', reason: 'Sắp nghỉ' },
    contract1: { type: 'Xác định thời hạn', no: 'HD', signDate: '2024-01-01', expiryDate: '2027-01-01' }
  }),
  today
);
assert.equal(futureEnd.state, 'ACTIVE');

const ended = assessContract(
  employee(),
  hrOf({
    termination: { date: '2026-12-11', reason: 'Nghỉ' },
    contract1: { type: 'Xác định thời hạn', no: 'HD', signDate: '2024-01-01', expiryDate: '2027-01-01' }
  }),
  today
);
assert.equal(ended.state, 'TERMINATED');

assert.equal(assessContract(employee(), blankHr(employee(), 'hr'), today).state, 'NONE');
assert.equal(inCalendarMonth('2026-02-28', '2026-02'), true);
assert.equal(inCalendarMonth('2026-03-01', '2026-02'), false);
assert.equal(inCalendarMonth('2027-01-10', '2027-01'), true);

const summary = summarizeAssessments([dueToday, in30, in31, expired, indefinite, missing, ended, assessContract(employee(), null, today)]);
assert.equal(summary.expired, 1);
assert.equal(summary.within30, 2);
assert.equal(summary.within60, 3);
assert.equal(summary.active, 4);

assert.equal(matchesExpiryStatus(missing, 'MISSING_DATE'), true);
assert.equal(matchesExpiryStatus(indefinite, 'ALL'), false);
assert.equal(matchesExpiryStatus(expired, 'ALL'), true);
const sorted = sortByNearestExpiry([in61, missing, expired]);
assert.deepEqual(sorted.map((row) => row.contractNo), ['HD-old', 'HD-61', 'TV-1']);

const annex = latestDatedRow([
  { no: 'PL-1', signDate: '2024-01-01', content: 'cũ' },
  { no: 'PL-2', signDate: '2026-05-01', content: 'mới' },
  { no: 'PL-0', signDate: '', content: 'không ngày' }
]);
assert.equal(annex?.no, 'PL-2');
assert.equal(latestDatedRow([{ no: 'PL-9', signDate: '', content: 'chỉ một' }])?.no, 'PL-9');

const multi = hrOf({
  annexes: [
    { no: 'PL-1', signDate: '2024-01-01', content: 'cũ' },
    { no: 'PL-9', signDate: '2026-06-01', content: 'phụ lục mới' }
  ],
  raises: [
    { amount: 1000, decision: 'QĐ-1' },
    { amount: 2000, decision: 'QĐ-2' },
    { amount: 3000, decision: 'QĐ-3' }
  ],
  baseSalary: 15000000,
  contract3: { type: 'Hợp đồng xác định thời hạn 12 tháng', no: 'HD-3', signDate: '2026-01-01', expiryDate: '2027-01-01' }
});
assert.equal(labourBookOccurrenceCount(multi), 3);
const cells = labourBookCells(1, employee({ qualification: 'Kỹ sư điện' }), coercePrivate(employee(), { cccdNo: '012345678901' }, ''), multi, 0);
const last = labourBookCells(3, employee(), null, multi, 2);
assert.equal(cells.length, 47);
assert.equal(cells[0], 1);
assert.equal(cells[column('cccdNo')], '012345678901');
assert.equal(cells[column('annexNo')], 'PL-1');
assert.equal(cells[column('annexContent')], 'cũ');
assert.equal(cells[column('baseSalary')], 15000000);
assert.equal(cells[column('raiseAmount')], 1000);
assert.equal(cells[column('contract3No')], 'HD-3');
assert.equal(last[column('annexNo')], '');
assert.equal(last[column('raiseDecision')], 'QĐ-3');
assert.equal(last[column('raiseAmount')], 3000);

const beforePriv = blankPrivate(employee(), '');
const afterPriv = { ...beforePriv, cccdNo: '012345678901', currentAddress: 'Hà Nội' };
const changes = selfEditChanges(employee(), employee({ phone: '0902000002' }), beforePriv, afterPriv);
assert.deepEqual(
  changes.map((change) => change.field),
  ['phone', 'currentAddress', 'cccdNo']
);
assert.equal(changes.find((change) => change.field === 'cccdNo')?.oldValue, '');
assert.equal(changes.find((change) => change.field === 'cccdNo')?.newValue, '012345678901');

assert.equal(personalFieldIssues(employee(), { ...beforePriv, cccdNo: '123' }).some((item) => item.includes('CCCD')), true);
assert.equal(personalFieldIssues(employee(), { ...beforePriv, cccdNo: '040189001186' }, today).some((item) => item.includes('CCCD')), false);
assert.equal(personalFieldIssues(employee(), { ...beforePriv, taxCode: '1234567890' }, today).length, 0);
assert.equal(personalFieldIssues(employee(), { ...beforePriv, taxCode: '040189001186' }, today).length, 0);
assert.equal(personalFieldIssues(employee(), { ...beforePriv, taxCode: '1234567890123' }, today).length, 0);
assert.equal(personalFieldIssues(employee(), { ...beforePriv, taxCode: '12345678901' }, today).some((item) => item.includes('thuế')), true);
assert.equal(personalFieldIssues(employee(), { ...beforePriv, taxCode: '12345678901234' }, today).some((item) => item.includes('thuế')), true);
assert.equal(personalFieldIssues(employee(), { ...beforePriv, dateOfBirth: '2026-12-12' }, '2026-12-11').some((item) => item.includes('tương lai')), true);
assert.equal(hrFieldIssues(hrOf({ annexes: Array.from({ length: 31 }, () => ({ no: 'PL', signDate: '', content: '' })) })).some((item) => item.includes('30')), true);
assert.equal(hrFieldIssues(hrOf({ insuranceStartMonth: '2026-13' })).some((item) => item.includes('bảo hiểm')), true);

assert.deepEqual(splitEmails('An@Example.TEST, khac@example.test'), ['an@example.test', 'khac@example.test']);
const suggestion = suggestAccountLink(employee({ email: 'An@Example.TEST' }), [
  { id: 'uid-an', fullName: 'Người khác', email: 'an@example.test', alternateEmails: [], title: '', phone: '', accountKind: 'STAFF', status: 'ACTIVE' }
]);
assert.equal(suggestion?.confidence, 'email');
assert.equal(suggestion?.user.id, 'uid-an');
const byName = suggestAccountLink(employee({ email: '', fullName: 'Nguyễn Văn An' }), [
  { id: 'uid-name', fullName: 'Nguyen Van An', email: 'khac@example.test', title: '', phone: '', accountKind: 'STAFF', status: 'ACTIVE' }
]);
assert.equal(byName?.confidence, 'name');
const sharedUsers = [
  { id: 'uid-an', fullName: 'Nguyễn Văn An', email: 'an@example.test', alternateEmails: [], title: '', phone: '', accountKind: 'STAFF' as const, status: 'ACTIVE' as const }
];
const sure = planSureLinks(
  [
    employee({ id: 'emp-a', email: 'an@example.test', profileId: '' }),
    employee({ id: 'emp-b', fullName: 'Trần Thị Bình', code: 'MIG-HR-2', email: 'an@example.test', profileId: '' })
  ],
  sharedUsers
);
assert.equal(sure.links.length, 1);
assert.equal(sure.links[0].employee.id, 'emp-a');
assert.deepEqual(sure.skippedNames, ['Trần Thị Bình']);

assert.equal(
  profileIdTaken(
    [employee({ profileId: 'uid-an' }), employee({ id: 'emp-2', profileId: 'uid-an', fullName: 'Trần B', code: 'MIG-HR-2' })],
    'uid-an',
    'emp-1'
  )?.code,
  'MIG-HR-2'
);

assert.equal(
  isRecentSelfEdit({ updatedAt: new Date().toISOString(), updatedByUid: 'uid-an', profileId: 'uid-an' }),
  true
);
assert.equal(
  isRecentSelfEdit({ updatedAt: new Date().toISOString(), updatedByUid: 'hr-1', profileId: 'uid-an' }),
  false
);
assert.equal(
  isRecentSelfEdit({ updatedAt: new Date().toISOString(), updatedByUid: 'auth-mail', profileId: 'worker-mail', selfLogId: 'ecl-mail-1' }),
  true
);
assert.equal(salaryListEntity({ role: 'SUPREME_ADMIN', entity: 'MIG' }), null);
assert.equal(salaryListEntity({ role: 'DEPT_HEAD', entity: 'ALL' }), null);
assert.equal(salaryListEntity({ role: 'DEPT_HEAD', entity: 'MIG' }), 'MIG');
assert.equal(salaryListEntity(null), 'MIG');

// Đo phần phát hành (bỏ dòng chỉ có ghi chú), giống scripts/slim-firestore-rules.py.
const rulesBytes = Buffer.byteLength(readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8').split('\n')
  .filter((line) => !line.trimStart().startsWith('//')).map((line) => line.trimEnd()).join('\n'), 'utf8');
assert.ok(rulesBytes < 251000, `firestore.rules phần phát hành ${rulesBytes} byte vượt 251000`);
assert.ok(vietnamToday().startsWith('20'));

console.log(`labourBook.test: OK (${rulesBytes} byte rules phát hành)`);
