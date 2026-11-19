import assert from 'node:assert/strict';
import { isPlainEcn } from './ecnKinds';
import {
  applyIdeaMove,
  checkIdeaMove,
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
