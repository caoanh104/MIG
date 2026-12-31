import assert from 'node:assert/strict';
import { DOC_DEPARTMENTS } from './docControl';
import { DEPARTMENT_LABELS } from './secondmentDept';
import { officeAssetVisibleDeptName } from './officeAssetDept';

assert.equal(officeAssetVisibleDeptName('PHONG_HANH_CHINH_NHAN_SU', 'Phòng hành chính nhân sự'), 'Văn phòng');
assert.equal(officeAssetVisibleDeptName('', 'Hành chính nhân sự'), 'Văn phòng');
assert.equal(officeAssetVisibleDeptName('', 'Văn phòng nhân sự'), 'Văn phòng');
assert.equal(officeAssetVisibleDeptName('', 'Văn phòng – Nhân sự'), 'Văn phòng');
assert.equal(officeAssetVisibleDeptName('', 'Phòng Hành Chính - Nhân Sự & Quản Lý Tài Sản'), 'Văn phòng');
assert.equal(officeAssetVisibleDeptName('PHONG_KINH_DOANH', 'Phòng kinh doanh'), 'Phòng kinh doanh');
assert.equal(
  DOC_DEPARTMENTS.find((item) => item.code === 'PHONG_HANH_CHINH_NHAN_SU')?.label,
  'Phòng hành chính nhân sự',
  'nhãn văn thư không đổi theo phiếu tài sản',
);
assert.equal(DEPARTMENT_LABELS.PHONG_HANH_CHINH_NHAN_SU, 'Hành chính – Nhân sự (Văn phòng)');

console.log('officeAssetDept.test.ts: ok');
