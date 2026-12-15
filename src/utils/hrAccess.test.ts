import assert from 'node:assert/strict';
import { canExportEmployeeHr, canReadEmployeeHrData, canWriteEmployeeHrData } from './hrAccess';

const hr = { role: 'STAFF' as const, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const finance = { role: 'STAFF' as const, departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const board = { role: 'DEPT_HEAD' as const, departmentCode: 'BAN_TONG_GIAM_DOC' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const admin = { role: 'SUPREME_ADMIN' as const, departmentCode: 'BAN_TONG_GIAM_DOC' as const, entity: 'ALL' as const, status: 'ACTIVE' as const };
const sales = { role: 'STAFF' as const, departmentCode: 'PHONG_KINH_DOANH' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const lockedHr = { ...hr, status: 'LOCKED' as const };

assert.equal(canReadEmployeeHrData(hr), true);
assert.equal(canWriteEmployeeHrData(hr), true);
assert.equal(canExportEmployeeHr(hr), true);
assert.equal(canReadEmployeeHrData(finance), true);
assert.equal(canWriteEmployeeHrData(finance), false);
assert.equal(canExportEmployeeHr(finance), false);
assert.equal(canReadEmployeeHrData(admin), true);
assert.equal(canWriteEmployeeHrData(admin), true);
assert.equal(canExportEmployeeHr(admin), true);
assert.equal(canReadEmployeeHrData(board), false);
assert.equal(canWriteEmployeeHrData(board), false);
assert.equal(canExportEmployeeHr(board), false);
assert.equal(canReadEmployeeHrData(sales), false);
assert.equal(canReadEmployeeHrData(lockedHr), false);
assert.equal(canExportEmployeeHr(lockedHr), false);

console.log('hrAccess.test: OK');
