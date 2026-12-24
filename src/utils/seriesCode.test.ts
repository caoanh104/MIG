import assert from 'node:assert/strict';
import { acceptanceCodeOwner, nextAcceptanceCode, nextSeriesCode, nextSeriesCodes, nextSeriesNumber } from './seriesCode';

// Chưa có mã nào: bắt đầu từ số sàn.
assert.equal(nextSeriesCode([], 'ACT-2026-', { floor: 101 }), 'ACT-2026-101');

// Cách cũ lấy số lượng bản ghi cộng 101: xóa ACT-2026-102 rồi lập mới thì ra lại ACT-2026-103 đang dùng.
const afterDelete = ['ACT-2026-101', 'ACT-2026-103'];
assert.equal(`ACT-2026-${afterDelete.length + 101}`, 'ACT-2026-103', 'cách cũ sinh mã trùng');
assert.equal(nextSeriesCode(afterDelete, 'ACT-2026-', { floor: 101 }), 'ACT-2026-104');

// Hai màn hình lập báo giá cộng lệch nhau (101 và 105) nên trước đây cấp trùng; nay cùng nối tiếp một dãy.
const quotes = ['BG-2026-105/MIG', 'BG-2026-102/MIG', 'BG-2026-140/MVN', 'BG-2025-900/MIG'];
assert.equal(nextSeriesCode(quotes, 'BG-2026-', { suffix: '/MIG', floor: 101 }), 'BG-2026-106/MIG');
assert.equal(nextSeriesCode(quotes, 'BG-2026-', { suffix: '/MVN', floor: 101 }), 'BG-2026-141/MVN');
assert.equal(nextSeriesCode(quotes, 'BG-2026-', { suffix: '/MSG', floor: 101 }), 'BG-2026-101/MSG');

// Cơ hội: mã lập ở danh bạ có số 0 đứng trước (OPP-2026-0105), mã lập từ hoạt động thì không. Cùng một dãy.
const leads = ['OPP-2026-0105', 'OPP-2026-104', 'OPP-2026-MIG321', 'OPP-RENEW-110', ' opp-2026-107 ', undefined, null, ''];
assert.equal(nextSeriesNumber(leads, 'OPP-2026-'), 108);
assert.equal(nextSeriesCode(leads, 'OPP-2026-', { floor: 101 }), 'OPP-2026-108');
assert.equal(nextSeriesCode(leads, 'OPP-RENEW-', { floor: 101 }), 'OPP-RENEW-111');

// Năm mới bắt đầu lại từ số sàn, không kéo số năm cũ sang.
assert.equal(nextSeriesCode(leads, 'OPP-2027-', { floor: 101 }), 'OPP-2027-101');

// Tiền tố có ký tự đặc biệt không làm hỏng phép so.
assert.equal(nextSeriesCode(['A.B+1', 'AxB+7'], 'A.B+'), 'A.B+2');

// Mã khách hàng: trước đây là 3 chữ số ngẫu nhiên, vài chục khách là dễ trùng.
const customers = ['KH-EVNNPC', 'KH-734', 'KH-1203', 'KH-VINFAST'];
assert.deepEqual(nextSeriesCodes(customers, 'KH-', 3, { floor: 101 }), ['KH-1204', 'KH-1205', 'KH-1206']);
assert.deepEqual(nextSeriesCodes([], 'KH-', 2, { floor: 101 }), ['KH-101', 'KH-102']);
assert.deepEqual(nextSeriesCodes(customers, 'KH-', 0), []);

// Biên bản nghiệm thu / bàn giao: đánh số theo pháp nhân và năm, trên mọi hợp đồng.
const now = new Date('2026-12-23T03:00:00.000Z');
const contracts = [
  { id: 'c1', code: '01/2026/HĐKT/MIG-A', acceptances: [{ id: 'a1', code: 'BBNT-01/2026/MIG' }, { id: 'a2', code: 'BBBG-01/2026/MIG' }] },
  { id: 'c2', code: '02/2026/HĐKT/MIG-B', acceptances: [{ id: 'a3', code: 'BBNT-02/2026/MIG' }, { id: 'a4', code: 'BBNT-01/2026/MIG-B2B' }] },
  { id: 'c3', code: '01/2026/HĐKT/MVN-C', acceptances: [{ id: 'a5', code: 'BBNT-09/2026/MVN' }] },
  { id: 'c4', code: 'cũ không có biên bản' }
];
// Cách cũ: hợp đồng thứ hai của MIG chưa có biên bản nào vẫn ra BBNT-01/2026/MIG, trùng hợp đồng thứ nhất.
assert.equal(nextAcceptanceCode('ACCEPTANCE', 'MIG', contracts, now), 'BBNT-03/2026/MIG');
assert.equal(nextAcceptanceCode('HANDOVER', 'MIG', contracts, now), 'BBBG-02/2026/MIG');
assert.equal(nextAcceptanceCode('ACCEPTANCE', 'MVN', contracts, now), 'BBNT-10/2026/MVN');
assert.equal(nextAcceptanceCode('HANDOVER', 'MSG', contracts, now), 'BBBG-01/2026/MSG');
assert.equal(nextAcceptanceCode('ACCEPTANCE', 'MIG', contracts, new Date('2027-01-01T03:00:00.000Z')), 'BBNT-01/2027/MIG');

assert.equal(acceptanceCodeOwner('BBNT-01/2026/MIG', '', contracts), '01/2026/HĐKT/MIG-A');
assert.equal(acceptanceCodeOwner(' bbnt-02/2026/mig ', '', contracts), '02/2026/HĐKT/MIG-B');
assert.equal(acceptanceCodeOwner('BBNT-01/2026/MIG', 'a1', contracts), null, 'chính biên bản đang sửa');
assert.equal(acceptanceCodeOwner('BBNT-03/2026/MIG', '', contracts), null);
assert.equal(acceptanceCodeOwner('  ', '', contracts), null);

console.log('seriesCode.test.ts: all assertions passed');
