import assert from 'node:assert/strict';
import {
  approvedCredits,
  buildCreditApproval,
  creditSourceId,
  creditStatusOf,
  issueDraftProblem,
  moveIssue,
  newAfterSaleIssue,
  parseCreditSource,
  type IssueDraft
} from './afterSale';
import { isPlainEcn } from './ecnKinds';

const contract = { id: 'ct-1', code: 'HD-001', entity: 'MIG', partnerName: 'Khách A' };
const lot = { id: 'lot-1', lotCode: 'L01', contractId: 'ct-1' };
const draft: IssueDraft = {
  issueType: 'SHORT_DELIVERY',
  lotId: 'lot-1',
  shipmentId: 'sh-1',
  quantity: 5,
  cause: 'Đóng thiếu một thùng khi xuất kho',
  resolution: 'REDELIVER',
  creditAmount: '',
  warrantyTicketId: '',
  ncrId: ''
};

// Kiểm tra bản nháp
assert.equal(issueDraftProblem(draft, 1000), null);
assert.match(issueDraftProblem({ ...draft, lotId: '' }, 1000) || '', /lô/);
assert.equal(issueDraftProblem({ ...draft, issueType: 'RETURN', lotId: '' }, 1000), null);
assert.match(issueDraftProblem({ ...draft, quantity: 0 }, 1000) || '', /Số lượng/);
assert.match(issueDraftProblem({ ...draft, quantity: 1.5 }, 1000) || '', /Số lượng/);
assert.match(issueDraftProblem({ ...draft, cause: 'abc' }, 1000) || '', /nguyên nhân/);
assert.match(issueDraftProblem({ ...draft, resolution: 'CREDIT_NOTE', creditAmount: 0 }, 1000) || '', /lớn hơn 0/);
assert.match(issueDraftProblem({ ...draft, resolution: 'CREDIT_NOTE', creditAmount: 2000 }, 1000) || '', /vượt/);
assert.match(issueDraftProblem({ ...draft, resolution: 'REPAIR_WARRANTY' }, 1000) || '', /bảo hành/);

// Tạo hồ sơ: đúng dạng rules erp_ecn (DRAFT, history 1 dòng của người tạo), không lẫn vào danh sách ECN thường.
const created = newAfterSaleIssue({
  draft,
  contract,
  planId: 'plan-1',
  lot,
  maxCredit: 1000,
  by: 'NV KD',
  byUid: 'uid-kd',
  now: '2026-12-17T03:00:00.000Z'
});
assert.ok(created.ok);
if (!created.ok) throw new Error('unreachable');
const issue = created.value;
assert.equal(issue.status, 'DRAFT');
assert.equal(issue.requestedByUid, 'uid-kd');
assert.equal(issue.history.length, 1);
assert.equal(issue.history[0].to, 'DRAFT');
assert.equal(issue.lotCode, 'L01');
assert.equal(issue.issueState, 'OPEN');
assert.equal(isPlainEcn(issue), false);
assert.ok(issue.title.length <= 300);

assert.equal(
  newAfterSaleIssue({ draft, contract, planId: 'p', lot: { ...lot, contractId: 'ct-9' }, maxCredit: 1, by: 'a', byUid: 'u' }).ok,
  false
);
assert.equal(newAfterSaleIssue({ draft, contract: { ...contract, entity: 'ALL' }, planId: 'p', lot, maxCredit: 1, by: 'a', byUid: 'u' }).ok, false);

// Bước xử lý
const inProgress = moveIssue(issue, 'IN_PROGRESS', { note: '', by: 'a', byUid: 'u' });
assert.ok(inProgress.ok);
assert.equal(moveIssue(issue, 'CLOSED', { note: 'x', by: 'a', byUid: 'u' }).ok, false);
assert.equal(moveIssue(issue, 'RESOLVED', { note: '', by: 'a', byUid: 'u' }).ok, false);
const resolved = moveIssue(issue, 'RESOLVED', { note: 'Đã giao bù 5 bộ ngày 20/12', by: 'a', byUid: 'u' });
assert.ok(resolved.ok);
if (resolved.ok) {
  assert.equal(resolved.value.history.length, 1, 'history giữ nguyên để rules erp_ecn cho sửa cùng trạng thái');
  assert.equal(resolved.value.log.length, 2);
  assert.ok(moveIssue(resolved.value, 'CLOSED', { note: 'Khách xác nhận', by: 'a', byUid: 'u' }).ok);
}

// Giảm trừ công nợ
const creditIssue = newAfterSaleIssue({
  draft: { ...draft, issueType: 'DEFECT', resolution: 'CREDIT_NOTE', creditAmount: '300' },
  contract,
  planId: 'plan-1',
  lot,
  maxCredit: 1000,
  by: 'NV KD',
  byUid: 'uid-kd'
});
assert.ok(creditIssue.ok);
if (!creditIssue.ok) throw new Error('unreachable');
assert.equal(creditIssue.value.creditAmount, 300);
assert.equal(moveIssue(creditIssue.value, 'RESOLVED', { note: 'xong', by: 'a', byUid: 'u' }).ok, false);
assert.ok(moveIssue(creditIssue.value, 'RESOLVED', { note: 'xong', by: 'a', byUid: 'u', creditApproved: true }).ok);

const approval = buildCreditApproval({ issue: creditIssue.value, requester: 'NV KD', requesterUid: 'uid-kd', dept: 'Kinh doanh', now: new Date('2026-12-17T03:00:00Z') });
assert.ok(approval.ok);
if (!approval.ok) throw new Error('unreachable');
assert.equal(approval.value.sourceType, 'erp_finance_entries');
assert.equal(approval.value.moduleCode, '15_TAI_CHINH');
assert.equal(approval.value.status, 'Chờ phê duyệt');
assert.equal(approval.value.amount, 300);
assert.equal(approval.value.kind, undefined, 'không mang kind bán hàng');
assert.deepEqual(parseCreditSource(approval.value.sourceId), { contractId: 'ct-1', issueId: creditIssue.value.id });
assert.equal(buildCreditApproval({ issue, requester: 'a', requesterUid: 'u', dept: '' }).ok, false);

const withId = { ...creditIssue.value, creditApprovalId: approval.value.id };
assert.equal(creditStatusOf(withId, []), 'UNKNOWN');
assert.equal(creditStatusOf(withId, [{ id: approval.value.id, status: 'Chờ phê duyệt' }]), 'PENDING');
assert.equal(creditStatusOf(withId, [{ id: approval.value.id, status: 'Đã phê duyệt' }]), 'APPROVED');
assert.equal(creditStatusOf(issue, []), 'NONE');

// Chỉ tờ trình đã duyệt được tính; mỗi hồ sơ một lần; hợp đồng lấy từ sourceId.
const credits = approvedCredits([
  { ...approval.value, status: 'Đã phê duyệt', updatedAt: '2026-12-18' },
  { ...approval.value, id: 'apr-arc-dup', status: 'Đã phê duyệt', updatedAt: '2026-12-19', amount: 250 },
  { ...approval.value, id: 'apr-arc-2', status: 'Chờ phê duyệt', sourceId: creditSourceId('ct-1', 'asi-2') },
  { ...approval.value, id: 'apr-arc-3', status: 'Đã phê duyệt', sourceId: creditSourceId('ct-2', 'asi-3'), amount: 100 },
  { ...approval.value, id: 'apr-x', status: 'Đã phê duyệt', arKind: 'OTHER' },
  { ...approval.value, id: 'apr-y', status: 'Đã phê duyệt', sourceType: 'erp_ecn' }
]);
assert.deepEqual(
  credits.map((c) => [c.contractId, c.amount]).sort(),
  [
    ['ct-1', 250],
    ['ct-2', 100]
  ]
);

console.log('afterSale tests passed');
