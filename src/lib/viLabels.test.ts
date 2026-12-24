import assert from 'node:assert/strict';
import { viLabel } from './viLabels';
import { normalizeViDueDate, paymentRequestIssues } from '../utils/paymentRequestForm';
import { serialInSpec, findSerialOwner } from '../utils/serialOwner';

assert.equal(viLabel('WON'), 'Đã thắng');
assert.equal(viLabel('PUBLISHED'), 'Đã xuất bản');
assert.equal(viLabel('IN_PROGRESS'), 'Đang thực hiện');
assert.equal(viLabel('Đã xuất bản'), 'Đã xuất bản');
assert.equal(viLabel('MIG'), 'MIG');
assert.equal(viLabel('TRIAL'), 'Thử nghiệm');
assert.equal(viLabel('RELEASED'), 'Ban hành');
assert.equal(viLabel('OBSOLETE'), 'Hết hiệu lực');
assert.equal(viLabel('NO_REVISION'), 'Chưa có phiên bản');
assert.equal(viLabel('PENDING_EFFECTIVE'), 'Chờ hiệu lực');
assert.equal(viLabel('CONTROLLED'), 'Tài liệu kiểm soát');
assert.equal(viLabel('RECORD'), 'Hồ sơ/biên bản');
assert.equal(viLabel('LIVING'), 'Danh mục dữ liệu sống');
assert.equal(viLabel('REPORT'), 'Báo cáo theo kỳ');
assert.equal(viLabel('DRAFT'), 'Nháp');
// Loại phiếu chăm sóc ở KD09 và cách đăng nhập trong nhật ký không còn hiện mã.
assert.equal(viLabel('RENEWAL_ALERT'), 'Nhắc tái ký');
assert.equal(viLabel('UPSELL_CROSS_SELL'), 'Đề xuất bán thêm');
assert.equal(viLabel('CSAT_SURVEY'), 'Khảo sát hài lòng');
assert.equal(viLabel('PERIODIC_CARE'), 'Chăm sóc định kỳ');
assert.equal(viLabel('COMPLAINT'), 'Xử lý khiếu nại');
assert.equal(viLabel('Firebase Auth (Google OAuth 2.0)'), 'Tài khoản Google');
assert.equal(viLabel('Firebase Auth (Email & Password)'), 'Email và mật khẩu');
assert.equal(viLabel('Admin Role Switch Inspection'), 'Quản trị xem thử quyền');

assert.equal(normalizeViDueDate('15/11/2026'), '15/11/2026');
assert.equal(normalizeViDueDate('5.11.2026'), '05/11/2026');
assert.equal(normalizeViDueDate('2026-11-15'), '15/11/2026');
assert.equal(normalizeViDueDate('tháng 11'), '');
assert.equal(
  paymentRequestIssues({ contractId: 'ct', amount: 10, milestone: 'Đợt 1', dueDate: '15-11-2026' }),
  null
);

assert.equal(serialInSpec('DX1-2611-0212', 'DX1-2611-0001 → DX1-2611-0300'), true);
assert.equal(serialInSpec('DX1-2611-212', 'DX1-2611-0001 → DX1-2611-0300'), false);

const owner = findSerialOwner('MIG-1', {
  contracts: [
    {
      id: 'ct',
      code: 'HD',
      partnerName: 'Hoàng Long',
      entity: 'MIG',
      acceptances: [{ date: '01/01/2026', items: [{ name: 'Máy', serialRange: 'MIG-1' }] }]
    }
  ],
  today: new Date(2026, 5, 1)
});
assert.equal(owner?.warrantyMonthsAssumed, true);
assert.equal(owner?.warrantyExpireDate, '01/01/2027');
assert.equal(owner?.warrantyActive, true);

const assetWithStart = findSerialOwner('AST-1', {
  assets: [{ serialNumber: 'AST-1', name: 'Máy đo', purchaseDate: '01/06/2026', holderName: 'Lab' }],
  today: new Date(2026, 7, 1)
});
assert.equal(assetWithStart?.warrantyMonthsAssumed, true);
assert.equal(assetWithStart?.warrantyExpireDate, '01/06/2027');
assert.equal(assetWithStart?.warrantyKnown, true);
assert.equal(assetWithStart?.warrantyActive, true);

const assetUndated = findSerialOwner('AST-2', {
  assets: [{ serialNumber: 'AST-2', name: 'Máy đo' }],
  today: new Date(2026, 7, 1)
});
assert.equal(assetUndated?.warrantyMonthsAssumed, false);
assert.equal(assetUndated?.warrantyExpireDate, '');
assert.equal(assetUndated?.warrantyKnown, false);

console.log('viLabels.test.ts: all assertions passed');
