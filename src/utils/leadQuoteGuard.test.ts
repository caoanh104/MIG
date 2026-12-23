import assert from 'node:assert/strict';
import { leadQuoteBlock, leadQuoteId } from './leadQuoteGuard';

const lead = { id: 'lead-1', code: 'OPP-2026-101' };
const quotes = [
  { id: 'qt-from-lead-1', code: 'BG-2026-101/MIG', status: 'CONVERTED' },
  { id: 'qt-1766', code: 'BG-2026-102/MIG', status: 'PENDING_APPROVAL', opportunityId: 'lead-2' }
];
const find = (leadId: string) => quotes.find((item) => item.id === leadQuoteId(leadId));

assert.equal(leadQuoteId('lead-1'), 'qt-from-lead-1');
// Cơ hội đã có báo giá từ nút này (kể cả đã lên hợp đồng): không lập đè.
assert.match(leadQuoteBlock(lead, find('lead-1')), /^Cơ hội OPP-2026-101 đã có báo giá BG-2026-101\/MIG\./);
// Báo giá lập tay cho cơ hội khác không chặn.
assert.equal(leadQuoteBlock({ code: 'OPP-2026-102' }, find('lead-2')), '');
assert.equal(leadQuoteBlock(lead, null), '');
// Bản ghi cũ thiếu số vẫn ra câu đọc được.
assert.equal(
  leadQuoteBlock({}, {}),
  'Cơ hội đã có báo giá. Mở mục Báo giá để xem, sửa giá hoặc trình lại; không lập đè ở đây.'
);

console.log('leadQuoteGuard.test.ts: all assertions passed');
