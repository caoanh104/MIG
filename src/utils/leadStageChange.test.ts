import assert from 'node:assert/strict';
import type { ERPLead } from '../types/erp';
import { leadForReport, pipelineTotals, suggestedReportStage, withLeadStage } from './leadStageChange';

const lead = { id: 'l1', code: 'OPP-1', customerId: 'k1', stage: 'SOLUTION', probability: 60, estimatedValue: 1_000_000_000 } as ERPLead;
const now = new Date('2027-01-02T03:00:00Z');

// Đổi sang thất bại: dự báo về 0, có một dòng lịch sử.
const lost = withLeadStage(lead, 'LOST', 'KD', 'Khách chọn bên khác', now);
assert.equal(lost.probability, 0);
assert.equal(lost.stageHistory?.length, 1);
assert.equal(lost.stageHistory?.[0].fromStage, 'SOLUTION');
assert.deepEqual(pipelineTotals([lost]), { value: 0, weighted: 0 });
// Bản cũ đã thất bại nhưng còn xác suất 60.
assert.deepEqual(pipelineTotals([{ ...lead, stage: 'LOST' }]), { value: 0, weighted: 0 });
// Cơ hội mới chưa ghi xác suất: 20% như trên thẻ, không phải 60%.
assert.deepEqual(pipelineTotals([{ stage: 'NEW', estimatedValue: 1_000_000_000 }]), { value: 1_000_000_000, weighted: 200_000_000 });
assert.deepEqual(pipelineTotals([{ stage: 'WON', probability: 60, estimatedValue: 100 }, { stage: 'QUOTING', probability: 75, estimatedValue: 200 }]), { value: 300, weighted: 250 });

// Số ngày ở bước trước tính từ lịch sử.
const again = withLeadStage({ ...lost, stage: 'SOLUTION' }, 'QUOTING', 'KD', '', new Date('2027-01-12T03:00:00Z'));
assert.equal(again.stageHistory?.[1].durationDays, 10);
assert.equal(again.probability, 75);
assert.equal(withLeadStage(lead, 'SOLUTION', 'KD', ''), lead, 'không đổi bước thì không ghi lịch sử');
assert.equal(withLeadStage(lead, 'ON_HOLD', 'KD', '', now).probability, 60);

// Báo cáo hoạt động không kéo cơ hội đã thắng về đàm phán.
const won = { ...lead, id: 'w', stage: 'WON' as const };
assert.equal(leadForReport([won, lead], { customerId: 'k1' })?.id, 'l1');
assert.equal(leadForReport([won], { customerId: 'k1' }), undefined);
assert.equal(leadForReport([won], { opportunityId: 'w', customerId: 'k1' })?.id, 'w');
assert.equal(leadForReport([{ ...lead, customerId: '' }], { customerId: '' }), undefined, 'khách điền tay không có mã');
assert.equal(suggestedReportStage(won), 'WON');
assert.equal(suggestedReportStage({ stage: 'NEGOTIATION' }), 'NEGOTIATION');
assert.equal(suggestedReportStage({ stage: 'QUOTING' }), 'NEGOTIATION');
assert.equal(suggestedReportStage(undefined), 'SOLUTION');

console.log('leadStageChange.test.ts: ok');
