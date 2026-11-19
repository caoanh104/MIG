import assert from 'node:assert/strict';
import { isPlainEcn } from './ecnKinds';
import {
  canDecideGate,
  gateDraftIssue,
  gateMilestoneLabel,
  gateOutcomeLabel,
  gateProposalLabel,
  gateTitle,
  isGateReviewRecord
} from './gateReviews';

assert.equal(isGateReviewRecord({ recordKind: 'GATE_REVIEW' }), true);
assert.equal(isGateReviewRecord({ id: 'ecn-1', title: 'Đổi tụ' }), false);
assert.equal(isGateReviewRecord(undefined), false);
// Biên bản không lẫn vào danh sách ECN thường.
assert.equal(isPlainEcn({ recordKind: 'GATE_REVIEW' }), false);

assert.equal(gateMilestoneLabel('TRIAL'), 'Sản xuất thử (trial)');
assert.equal(gateProposalLabel('NO_GO'), 'No-go – chưa đủ điều kiện');
assert.equal(gateTitle('MAU', '  MIG-4G-C8i '), 'Duyệt chuyển giai đoạn Mẫu thử: MIG-4G-C8i');
assert.ok(gateTitle('MAU', 'x'.repeat(500)).length <= 300);

assert.equal(gateOutcomeLabel({ status: 'DRAFT' }), 'Nháp');
assert.equal(gateOutcomeLabel({ status: 'PENDING_APPROVAL' }), 'Chờ quyết định');
assert.equal(gateOutcomeLabel({ status: 'APPROVED' }), 'Go');
assert.equal(gateOutcomeLabel({ status: 'APPROVED', decision: 'GO_CO_DIEU_KIEN' }), 'Go có điều kiện');
assert.equal(gateOutcomeLabel({ status: 'REJECTED' }), 'No-go');

const ok = { subject: 'MIG-4G-C8i', description: 'Báo cáo DFM, kết quả FCT 50 mẫu', proposal: 'GO', conditions: '' };
assert.equal(gateDraftIssue(ok), null);
assert.match(gateDraftIssue({ ...ok, subject: ' ' }) || '', /sản phẩm/);
assert.match(gateDraftIssue({ ...ok, description: '' }) || '', /bằng chứng/);
assert.match(gateDraftIssue({ ...ok, proposal: 'GO_CO_DIEU_KIEN' }) || '', /điều kiện/);
assert.equal(gateDraftIssue({ ...ok, proposal: 'GO_CO_DIEU_KIEN', conditions: 'Đóng lỗi anten – anh A – 30/11' }), null);

const user = (role: string, departmentCode: string) =>
  ({ role, departmentCode, entity: 'MIG', status: 'ACTIVE' }) as never;
const rdHead = user('DEPT_HEAD', 'KHOI_RD_CONG_NGHE');
const rdStaff = user('STAFF', 'KHOI_RD_CONG_NGHE');
const board = user('STAFF', 'BAN_TONG_GIAM_DOC');
const salesHead = user('DEPT_HEAD', 'PHONG_KINH_DOANH');
// Trong thẩm quyền: Trưởng Ban Công nghệ hoặc Ban TGĐ.
assert.equal(canDecideGate(rdHead, { needsBoard: false }), true);
assert.equal(canDecideGate(board, { needsBoard: false }), true);
assert.equal(canDecideGate(rdStaff, { needsBoard: false }), false);
assert.equal(canDecideGate(salesHead, { needsBoard: false }), false);
// Trình BTGĐ: chỉ Ban TGĐ.
assert.equal(canDecideGate(rdHead, { needsBoard: true }), false);
assert.equal(canDecideGate(board, { needsBoard: true }), true);
assert.equal(canDecideGate(null, { needsBoard: false }), false);
// Người lập không tự quyết định biên bản của mình.
assert.equal(canDecideGate(rdHead, { needsBoard: false, requestedByUid: 'u1' }, 'u1'), false);
assert.equal(canDecideGate(rdHead, { needsBoard: false, requestedByUid: 'u1' }, 'u2'), true);
assert.equal(canDecideGate(board, { needsBoard: true, requestedByUid: 'u1' }, 'u1'), false);

console.log('gateReviews: OK');
