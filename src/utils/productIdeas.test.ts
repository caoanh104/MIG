import assert from 'node:assert/strict';
import { isPlainEcn } from './ecnKinds';
import {
  applyIdeaMove,
  checkIdeaMove,
  ideaDecision,
  ideaIntakeIssue,
  ideaStageLabel,
  ideaStageOf,
  ideaStats,
  missingIdeaFields,
  nextIdeaStage,
  type ProductIdea
} from './productIdeas';

const full: ProductIdea = {
  id: 'idea-1',
  code: 'YT-2026-000001',
  recordKind: 'PRODUCT_IDEA',
  title: 'Đèn cảm ứng tủ bếp',
  productCode: '',
  description: 'Thiếu sáng trong tủ, khó đi dây',
  status: 'DRAFT',
  entity: 'MIG',
  buyerGroup: 'Hộ gia đình',
  targetMarket: 'Mỹ – Amazon',
  source: 'Khảo sát Amazon',
  reason: 'Phù hợp năng lực SMT',
  requestedBy: 'Lan',
  requestedByUid: 'u-lan',
  receivedAt: '2026-11-09T00:00:00Z',
  stage: 'GHI_NHAN',
  screeningNote: '',
  // Hồ sơ giai đoạn I–III (utils/productIdeaPlan.ts) đã đủ.
  productLine: 'Nhóm 3: Smarthome – xuất khẩu, TMĐT quốc tế (đèn LED pin cảm ứng)',
  researchBrief: 'Có nên làm đèn tủ bếp cảm ứng cho Amazon US, giá 15–25 USD',
  researchConclusion: 'GO',
  researchBasis: '40 ASIN mẫu, nhóm từ khóa under-cabinet tăng',
  businessPlan: {
    targetCostVnd: 120000,
    proposedPriceVnd: 450000,
    channelMargins: [{ channel: 'Amazon US', marginPct: 22 }],
    volumeLow: 2000,
    volumeBase: 5000,
    volumeHigh: 9000,
    researchBudgetVnd: 80000000,
    channels: 'Amazon US (đang bán); Walmart Marketplace (đang đánh giá)'
  },
  history: [{ at: 't0', by: 'Lan', byUid: 'u-lan', from: '', to: 'DRAFT', comment: 'Ghi nhận ý tưởng' }],
  stageLog: [],
  updatedAt: 't0'
};
const at = (stage: ProductIdea['stage'], extra: Partial<ProductIdea> = {}): ProductIdea => ({ ...full, stage, ...extra });
const pending: ProductIdea = { ...full, stage: 'PHUONG_AN', status: 'PENDING_APPROVAL' };

// Tiếp nhận: không nhận ý tưởng thiếu nguồn hoặc chưa mô tả nhu cầu.
assert.equal(ideaIntakeIssue(full), null);
assert.match(ideaIntakeIssue({ ...full, source: ' ' }) || '', /nguồn/);
assert.match(ideaIntakeIssue({ ...full, description: '' }) || '', /vấn đề/);
assert.match(ideaIntakeIssue({ ...full, title: '' }) || '', /tên/);
assert.deepEqual(missingIdeaFields(full), []);
assert.deepEqual(missingIdeaFields({ ...full, buyerGroup: '', targetMarket: '' }), ['nhóm người mua', 'thị trường dự kiến']);

// Trạng thái hiển thị suy từ status + stage.
assert.equal(ideaStageOf(full), 'GHI_NHAN');
assert.equal(ideaStageOf(at('NGHIEN_CUU')), 'NGHIEN_CUU');
assert.equal(ideaStageOf(pending), 'CHO_QUYET_DINH');
assert.equal(ideaStageOf({ status: 'APPROVED' }), 'GO');
assert.equal(ideaStageOf({ status: 'REJECTED' }), 'BO_SUNG'); // bị từ chối từ hộp phê duyệt: coi là cần bổ sung
assert.equal(ideaStageOf({ status: 'REJECTED', outcome: 'DUNG' }), 'DUNG');
assert.equal(ideaStageOf({ status: 'DRAFT', stage: 'SANG_LOC', stopped: true }), 'DUNG');
assert.equal(ideaStageOf({ status: 'DRAFT' }), 'GHI_NHAN');
assert.equal(ideaStageLabel('GO'), 'Được duyệt (Go)');

// Luồng thường đi lần lượt.
assert.equal(nextIdeaStage('GHI_NHAN'), 'SANG_LOC');
assert.equal(nextIdeaStage('PHUONG_AN'), 'CHO_QUYET_DINH');
assert.equal(nextIdeaStage('CHO_QUYET_DINH'), null);
assert.equal(nextIdeaStage('BO_SUNG'), 'PHUONG_AN');
assert.equal(nextIdeaStage('GO'), null);
const staff = { canDecide: false };
const exec = { canDecide: true };
assert.deepEqual(checkIdeaMove(full, 'SANG_LOC', staff), { ok: true });
assert.equal(checkIdeaMove(full, 'NGHIEN_CUU', staff).ok, false); // nhảy cóc
assert.equal(checkIdeaMove(at('SANG_LOC'), 'NGHIEN_CUU', staff).ok, false); // chưa có kết luận sàng lọc
assert.equal(checkIdeaMove(at('SANG_LOC', { screeningNote: 'Cần xác minh nguồn pin' }), 'NGHIEN_CUU', staff).ok, true);
assert.equal(checkIdeaMove(at('PHUONG_AN', { targetMarket: '' }), 'CHO_QUYET_DINH', staff).ok, false); // thiếu trường
assert.equal(checkIdeaMove(at('PHUONG_AN'), 'CHO_QUYET_DINH', staff).ok, true);
// Giai đoạn I–III: thiếu ngành hàng / phạm vi nghiên cứu thì chưa nghiên cứu; kết luận nghiên cứu phải Go; thiếu phương án thì chưa trình.
const screenedOk = at("SANG_LOC", { screeningNote: "Đạt sơ bộ" });
assert.match(String((checkIdeaMove({ ...screenedOk, productLine: '' }, 'NGHIEN_CUU', staff) as { reason: string }).reason), /ngành hàng/);
assert.match(String((checkIdeaMove({ ...screenedOk, researchBrief: ' ' }, 'NGHIEN_CUU', staff) as { reason: string }).reason), /phạm vi nghiên cứu/);
assert.equal(checkIdeaMove(at('NGHIEN_CUU', { researchConclusion: 'BO_SUNG' }), 'PHUONG_AN', staff).ok, false);
assert.equal(checkIdeaMove(at('NGHIEN_CUU', { researchConclusion: 'DUNG' }), 'PHUONG_AN', staff).ok, false);
assert.equal(checkIdeaMove(at('NGHIEN_CUU', { researchBasis: '' }), 'PHUONG_AN', staff).ok, false);
assert.equal(checkIdeaMove(at('NGHIEN_CUU'), 'PHUONG_AN', staff).ok, true);
const noPrice = at('PHUONG_AN', { businessPlan: { ...full.businessPlan, proposedPriceVnd: null } });
assert.match(String((checkIdeaMove(noPrice, 'CHO_QUYET_DINH', staff) as { reason: string }).reason), /giá bán đề xuất/);
// Ý tưởng cũ chưa có hồ sơ I–III: vẫn ghi nhận, sàng lọc được nhưng không trình được.
const legacy = { ...full, productLine: undefined, researchBrief: undefined, researchConclusion: undefined, researchBasis: undefined, businessPlan: undefined };
assert.equal(checkIdeaMove({ ...legacy, stage: 'GHI_NHAN' }, 'SANG_LOC', staff).ok, true);
assert.equal(checkIdeaMove({ ...legacy, stage: 'PHUONG_AN' }, 'CHO_QUYET_DINH', staff).ok, false);

// Quyết định chủ trương: chỉ người có thẩm quyền, chỉ khi đang chờ quyết định.
assert.equal(checkIdeaMove(pending, 'GO', staff).ok, false);
assert.equal(checkIdeaMove(pending, 'GO', exec).ok, true);
assert.equal(checkIdeaMove(at('PHUONG_AN'), 'GO', exec).ok, false);
assert.equal(checkIdeaMove(pending, 'BO_SUNG', exec).ok, false); // thiếu nội dung bổ sung
assert.equal(checkIdeaMove(pending, 'BO_SUNG', { canDecide: true, comment: 'Bổ sung giá thành' }).ok, true);
assert.equal(checkIdeaMove(pending, 'DUNG', { canDecide: false, comment: 'x' }).ok, false);
assert.equal(checkIdeaMove(pending, 'DUNG', { canDecide: true, comment: 'Biên lợi nhuận thấp' }).ok, true);
// Dừng sớm được nhưng phải có lý do.
assert.equal(checkIdeaMove(at('SANG_LOC'), 'DUNG', staff).ok, false);
assert.equal(checkIdeaMove(at('SANG_LOC'), 'DUNG', { canDecide: false, comment: 'Không có nguồn cung' }).ok, true);
// Đã Go/Dừng thì khóa.
assert.equal(checkIdeaMove({ ...full, status: 'APPROVED' }, 'DUNG', { canDecide: true, comment: 'x' }).ok, false);
assert.equal(checkIdeaMove(at('SANG_LOC', { stopped: true }), 'NGHIEN_CUU', exec).ok, false);

// applyIdeaMove: bước làm việc không đổi status và không thêm history (rules cấm), chỉ ghi stageLog.
const who = { by: 'Lan', byUid: 'u-lan', at: '2026-11-19T01:00:00.000Z' };
const screened = applyIdeaMove(full, 'SANG_LOC', who);
assert.equal(screened.status, 'DRAFT');
assert.equal(screened.stage, 'SANG_LOC');
assert.equal(screened.history.length, 1);
assert.deepEqual(screened.stageLog.map((e) => [e.from, e.to]), [['GHI_NHAN', 'SANG_LOC']]);
// Trình quyết định: đổi status, thêm đúng một dòng history có to == status và byUid của người làm.
const submitted = applyIdeaMove(at('PHUONG_AN'), 'CHO_QUYET_DINH', who);
assert.equal(submitted.status, 'PENDING_APPROVAL');
assert.equal(submitted.history.length, 2);
assert.deepEqual([submitted.history[1].from, submitted.history[1].to, submitted.history[1].byUid], ['DRAFT', 'PENDING_APPROVAL', 'u-lan']);
// Go.
const boss = { by: 'TGĐ', byUid: 'u-tgd', at: '2026-11-19T02:00:00.000Z' };
const go = applyIdeaMove(submitted, 'GO', boss);
assert.equal(go.status, 'APPROVED');
assert.equal(go.history[go.history.length - 1].to, 'APPROVED');
assert.equal(go.approvedBy, 'TGĐ');
assert.equal(ideaStageOf(go), 'GO');
// Giữ nguyên các trường rules khóa sau khi duyệt.
assert.deepEqual([go.title, go.description, go.productCode], [submitted.title, submitted.description, submitted.productCode]);
// Yêu cầu bổ sung -> REJECTED kèm lý do; mở lại về nháp ở bước lập phương án; rồi trình lại.
const back = applyIdeaMove(submitted, 'BO_SUNG', { ...boss, comment: 'Bổ sung giá thành' });
assert.deepEqual([back.status, back.outcome, back.rejectReason], ['REJECTED', 'BO_SUNG', 'Bổ sung giá thành']);
assert.equal(ideaStageOf(back), 'BO_SUNG');
assert.equal(checkIdeaMove(back, 'PHUONG_AN', staff).ok, true);
const reopened = applyIdeaMove(back, 'PHUONG_AN', who);
assert.deepEqual([reopened.status, reopened.stage], ['DRAFT', 'PHUONG_AN']);
assert.equal(reopened.history[reopened.history.length - 1].to, 'DRAFT');
assert.equal(ideaStageOf(reopened), 'PHUONG_AN');
assert.equal(checkIdeaMove(reopened, 'CHO_QUYET_DINH', staff).ok, true);
// Dừng ở bước quyết định -> REJECTED + outcome DUNG; dừng sớm -> vẫn nháp, đánh dấu stopped.
const noGo = applyIdeaMove(submitted, 'DUNG', { ...boss, comment: 'Biên lợi nhuận thấp' });
assert.deepEqual([noGo.status, noGo.outcome, ideaStageOf(noGo)], ['REJECTED', 'DUNG', 'DUNG']);
const early = applyIdeaMove(at('SANG_LOC'), 'DUNG', { ...who, comment: 'Không có nguồn cung' });
assert.deepEqual([early.status, early.stopped, early.stopReason, early.history.length], ['DRAFT', true, 'Không có nguồn cung', 1]);
assert.equal(ideaStageOf(early), 'DUNG');
// Đang "cần bổ sung" mà quyết định dừng: không đổi status nên không thêm history.
const dropped = applyIdeaMove(back, 'DUNG', { ...who, comment: 'Không theo nữa' });
assert.deepEqual([dropped.status, dropped.outcome, dropped.history.length], ['REJECTED', 'DUNG', back.history.length]);

// Dòng quyết định: lấy từ history nên quyết định từ hộp phê duyệt (không ghi approvedBy) vẫn hiện đủ.
assert.equal(ideaDecision(submitted), null);
assert.equal(ideaDecision(go)?.by, 'TGĐ');
assert.deepEqual([ideaDecision(back)?.by, ideaDecision(back)?.note], ['TGĐ', 'Bổ sung giá thành']);
const viaInbox = {
  ...submitted,
  status: 'REJECTED' as const,
  rejectReason: 'Thiếu số liệu thị trường',
  history: [...submitted.history, { at: '2026-11-19T03:00:00.000Z', by: 'PTGĐ 2', byUid: 'u-p2', from: 'PENDING_APPROVAL', to: 'REJECTED', comment: 'Thiếu số liệu thị trường' }]
};
assert.deepEqual([ideaDecision(viaInbox)?.by, ideaDecision(viaInbox)?.note], ['PTGĐ 2', 'Thiếu số liệu thị trường']);
assert.equal(ideaStageOf(viaInbox), 'BO_SUNG');
// Mở lại sau khi bị trả: không còn dòng quyết định treo.
assert.equal(ideaDecision(reopened), null);

const now = new Date('2026-11-19T00:00:00Z');
const stats = ideaStats(
  [full, at('SANG_LOC', { receivedAt: '2026-11-17T00:00:00Z', reason: '' }), pending, go, noGo],
  now
);
assert.deepEqual(stats, {
  total: 5,
  complete: 4,
  waitingScreen: 2,
  oldestWaitingDays: 10,
  waitingDecision: 1,
  go: 1,
  stopped: 1
});

// Ý tưởng không lẫn vào danh sách ECN thường.
assert.equal(isPlainEcn(full), false);
assert.equal(isPlainEcn({ id: 'ecn-1', title: 'Đổi tụ' }), true);
assert.equal(isPlainEcn({ id: 'ecn-2', recordKind: '' }), true);
assert.equal(isPlainEcn(null), true);

console.log('productIdeas: OK');
