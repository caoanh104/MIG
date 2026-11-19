import assert from 'node:assert/strict';
import {
  checkIdeaMove,
  ideaIntakeIssue,
  ideaStageLabel,
  ideaStageOf,
  ideaStats,
  isProductIdeaRecord,
  missingIdeaFields,
  nextIdeaStage,
  tasksWithoutIdeas,
  type ProductIdea
} from './productIdeas';

const full: Partial<ProductIdea> = {
  name: 'Đèn cảm ứng tủ bếp',
  customerProblem: 'Thiếu sáng trong tủ, khó đi dây',
  buyerGroup: 'Hộ gia đình',
  targetMarket: 'Mỹ – Amazon',
  source: 'Khảo sát Amazon',
  reason: 'Phù hợp năng lực SMT',
  stage: 'GHI_NHAN',
  screeningNote: ''
};

// Tiếp nhận: không nhận ý tưởng thiếu nguồn hoặc chưa mô tả nhu cầu.
assert.equal(ideaIntakeIssue(full), null);
assert.match(ideaIntakeIssue({ ...full, source: ' ' }) || '', /nguồn/);
assert.match(ideaIntakeIssue({ ...full, customerProblem: '' }) || '', /vấn đề/);
assert.match(ideaIntakeIssue({ ...full, name: '' }) || '', /tên/);
assert.deepEqual(missingIdeaFields(full), []);
assert.deepEqual(missingIdeaFields({ ...full, buyerGroup: '', targetMarket: '' }), ['nhóm người mua', 'thị trường dự kiến']);

// Luồng thường đi lần lượt.
assert.equal(nextIdeaStage('GHI_NHAN'), 'SANG_LOC');
assert.equal(nextIdeaStage('PHUONG_AN'), 'CHO_QUYET_DINH');
assert.equal(nextIdeaStage('CHO_QUYET_DINH'), null);
assert.equal(nextIdeaStage('BO_SUNG'), 'CHO_QUYET_DINH');
assert.equal(nextIdeaStage('GO'), null);
const staff = { canDecide: false };
const exec = { canDecide: true };
assert.deepEqual(checkIdeaMove(full, 'SANG_LOC', staff), { ok: true });
assert.equal(checkIdeaMove(full, 'NGHIEN_CUU', staff).ok, false); // nhảy cóc
// Qua sàng lọc phải có kết luận.
assert.equal(checkIdeaMove({ ...full, stage: 'SANG_LOC' }, 'NGHIEN_CUU', staff).ok, false);
assert.equal(checkIdeaMove({ ...full, stage: 'SANG_LOC', screeningNote: 'Cần xác minh nguồn pin' }, 'NGHIEN_CUU', staff).ok, true);
// Trình quyết định phải đủ 6 trường.
assert.equal(checkIdeaMove({ ...full, stage: 'PHUONG_AN', targetMarket: '' }, 'CHO_QUYET_DINH', staff).ok, false);
assert.equal(checkIdeaMove({ ...full, stage: 'PHUONG_AN' }, 'CHO_QUYET_DINH', staff).ok, true);

// Quyết định chủ trương: chỉ người có thẩm quyền, chỉ khi đang chờ quyết định.
const waiting = { ...full, stage: 'CHO_QUYET_DINH' as const };
assert.equal(checkIdeaMove(waiting, 'GO', staff).ok, false);
assert.equal(checkIdeaMove(waiting, 'GO', exec).ok, true);
assert.equal(checkIdeaMove({ ...full, stage: 'PHUONG_AN' }, 'GO', exec).ok, false);
assert.equal(checkIdeaMove(waiting, 'BO_SUNG', exec).ok, false); // thiếu nội dung bổ sung
assert.equal(checkIdeaMove(waiting, 'BO_SUNG', { canDecide: true, comment: 'Bổ sung giá thành' }).ok, true);
assert.equal(checkIdeaMove(waiting, 'DUNG', { canDecide: false, comment: 'x' }).ok, false);
assert.equal(checkIdeaMove(waiting, 'DUNG', { canDecide: true, comment: 'Biên lợi nhuận thấp' }).ok, true);
// Dừng sớm được nhưng phải có lý do.
assert.equal(checkIdeaMove({ ...full, stage: 'SANG_LOC' }, 'DUNG', staff).ok, false);
assert.equal(checkIdeaMove({ ...full, stage: 'SANG_LOC' }, 'DUNG', { canDecide: false, comment: 'Không có nguồn cung' }).ok, true);
// Sau bổ sung thì trình lại; đã Go/Dừng thì khóa.
assert.equal(checkIdeaMove({ ...full, stage: 'BO_SUNG' }, 'CHO_QUYET_DINH', staff).ok, true);
assert.equal(checkIdeaMove({ ...full, stage: 'GO' }, 'DUNG', { canDecide: true, comment: 'x' }).ok, false);
assert.equal(checkIdeaMove({ ...full, stage: 'DUNG' }, 'SANG_LOC', exec).ok, false);

// Bản ghi cũ/lạ coi như mới ghi nhận.
assert.equal(ideaStageOf({ stage: 'LA' }), 'GHI_NHAN');
assert.equal(ideaStageLabel('GO'), 'Được duyệt (Go)');

const now = new Date('2026-11-19T00:00:00Z');
const stats = ideaStats(
  [
    { ...full, receivedAt: '2026-11-09T00:00:00Z' },
    { ...full, stage: 'SANG_LOC', receivedAt: '2026-11-17T00:00:00Z', reason: '' },
    { ...full, stage: 'CHO_QUYET_DINH' },
    { ...full, stage: 'GO' },
    { ...full, stage: 'DUNG' }
  ],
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

assert.equal(isProductIdeaRecord({ recordKind: 'PRODUCT_IDEA' }), true);
assert.equal(isProductIdeaRecord({ id: 't1', title: 'Việc thường' }), false);
assert.equal(isProductIdeaRecord(null), false);

type Row = { id: string; recordKind?: string };
const idea: Row = { id: 'i1', recordKind: 'PRODUCT_IDEA' };
const task: Row = { id: 't1' };
assert.deepEqual(tasksWithoutIdeas([idea, task], [{ id: 'seed' }]), [task]);
assert.deepEqual(tasksWithoutIdeas([idea], [{ id: 'seed' }]), [{ id: 'seed' }]);
assert.deepEqual(tasksWithoutIdeas([], [{ id: 'seed' }]), []);

console.log('productIdeas: OK');
