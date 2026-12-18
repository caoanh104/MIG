import assert from 'node:assert/strict';
import { isPlainEcn } from './ecnKinds';
import { ideaStageOf, type ProductIdea } from './productIdeas';
import {
  DEFAULT_REVIEW_CRITERIA,
  REVIEW_ROUND_KIND,
  addIdeaToRound,
  applyCloseRound,
  applyDecision,
  applySubmitRound,
  criteriaIssue,
  decideIssue,
  eligibleIdeas,
  itemDecision,
  newReviewRound,
  nextQuarter,
  parseQuarter,
  quarterOf,
  quarterReminder,
  rankItems,
  removeIdeaFromRound,
  reviewRoundId,
  roundUndecided,
  setItemScore,
  setRoundCriteria,
  submitRoundIssue,
  weightedScore,
  type ReviewRound
} from './productReviewRounds';

// ---- Quý
assert.deepEqual(quarterOf(new Date(2027, 0, 5)), { year: 2027, q: 1, key: '2027-Q1', label: 'Q1/2027' });
assert.equal(quarterOf(new Date(2026, 11, 31)).key, '2026-Q4');
assert.equal(nextQuarter(quarterOf(new Date(2026, 11, 1))).key, '2027-Q1');
assert.equal(nextQuarter(quarterOf(new Date(2027, 4, 1))).key, '2027-Q3');
assert.equal(parseQuarter('2027-Q5'), null);
assert.equal(reviewRoundId('MIG', '2027-Q1'), 'prr-MIG-2027-Q1');

// ---- Tiêu chí mặc định đúng yêu cầu, cấu hình được
assert.deepEqual(DEFAULT_REVIEW_CRITERIA.map((c) => c.label), [
  'Nhu cầu thị trường',
  'Phù hợp năng lực MIG',
  'Lãi góp',
  'Rủi ro',
  'Phù hợp chiến lược'
]);
assert.equal(criteriaIssue(DEFAULT_REVIEW_CRITERIA), null);
assert.match(criteriaIssue([]) || '', /ít nhất/);
assert.match(criteriaIssue([{ id: 'a', label: 'A', weight: 0 }]) || '', /Trọng số/);
assert.match(criteriaIssue([{ id: 'a', label: 'A', weight: 1 }, { id: 'a', label: 'B', weight: 1 }]) || '', /trùng/);

// ---- Dữ liệu thử
const plan = {
  productLine: 'Nhóm 4: Các sản phẩm IoT khác',
  researchBrief: 'Phạm vi',
  researchConclusion: 'GO' as const,
  researchBasis: 'Căn cứ',
  businessPlan: {
    targetCostVnd: 100000,
    proposedPriceVnd: 300000,
    channelMargins: [{ channel: 'Đại lý', marginPct: 20 }],
    volumeLow: 100,
    volumeBase: 500,
    volumeHigh: 900,
    researchBudgetVnd: 0,
    channels: 'Đại lý trong nước'
  }
};
const idea = (id: string, extra: Partial<ProductIdea> = {}): ProductIdea => ({
  id,
  code: `YT-${id}`,
  recordKind: 'PRODUCT_IDEA',
  title: `Sản phẩm ${id}`,
  productCode: '',
  description: 'Vấn đề',
  status: 'DRAFT',
  entity: 'MIG',
  buyerGroup: 'B2B',
  targetMarket: 'Việt Nam',
  source: 'TT PTSP',
  reason: 'Lý do',
  requestedBy: 'An',
  requestedByUid: 'u-an',
  receivedAt: '2026-12-01T00:00:00Z',
  stage: 'PHUONG_AN',
  screeningNote: 'Đạt',
  history: [{ at: 't0', by: 'An', byUid: 'u-an', from: '', to: 'DRAFT', comment: '' }],
  stageLog: [],
  updatedAt: 't0',
  ...plan,
  ...extra
});
const a = idea('a');
const b = idea('b');
const early = idea('c', { stage: 'NGHIEN_CUU' });
const other = idea('d', { entity: 'MVN' });
const done = idea('e', { status: 'APPROVED' });
const ideas = [a, b, early, other, done];
const tt = { by: 'Trưởng TT', byUid: 'u-tt', at: '2027-01-10T00:00:00Z' };
const boss = { by: 'Tổng Giám đốc', byUid: 'u-tgd', at: '2027-01-20T00:00:00Z' };

let round = newReviewRound({ entity: 'MIG', quarterKey: '2027-Q1', ...tt });
assert.equal(round.id, 'prr-MIG-2027-Q1');
assert.equal(round.recordKind, REVIEW_ROUND_KIND);
assert.equal(round.status, 'DRAFT');
assert.equal(round.history.length, 1);
assert.equal(round.history[0].to, 'DRAFT'); // rules erp_ecn: tạo nháp, một dòng lịch sử
assert.equal(isPlainEcn(round), false); // không lọt vào danh sách ECN thường

// ---- Chọn ý tưởng: cùng pháp nhân, nháp đang mở, chưa ở đợt khác chưa chốt
assert.deepEqual(eligibleIdeas(ideas, [round], round).map((i) => i.id), ['a', 'b', 'c']);
const step = <T>(r: { ok: true; value: T } | { ok: false; reason: string }): T => {
  if (r.ok === false) throw new Error(r.reason);
  return r.value;
};
round = step(addIdeaToRound(round, a));
round = step(addIdeaToRound(round, b));
round = step(addIdeaToRound(round, early));
assert.equal(addIdeaToRound(round, a).ok, false);
assert.equal(addIdeaToRound(round, other).ok, false);
const otherRound = newReviewRound({ entity: 'MIG', quarterKey: '2027-Q2', ...tt });
assert.deepEqual(eligibleIdeas(ideas, [round, otherRound], otherRound).map((i) => i.id), []);

// ---- Chấm điểm và xếp hạng (thang 100)
assert.equal(setItemScore(round, 'a', 'market', 6).ok, false);
assert.equal(setItemScore(round, 'a', 'khong-co', 3).ok, false);
const scoreAll = (r: ReviewRound, id: string, s: number) =>
  r.criteria.reduce((acc, c) => step(setItemScore(acc, id, c.id, s)), r);
round = scoreAll(round, 'a', 3);
round = scoreAll(round, 'b', 5);
assert.equal(weightedScore(round.items[0], round.criteria), 60);
assert.equal(weightedScore(round.items[1], round.criteria), 100);
assert.equal(weightedScore(round.items[2], round.criteria), null);
let ranked = rankItems(round);
assert.deepEqual(ranked.map((r) => [r.ideaId, r.rank]), [['b', 1], ['a', 2], ['c', null]]);

// Chưa chấm đủ hoặc ý tưởng chưa tới bước phương án thì chưa trình được.
assert.match(submitRoundIssue(round, ideas) || '', /Chưa chấm đủ điểm: YT-c/);
round = scoreAll(round, 'c', 4);
assert.match(submitRoundIssue(round, ideas) || '', /YT-c: phải ở bước lập phương án/);
round = step(removeIdeaFromRound(round, 'c'));
// Thiếu phương án kinh doanh thì không trình được.
const noPlan = ideas.map((i) => (i.id === 'a' ? { ...i, businessPlan: { ...plan.businessPlan, targetCostVnd: null } } : i));
assert.match(submitRoundIssue(round, noPlan) || '', /YT-a: .*giá thành mục tiêu/);

// Đổi tiêu chí: điểm của tiêu chí bị bỏ cũng bỏ, xếp hạng tính lại.
const fewer = step(setRoundCriteria(round, [{ id: 'market', label: 'Nhu cầu thị trường', weight: 1 }]));
assert.deepEqual(Object.keys(fewer.items[0].scores), ['market']);
assert.equal(setRoundCriteria(round, []).ok, false);

// ---- Trình một lần cho cả đợt
assert.equal(submitRoundIssue(round, ideas), null);
const submitted = applySubmitRound(round, ideas, tt);
round = submitted.round;
assert.equal(round.status, 'PENDING_APPROVAL');
assert.equal(round.history.length, 2); // rules: đổi status thêm đúng một dòng
assert.equal(round.history[1].to, 'PENDING_APPROVAL');
assert.deepEqual(round.items.map((i) => i.ideaId), ['b', 'a']); // lưu theo hạng
assert.equal(submitted.ideas.length, 2);
for (const i of submitted.ideas) {
  assert.equal(i.status, 'PENDING_APPROVAL');
  assert.equal(i.reviewRoundId, round.id);
  assert.equal(i.history.length, 2);
  assert.equal(ideaStageOf(i), 'CHO_QUYET_DINH');
}
assert.equal(addIdeaToRound(round, early).ok, false); // đã trình thì khóa
assert.equal(setItemScore(round, 'a', 'market', 1).ok, false);
let live = ideas.map((i) => submitted.ideas.find((s) => s.id === i.id) || i);

// ---- Ban TGĐ quyết định từng sản phẩm; chỉ Ban TGĐ
const ideaB = live.find((i) => i.id === 'b')!;
assert.match(decideIssue(round, ideaB, 'GO', { canDecide: false }) || '', /Ban Tổng Giám đốc/);
assert.equal(decideIssue(round, early, 'GO', { canDecide: true }), 'Sản phẩm không thuộc đợt này.');
assert.match(decideIssue(round, ideaB, 'BO_SUNG', { canDecide: true }) || '', /bổ sung/);
assert.equal(decideIssue(round, ideaB, 'GO', { canDecide: true }), null);
const d1 = applyDecision(round, ideaB, 'GO', boss);
round = d1.round;
assert.equal(d1.idea.status, 'APPROVED');
assert.equal(d1.idea.history.length, 3);
assert.equal(round.history.length, 2); // ghi quyết định dòng không đổi status đợt
assert.equal(round.items.find((i) => i.ideaId === 'b')?.decision, 'GO');
live = live.map((i) => (i.id === 'b' ? d1.idea : i));
assert.equal(decideIssue(round, d1.idea, 'DUNG', { canDecide: true, comment: 'x' }), 'Sản phẩm này đã có quyết định.');

// Chưa quyết định đủ thì chưa chốt.
assert.equal(roundUndecided(round, live).length, 1);
assert.equal(applyCloseRound(round, live, boss).ok, false);

// Quyết định ở màn ý tưởng (ngoài đợt) vẫn được đợt nhận theo ý tưởng.
const ideaA = live.find((i) => i.id === 'a')!;
const stoppedA = { ...ideaA, status: 'REJECTED' as const, outcome: 'DUNG' as const, rejectReason: 'Không đủ lãi' };
live = live.map((i) => (i.id === 'a' ? stoppedA : i));
assert.equal(itemDecision(round, round.items.find((i) => i.ideaId === 'a')!, live), 'DUNG');

const closed = step(applyCloseRound(round, live, boss));
assert.equal(closed.status, 'APPROVED');
assert.equal(closed.history.length, 3);
assert.match(closed.history[2].comment, /Go 1, bổ sung 0, dừng 1/);
assert.deepEqual(closed.items.map((i) => i.decision), ['GO', 'DUNG']);
assert.equal(applyCloseRound(closed, live, boss).ok, false);
// Đợt đã chốt không giữ ý tưởng: lại chọn được cho đợt sau.
assert.ok(eligibleIdeas([idea('a')], [closed, otherRound], otherRound).some((i) => i.id === 'a'));

// ---- Nhắc khi sang quý mới mà chưa lập đợt
assert.match(quarterReminder([], 'MIG', new Date(2027, 0, 3)) || '', /Q1\/2027/);
assert.equal(quarterReminder([{ entity: 'MIG', quarter: '2027-Q1' }], 'MIG', new Date(2027, 1, 3)), null);
assert.match(quarterReminder([{ entity: 'MIG', quarter: '2027-Q1' }], 'MIG', new Date(2027, 3, 1)) || '', /Q2\/2027/);
assert.match(quarterReminder([{ entity: 'MVN', quarter: '2027-Q1' }], 'MIG', new Date(2027, 0, 3)) || '', /chưa lập/);

console.log('productReviewRounds: OK');
