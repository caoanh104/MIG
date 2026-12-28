import assert from 'node:assert/strict';
import { canReadEmployeeHrData, canWriteEmployeeHrData } from './hrAccess';
import {
  coerceHrFile,
  hrFileIssue,
  hrStoragePath,
  hrStoragePathOk,
} from './hrEmployeeFiles';

const hr = { role: 'STAFF' as const, departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const finance = { role: 'STAFF' as const, departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };
const sales = { role: 'STAFF' as const, departmentCode: 'PHONG_KINH_DOANH' as const, entity: 'MIG' as const, status: 'ACTIVE' as const };

assert.equal(canWriteEmployeeHrData(hr), true);
assert.equal(canReadEmployeeHrData(finance), true);
assert.equal(canWriteEmployeeHrData(finance), false);
assert.equal(canReadEmployeeHrData(sales), false);

assert.equal(hrFileIssue({ name: 'cccd.png', type: 'image/png', size: 1200 }), null);
assert.equal(hrFileIssue({ name: 'hd.docx', type: '', size: 1200 }), null);
assert.equal(hrFileIssue({ name: 'virus.exe', type: 'application/octet-stream', size: 1200 })?.includes('Chỉ nhận'), true);
assert.equal(hrFileIssue({ name: 'big.pdf', type: 'application/pdf', size: 10 * 1024 * 1024 + 1 })?.includes('10 MB'), true);

const path = hrStoragePath('MIG', 'emp-mig', 'hr-mig', 'file12345678');
assert.equal(hrStoragePathOk('MIG', 'emp-mig', path), true);
assert.equal(hrStoragePathOk('MVN', 'emp-mig', path), false);
assert.equal(hrStoragePathOk('MIG', 'emp-mig', 'mig-hr/MIG/emp-mig/../secret'), false);

const parsed = coerceHrFile({
  id: 'file12345678',
  employeeId: 'emp-mig',
  entity: 'MIG',
  kind: 'CCCD',
  name: 'cccd.png',
  storagePath: path,
  contentType: 'image/png',
  size: 1200,
  uploadedAt: '2026-12-28T00:00:00.000Z',
  uploadedByUid: 'hr-mig',
});
assert.equal(parsed?.kind, 'CCCD');
assert.equal(coerceHrFile({ ...parsed, storagePath: 'https://example.com/public.png' }), null);

console.log('hrEmployeeFiles.test.ts: ok');
