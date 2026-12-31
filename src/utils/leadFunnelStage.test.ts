import assert from 'node:assert/strict';
import {
  clampLeadStageForQuoteGate,
  createLeadStageBlock,
  funnelDisplayStage,
  leadHasRealQuote,
  quoteBelongsToLead,
  quoteStageBlock
} from './leadFunnelStage';

const lead = { id: 'lead-097', customerId: 'cust-avic', stage: 'QUOTING' };
const linked = { id: 'qt-1', opportunityId: 'lead-097', customerId: 'cust-avic' };
const fromButton = { id: 'qt-from-lead-097', customerId: 'cust-avic' };
const legacy = { id: 'qt-old', customerId: 'cust-avic' };
const other = { id: 'qt-2', opportunityId: 'lead-other', customerId: 'cust-avic' };

assert.equal(quoteBelongsToLead(linked, lead), true);
assert.equal(quoteBelongsToLead(fromButton, lead), true);
assert.equal(quoteBelongsToLead(legacy, lead), true);
assert.equal(quoteBelongsToLead(other, lead), false);
assert.equal(leadHasRealQuote(lead, []), false);
assert.equal(leadHasRealQuote(lead, [linked]), true);

// Ảnh GY-0006: tạo cơ hội chọn giai đoạn 04, chưa có báo giá → không hiện cột đã gửi.
assert.equal(funnelDisplayStage(lead, []), 'SOLUTION');
assert.equal(funnelDisplayStage(lead, [linked]), 'QUOTING');
assert.equal(funnelDisplayStage({ ...lead, stage: 'SOLUTION' }, []), 'SOLUTION');
assert.equal(funnelDisplayStage({ ...lead, stage: 'NEGOTIATION' }, []), 'NEGOTIATION');
assert.equal(funnelDisplayStage({ ...lead, stage: 'WON' }, [legacy]), 'WON');

// Báo giá cũ cùng khách giữ cơ hội QUOTING trên cột đã gửi.
assert.equal(funnelDisplayStage(lead, [legacy]), 'QUOTING');
// Sổ báo giá chạm mức tải: không đẩy cơ hội QUOTING ra khỏi cột khi chưa thấy báo giá.
const capped = Array.from({ length: 500 }, (_, index) => ({ id: `qt-cap-${index}`, opportunityId: `other-${index}` }));
assert.equal(funnelDisplayStage(lead, capped), 'QUOTING');
assert.equal(quoteStageBlock({ ...lead, stage: 'SOLUTION' }, 'QUOTING', capped), '');

assert.match(quoteStageBlock({ ...lead, stage: 'SOLUTION' }, 'QUOTING', []), /Chưa có báo giá/);
assert.equal(quoteStageBlock({ ...lead, stage: 'SOLUTION' }, 'QUOTING', [linked]), '');
assert.equal(quoteStageBlock(lead, 'QUOTING', []), '');
assert.equal(quoteStageBlock({ ...lead, stage: 'NEW' }, 'SOLUTION', []), '');
// Báo giá cũ cùng khách: nhảy từ SOLUTION sang QUOTING hoặc NEGOTIATION vẫn được.
assert.equal(quoteStageBlock({ ...lead, stage: 'SOLUTION' }, 'QUOTING', [legacy]), '');
assert.equal(quoteStageBlock({ ...lead, stage: 'SOLUTION' }, 'NEGOTIATION', [legacy]), '');
assert.match(quoteStageBlock({ ...lead, stage: 'SOLUTION' }, 'NEGOTIATION', []), /Chưa có báo giá/);
assert.deepEqual(clampLeadStageForQuoteGate(null, 'NEGOTIATION', []), {
  stage: 'SOLUTION',
  held: 'Không tạo cơ hội thẳng ở bước báo giá, đàm phán hoặc thắng thầu. Lập báo giá sau khi đủ điều kiện.'
});
assert.deepEqual(clampLeadStageForQuoteGate({ ...lead, stage: 'SOLUTION' }, 'QUOTING', []), {
  stage: 'SOLUTION',
  held: 'Chưa có báo giá cho cơ hội này. Lập báo giá trước khi chuyển sang bước đã gửi báo giá hoặc đàm phán.'
});
assert.deepEqual(clampLeadStageForQuoteGate({ ...lead, stage: 'SOLUTION' }, 'QUOTING', [linked]), {
  stage: 'QUOTING',
  held: ''
});
assert.match(createLeadStageBlock('QUOTING'), /Không tạo cơ hội/);
assert.match(createLeadStageBlock('WON'), /Không tạo cơ hội/);
assert.equal(createLeadStageBlock('NEW'), '');

console.log('leadFunnelStage.test.ts: ok');
