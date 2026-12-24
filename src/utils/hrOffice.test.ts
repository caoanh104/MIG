import assert from 'node:assert/strict';
import {
  applyAssignment,
  buildHire,
  canSeePay,
  candidateIssue,
  cleanBody,
  decisionCode,
  decisionPrintHtml,
  gradeFromScore,
  hrStatusLabel,
  hrQueries,
  isHrManager,
  kpiExportRows,
  makeHrDoc,
  nextDecisionSeq,
  payAmount,
  payDocId,
  periodIssue,
  postedAssignment,
  recruitIssue,
  salaryEntities,
  salaryTextIssue,
  statusAfterApproval,
  weekRatePercent,
  weightIssue,
  weightedScore,
  type HrDoc
} from './hrOffice';

const kd = { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE', accountKind: 'STAFF' };
const head = { ...kd, role: 'DEPT_HEAD' };
const hc = { role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG', status: 'ACTIVE' };
const hcAll = { ...hc, role: 'DEPT_HEAD', entity: 'ALL' };
const board = { role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL', status: 'ACTIVE' };
const locked = { ...kd, status: 'LOCKED' };
const customer = { ...kd, accountKind: 'CUSTOMER' };

assert.equal(isHrManager(kd), false);
assert.equal(isHrManager(head), false);
assert.equal(isHrManager(hc), true);
assert.equal(isHrManager(board), true);
assert.equal(isHrManager(locked), false);
assert.equal(canSeePay(kd), false);
assert.equal(canSeePay(head), false);
assert.equal(canSeePay(hc), true);
const kt = { role: 'STAFF', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', entity: 'MIG', status: 'ACTIVE' };
assert.equal(isHrManager(kt), false);
assert.equal(canSeePay(kt), true);
assert.deepEqual(salaryEntities(kt), ['MIG']);
assert.deepEqual(salaryEntities(board), ['MIG', 'MVN', 'MSG']);
assert.equal(salaryTextIssue({ note: 'Lương 1500000' }), 'Không ghi số tiền vào nội dung. Mức lương chỉ lưu ở phiếu lương riêng.');
assert.equal(salaryTextIssue({ note: 'Điều chuyển theo nhu cầu' }), null);

const staffQueries = hrQueries(kd, 'uid-kd');
assert.equal(staffQueries.some((query) => query.equals.length === 1 && query.equals[0].field === 'entity'), false);
assert.ok(staffQueries.some((query) => query.equals.some((item) => item.field === 'owner' && item.value === 'uid-kd')));
assert.ok(staffQueries.some((query) => query.equals.some((item) => item.value === 'SET')));
assert.equal(staffQueries.some((query) => query.equals.some((item) => item.value === 'REV')), false);
assert.ok(staffQueries.some((query) => query.arrayContains?.field === 'viewers'));
assert.ok(staffQueries.some((query) => query.equals.some((item) => item.field === 'status' && item.value === 'I')));
assert.equal(hrQueries(kd, 'profile-1', 'auth-1').some((query) => query.equals.some((item) => item.field === 'body.subject')), false);
assert.ok(hrQueries(kt, 'uid-kt').some((query) => query.equals.some((item) => item.value === 'PAY') && query.equals.some((item) => item.value === 'MIG')));
assert.equal(hrQueries(kt, 'uid-kt').some((query) => query.kindIn?.includes('CAN')), false);
assert.equal(hrQueries(head, 'uid-head').some((query) => query.equals.some((item) => item.value === 'PAY' && query.equals.some((eq) => eq.field === 'entity'))), false);
assert.equal(hrQueries(head, 'uid-head').some((query) => query.equals.length === 1 && query.equals[0].field === 'entity'), false);

const hcEntities = hrQueries(hc, 'uid-hc').filter((query) => query.equals.length === 1).map((query) => query.equals[0]);
assert.deepEqual(hcEntities, [{ field: 'entity', value: 'MIG' }]);
const boardEntities = hrQueries(board, 'uid-board').filter((query) => query.equals.length === 1).map((query) => query.equals[0].value);
assert.deepEqual(boardEntities, ['MIG', 'MVN', 'MSG']);
assert.equal(hrQueries(hcAll, 'uid-hc').filter((query) => query.equals.length === 1).length, 3);
assert.deepEqual(hrQueries(customer, 'uid-kd'), []);
assert.deepEqual(hrQueries(locked, 'uid-kd'), []);

assert.equal(decisionCode('MIG', 2026, 3), 'QĐ-MIG-2026-003');
const existing = [
  makeHrDoc({ kind: 'DEC', entity: 'MIG', status: 'D', title: 'Một', by: 'hc', owner: 'e', body: { code: 'QĐ-MIG-2026-002', year: 2026, seq: 2 } }),
  makeHrDoc({ kind: 'DEC', entity: 'MVN', status: 'D', title: 'Hai', by: 'hc', owner: 'e', body: { code: 'QĐ-MVN-2026-009', year: 2026, seq: 9 } }),
  makeHrDoc({ kind: 'DEC', entity: 'MIG', status: 'D', title: 'Ba', by: 'hc', owner: 'e', body: { code: 'QĐ-MIG-2025-040', year: 2025, seq: 40 } })
];
assert.equal(nextDecisionSeq(existing, 'MIG', 2026), 3);
assert.equal(nextDecisionSeq(existing, 'MVN', 2026), 10);
assert.equal(nextDecisionSeq(existing, 'MSG', 2026), 1);

assert.equal(statusAfterApproval('DEC', true), 'I');
assert.equal(statusAfterApproval('DEC', false), 'X');
assert.equal(statusAfterApproval('REQ', true), 'A');
assert.equal(statusAfterApproval('REQ', false), 'X');
assert.equal(statusAfterApproval('REV', true), '');

assert.equal(recruitIssue('Kỹ sư', 1, 'Bổ sung định biên'), '');
assert.equal(recruitIssue('A', 0, 'Lý do'), 'Nhập vị trí cần tuyển.');
assert.ok(candidateIssue('Nguyễn Thử', '0900000001', 'javascript:alert(1)'));
assert.equal(candidateIssue('Nguyễn Thử', '0900000001', 'https://files.example.test/cv.pdf'), '');

const dirty = cleanBody('DEC', { decisionType: 'TANG_LUONG', amount: 1500000, salary: 9, title: 'QĐ', note: 'ok' });
assert.equal('amount' in dirty, false);
assert.equal('salary' in dirty, false);
assert.equal(dirty.decisionType, 'TANG_LUONG');
assert.deepEqual(cleanBody('PAY', { amount: 1500000, extra: 'no', subject: 'staff-1' }), { amount: 1500000, subject: 'staff-1' });

const candidate = makeHrDoc({
  kind: 'CAN',
  entity: 'MIG',
  status: 'N',
  title: 'Nguyễn Thử',
  owner: 'should-drop',
  viewers: ['iv-1', 'iv-1'],
  by: 'hc',
  body: { contact: '0900000001', amount: 1 }
});
assert.equal(candidate.owner, '');
assert.deepEqual(candidate.viewers, ['iv-1']);
assert.equal('amount' in candidate.body, false);
assert.equal(candidate.body.title, 'Nguyễn Thử');

const decision = makeHrDoc({
  kind: 'DEC',
  entity: 'MIG',
  status: 'I',
  title: 'Điều chuyển',
  owner: 'uid-nv',
  by: 'hc',
  note: 'Điều chuyển theo nhu cầu phòng',
  body: {
    code: 'QĐ-MIG-2026-003',
    seq: 3,
    year: 2026,
    decisionType: 'DIEU_CHUYEN',
    employeeName: 'Trần Mẫu',
    fromDept: 'Kinh doanh',
    toDept: 'Hành chính',
    fromTitle: 'Chuyên viên',
    toTitle: 'Chuyên viên nhân sự',
    effectiveDate: '2026-12-01',
    amount: 999
  }
});
assert.equal(postedAssignment({ ...decision, status: 'P' }), null);
assert.deepEqual(postedAssignment(decision), { department: 'Hành chính', position: 'Chuyên viên nhân sự' });
const employee = { id: 'emp-1', fullName: 'Trần Mẫu', department: 'Kinh doanh', position: 'Chuyên viên', email: 'mau@example.test' };
assert.deepEqual(applyAssignment(employee, decision), { ...employee, department: 'Hành chính', position: 'Chuyên viên nhân sự' });
assert.equal(applyAssignment(employee, { ...decision, body: { ...decision.body, decisionType: 'KHEN_THUONG' } }), null);

const printed = decisionPrintHtml(decision, null);
assert.equal(printed.includes('999'), false);
assert.equal(printed.includes('Trần Mẫu'), true);
assert.equal(printed.includes('<script>'), false);
const withPay = decisionPrintHtml({ ...decision, body: { ...decision.body, decisionType: 'TANG_LUONG' } }, 1500000);
assert.equal(withPay.includes('1.500.000'), true);
const hiddenPay = decisionPrintHtml({ ...decision, body: { ...decision.body, decisionType: 'TANG_LUONG', amount: 1500000 } }, null);
assert.equal(hiddenPay.includes('1.500.000'), false);
assert.equal(hiddenPay.includes('1500000'), false);

const pay = makeHrDoc({
  id: payDocId(decision.id),
  kind: 'PAY',
  entity: 'MIG',
  status: 'D',
  ref: decision.id,
  by: 'hc',
  body: { amount: 1500000, subject: 'uid-nv' }
});
assert.equal(pay.owner, '');
assert.equal(pay.ref, decision.id);
assert.equal(pay.status, 'D');
assert.deepEqual(pay.body, { amount: 1500000, subject: 'uid-nv' });
assert.equal(payAmount([pay], decision.id), 1500000);
assert.equal(payAmount([pay], 'other'), null);

const hire = buildHire({
  fullName: 'Nguyễn Thử',
  degree: 'Kỹ sư',
  position: 'Kỹ sư thử nghiệm',
  department: 'Khối R&D',
  phone: '0900000001',
  email: 'thu@example.test',
  entity: 'MVN',
  existingCount: 3,
  requesterName: 'HC Mẫu',
  requesterUid: 'uid-hc',
  deptName: 'Hành chính nhân sự',
  now: 1_700_000_000_000
});
assert.equal(hire.employee.status, 'PENDING_APPROVAL');
assert.equal(hire.employee.entity, 'MVN');
assert.equal(hire.approval.sourceType, 'erp_employees');
assert.equal(hire.approval.moduleCode, '16_NHAN_SU');
assert.equal(hire.approval.sourceId, hire.employee.id);
assert.equal(hire.approval.status, 'Chờ phê duyệt');

const criteria = [
  { id: 'a', name: 'Tiến độ', weight: 60, target: 'Đúng hạn' },
  { id: 'b', name: 'Chất lượng', weight: 40, target: 'Không lỗi lặp' }
];
assert.equal(weightIssue(criteria), '');
assert.equal(weightIssue([{ ...criteria[0], weight: 50 }, criteria[1]]), 'Tổng trọng số phải bằng 100 (đang là 90).');
assert.equal(weightedScore(criteria, [{ id: 'a', score: 80 }, { id: 'b', score: 50 }]), 68);
assert.equal(weightedScore(criteria, [{ id: 'a', score: 80 }]), null);
assert.equal(gradeFromScore(92), 'Xuất sắc');
assert.equal(gradeFromScore(75), 'Tốt');
assert.equal(gradeFromScore(60), 'Hoàn thành');
assert.equal(gradeFromScore(59), 'Chưa hoàn thành');
assert.equal(periodIssue('MONTH', '2026-12'), '');
assert.equal(periodIssue('QUARTER', '2026-Q4'), '');
assert.equal(periodIssue('YEAR', '2026'), '');
assert.ok(periodIssue('MONTH', '2026-Q4'));
assert.equal(weekRatePercent([1, 0.5, null]), 75);
assert.equal(hrStatusLabel('REV', 'H'), 'HC-NS đã xếp loại');
assert.equal(hrStatusLabel('CAN', 'H'), 'Nhận việc');

const review = makeHrDoc({
  kind: 'REV',
  entity: 'MIG',
  status: 'H',
  title: 'Trần Mẫu',
  dept: 'PHONG_KINH_DOANH',
  owner: 'uid-nv',
  by: 'uid-nv',
  body: {
    employeeName: 'Trần Mẫu',
    deptName: 'Kinh doanh',
    periodKey: '2026-12',
    setId: 'set-1',
    s: [{ id: 'a', score: 80 }, { id: 'b', score: 50 }],
    m: [{ id: 'a', score: 100 }, { id: 'b', score: 100 }],
    g: 'Hoàn thành',
    hn: 'Giữ nhịp',
    weekRate: 75,
    amount: 1500000
  }
});
const setDoc: HrDoc = makeHrDoc({
  id: 'set-1',
  kind: 'SET',
  entity: 'MIG',
  status: 'Y',
  title: 'KPI kinh doanh',
  dept: 'PHONG_KINH_DOANH',
  owner: 'uid-hc',
  by: 'uid-hc',
  body: { criteria }
});
const sheet = kpiExportRows([review], [setDoc]);
assert.deepEqual(sheet[0], ['Nhân sự', 'Phòng', 'Kỳ', 'Tự đánh giá', 'Quản lý đánh giá', 'Tỷ lệ tuần (%)', 'Xếp loại', 'Nhận xét HC-NS']);
assert.equal(sheet[0].some((cell) => String(cell).toLowerCase().includes('lương')), false);
assert.equal(sheet[1][3], 68);
assert.equal(sheet[1][4], 100);
assert.equal(sheet[1].includes(1500000), false);
assert.equal(Object.keys(review).includes('title'), false);

console.log('hrOffice.test.ts: all assertions passed');

// Kế toán có truy vấn quyết định có lương đã ban hành; nhân viên thường và HC-NS (đã đọc cả pháp nhân) thì không cần.
assert.ok(hrQueries(kt, 'uid-kt').some((query) => ['DEC', 'I', true].every((value) => query.equals.some((item) => item.value === value))));
assert.equal(hrQueries(kd, 'uid-kd').some((query) => query.equals.some((item) => item.field === 'body.hasPay')), false);
