import assert from 'node:assert/strict';
import { canPublishCmsPost, isPublishedCmsStatus } from './cmsAccess';

assert.equal(canPublishCmsPost(null), false);
assert.equal(canPublishCmsPost({ role: 'SUPREME_ADMIN', departmentCode: 'PHONG_KY_THUAT', status: 'ACTIVE' }), true);
assert.equal(canPublishCmsPost({ role: 'STAFF', departmentCode: 'BAN_TONG_GIAM_DOC', status: 'ACTIVE' }), true);
assert.equal(canPublishCmsPost({ role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH', status: 'ACTIVE' }), true);
// Hồ sơ cũ thiếu status được coi là đang hoạt động, giống máy chủ.
assert.equal(canPublishCmsPost({ role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }), true);

// Những người trước đây thấy nút Xuất bản nhưng máy chủ từ chối.
assert.equal(canPublishCmsPost({ role: 'DEPT_HEAD', departmentCode: 'KHOI_RD_CONG_NGHE', status: 'ACTIVE' }), false);
assert.equal(canPublishCmsPost({ role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', status: 'ACTIVE' }), false);
assert.equal(canPublishCmsPost({ role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH', status: 'LOCKED' }), false);
assert.equal(canPublishCmsPost({ role: 'SUPREME_ADMIN', accountKind: 'CUSTOMER' }), false);

assert.equal(isPublishedCmsStatus('Đã xuất bản'), true);
assert.equal(isPublishedCmsStatus('PUBLISHED'), true);
assert.equal(isPublishedCmsStatus('Chờ duyệt'), false);
assert.equal(isPublishedCmsStatus(undefined), false);

console.log('cmsAccess.test OK');
