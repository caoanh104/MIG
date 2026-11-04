import assert from 'node:assert/strict';
import { approvalListEquals, auditLogListEquals, canConfirmCash, canDecideApprovalItem, financeDutyOf, isApprovalQueueReader, isSecurityLogReader, listEntityScope, loginLogListEquals, nextFinanceDuty } from './dutyRoles';

const clerk = {
  id: 'clerk',
  role: 'STAFF' as const,
  departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' as const,
  entity: 'MIG' as const,
  status: 'ACTIVE' as const
};
const chief = { ...clerk, id: 'chief', financeDuty: 'KE_TOAN_TRUONG' };
const bgd = {
  id: 'bgd',
  role: 'DEPT_HEAD' as const,
  departmentCode: 'BAN_TONG_GIAM_DOC' as const,
  entity: 'ALL' as const,
  status: 'ACTIVE' as const
};
const sales = {
  id: 'sales',
  role: 'STAFF' as const,
  departmentCode: 'PHONG_KINH_DOANH' as const,
  entity: 'MIG' as const,
  status: 'ACTIVE' as const
};

assert.equal(financeDutyOf(clerk), 'KE_TOAN_VIEN');
assert.equal(financeDutyOf(chief), 'KE_TOAN_TRUONG');
assert.equal(canConfirmCash(clerk), false);
assert.equal(canConfirmCash(clerk, true), true);
assert.equal(canConfirmCash(chief), true);
assert.equal(nextFinanceDuty(undefined, 'usr-vien', new Set()), 'KE_TOAN_VIEN');
assert.equal(nextFinanceDuty('KE_TOAN_TRUONG', 'usr-truong', new Set()), 'KE_TOAN_TRUONG');
assert.equal(nextFinanceDuty(undefined, 'usr-truong', new Set(['usr-truong'])), 'KE_TOAN_TRUONG');
assert.equal(canConfirmCash(bgd), true);
assert.equal(canConfirmCash({ ...chief, status: 'LOCKED' }), false);
assert.equal(listEntityScope(sales), 'MIG');
assert.equal(listEntityScope(bgd), null);
assert.equal(isSecurityLogReader(sales), false);
assert.equal(isSecurityLogReader({ ...sales, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' }), true);
assert.equal(isSecurityLogReader({ ...bgd, status: 'LOCKED' }), false);
assert.equal(isApprovalQueueReader(sales), false);
assert.equal(isApprovalQueueReader({ ...sales, role: 'DEPT_HEAD' }), true);
assert.deepEqual(auditLogListEquals(sales, 'uid-sales'), [{ field: 'actorUid', value: 'uid-sales' }]);
assert.deepEqual(loginLogListEquals(bgd, 'uid-bgd'), []);
assert.deepEqual(approvalListEquals(sales), [{ field: 'requesterUid', value: 'sales' }]);
assert.deepEqual(approvalListEquals({ ...clerk, entity: 'MVN' }), [{ field: 'entity', value: 'MVN' }]);
assert.equal(
  canDecideApprovalItem(chief, {
    sourceType: 'erp_finance_entries',
    moduleCode: '15_TAI_CHINH',
    requesterUid: 'clerk',
    status: 'Chờ phê duyệt'
  }),
  true
);
assert.equal(
  canDecideApprovalItem(clerk, {
    sourceType: 'erp_finance_entries',
    moduleCode: '15_TAI_CHINH',
    status: 'Chờ phê duyệt'
  }),
  false
);
assert.equal(
  canDecideApprovalItem(clerk, {
    sourceType: 'erp_finance_entries',
    moduleCode: '15_TAI_CHINH',
    status: 'Chờ phê duyệt'
  }, true),
  true
);
assert.equal(
  canDecideApprovalItem(chief, {
    sourceType: 'erp_finance_entries',
    requesterUid: 'chief',
    status: 'Chờ phê duyệt'
  }),
  false
);

console.log('dutyRoles.test.ts: all assertions passed');
