import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  employeeProfileRows,
  employeeStatusLabel,
  hrEmployeeIdFromApproval,
  isHrEmployeeApproval
} from './hrEmployeeProfile';

assert.equal(
  isHrEmployeeApproval({
    id: 'apr-hr-emp-1796111965462',
    sourceType: 'erp_employees',
    moduleCode: '16_NHAN_SU'
  }),
  true
);
assert.equal(isHrEmployeeApproval({ id: 'apr-hr-emp-1' }), true);
assert.equal(isHrEmployeeApproval({ id: 'apr-other', sourceType: 'erp_employees' }), true);
assert.equal(isHrEmployeeApproval({ id: 'apr-other', moduleCode: '16_NHAN_SU' }), true);
assert.equal(isHrEmployeeApproval({ id: 'apr-quote-1', sourceType: 'erp_quotes', moduleCode: '05_BAO_GIA_HOP_DONG' }), false);

assert.equal(
  hrEmployeeIdFromApproval({
    id: 'apr-hr-emp-1796111965462',
    sourceType: 'erp_employees',
    sourceId: 'emp-1796111965462'
  }),
  'emp-1796111965462'
);
assert.equal(hrEmployeeIdFromApproval({ id: 'apr-hr-emp-1796111965462' }), 'emp-1796111965462');
assert.equal(hrEmployeeIdFromApproval({ id: 'apr-other', sourceType: 'erp_quotes', sourceId: 'quo-1' }), '');

assert.equal(employeeStatusLabel('PENDING_APPROVAL'), 'Chờ duyệt');
assert.equal(employeeStatusLabel('ACTIVE'), 'Đang làm');
assert.equal(employeeStatusLabel('REJECTED'), 'Từ chối');
assert.equal(employeeStatusLabel('ON_LEAVE'), 'Nghỉ phép');

const rows = employeeProfileRows({
  id: 'emp-1796111965462',
  code: 'MIG-HR-110',
  fullName: 'Phan Thị Bảy',
  degree: 'Cử nhân',
  position: 'Chuyên viên nhân sự',
  department: 'Văn phòng – Nhân sự',
  entity: 'MIG',
  phone: '0901000000',
  email: 'bay.pt@mig.com.vn',
  joinDate: '1/12/2026',
  skills: ['Hành chính', 'ISO 9001:2015'],
  status: 'PENDING_APPROVAL',
  updatedAt: '2026-12-01T02:00:00.000Z',
  baseSalary: 0
});

const valueOf = (label: string) => rows.find((row) => row.label === label)?.value;
assert.equal(valueOf('Họ tên'), 'Phan Thị Bảy');
assert.equal(valueOf('Mã nhân sự'), 'MIG-HR-110');
assert.equal(valueOf('Học vị'), 'Cử nhân');
assert.equal(valueOf('Chức danh'), 'Chuyên viên nhân sự');
assert.equal(valueOf('Phòng ban'), 'Văn phòng – Nhân sự');
assert.equal(valueOf('Pháp nhân'), 'MIG');
assert.equal(valueOf('Điện thoại'), '0901000000');
assert.equal(valueOf('Email'), 'bay.pt@mig.com.vn');
assert.equal(valueOf('Ngày vào làm'), '1/12/2026');
assert.equal(valueOf('Trạng thái'), 'Chờ duyệt');
assert.equal(valueOf('Chuyên môn'), 'Hành chính, ISO 9001:2015');
assert.equal(rows.some((row) => row.value === '0' || row.label.toLowerCase().includes('lương')), false);
assert.equal(rows.some((row) => row.value.includes('erp_employees') || row.value.includes('16_NHAN_SU')), false);

const sparse = employeeProfileRows({ fullName: 'Chỉ có tên', phone: '   ' });
assert.deepEqual(sparse.map((row) => row.label), ['Họ tên']);

const dashboard = readFileSync(new URL('../components/admin/AdminDashboard.tsx', import.meta.url), 'utf8');
assert.ok(dashboard.includes('Xem hồ sơ'));
assert.ok(dashboard.includes('HrEmployeeProfileDialog'));
assert.ok(dashboard.includes("decideApproval(ap.id, 'Đã phê duyệt')"));

const hr = readFileSync(new URL('../components/erp/ProjectHRManager.tsx', import.meta.url), 'utf8');
assert.ok(hr.includes('employeeStatusLabel'));
assert.ok(hr.includes("status: 'PENDING_APPROVAL'"));
assert.ok(!hr.includes('SalesLifecycleManager'));

console.log('hrEmployeeProfile.test: OK');
