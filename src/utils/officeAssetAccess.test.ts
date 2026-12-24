import assert from 'node:assert/strict';
import { officeAssetExtraSubsystems } from './officeAssetAccess';

// Nhân sự Kinh doanh đang hoạt động được mở Mục 17.
assert.deepEqual(officeAssetExtraSubsystems({ departmentCode: 'PHONG_KINH_DOANH', accountKind: 'STAFF', status: 'ACTIVE' }), ['17_TAI_SAN']);
assert.deepEqual(officeAssetExtraSubsystems({ departmentCode: 'PHONG_KINH_DOANH' }), ['17_TAI_SAN']);
// Phòng khác, khách hoặc tài khoản bị khóa thì không.
assert.deepEqual(officeAssetExtraSubsystems({ departmentCode: 'PHONG_MUA_HANG_KHO' }), []);
assert.deepEqual(officeAssetExtraSubsystems({ departmentCode: 'PHONG_KINH_DOANH', accountKind: 'CUSTOMER' }), []);
assert.deepEqual(officeAssetExtraSubsystems({ departmentCode: 'PHONG_KINH_DOANH', status: 'LOCKED' }), []);
assert.deepEqual(officeAssetExtraSubsystems(null), []);
console.log('officeAssetAccess: ok');
