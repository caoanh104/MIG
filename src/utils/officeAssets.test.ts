import assert from 'node:assert/strict';
import type { ERPAsset } from '../types/erp';
import { applyHandoverDecision, handoverApprovalIssue } from './assetHandoverApproval';
import { buildMovementHtml, buildStocktakeHtml, officePrintRecord } from '../components/erp/officeAssets/officePrint';
import { buildAssetHandoverHtml } from './wordExportUtils';
import {
  addCycle,
  applyLiquidation,
  applyMovement,
  applyScan,
  approvalFor,
  buildMovementRecord,
  buildOfficeAsset,
  canCloseDisposal,
  canMarkPurchased,
  closeStockLines,
  codesFromSerial,
  mergeStockLines,
  officeCodeSpan,
  officeSerial,
  receiptChunks,
  codeFromScan,
  compactOfficeDoc,
  completePlan,
  dueBuckets,
  dueLabel,
  dueState,
  duplicateCode,
  applyGot,
  approvalSummary,
  expandReceipt,
  formatGot,
  isOfficeAsset,
  isOfficeAssetManager,
  movementFrom,
  movementIssue,
  nextOfficeCode,
  officeProfileActive,
  officeQueryMode,
  officeStatusLabel,
  purchaseIssue,
  purchaseTotal,
  sameOfficeDoc,
  seedStockLines,
  stockSummary,
  todayIso,
  type OfficeDoc,
  type PurchaseItem,
} from './officeAssets';

const actor = (over: Partial<Parameters<typeof isOfficeAssetManager>[0]> = {}) => ({
  role: 'STAFF',
  departmentCode: 'PHONG_KINH_DOANH',
  entity: 'MIG',
  status: 'ACTIVE',
  accountKind: 'STAFF',
  ...over,
});

assert.equal(isOfficeAsset({ category: 'Đồ dùng văn phòng' }), true);
assert.equal(isOfficeAsset({ category: 'Dây chuyền Máy SMT / FA' }), false);
assert.equal(isOfficeAsset({ category: 'Khuôn mẫu & Đồ gá Jig' }), false);

assert.equal(isOfficeAssetManager(actor({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' })), true);
assert.equal(isOfficeAssetManager(actor({ departmentCode: 'BAN_TONG_GIAM_DOC', role: 'DEPT_HEAD', entity: 'ALL' })), true);
assert.equal(isOfficeAssetManager(actor({ role: 'SUPREME_ADMIN' })), true);
assert.equal(isOfficeAssetManager(actor()), false);
assert.equal(isOfficeAssetManager(actor({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', status: 'LOCKED' })), false);
assert.equal(officeProfileActive(actor({ accountKind: 'CUSTOMER', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' })), false);

assert.deepEqual(officeQueryMode(actor(), 'uid-a'), { kind: 'own', uid: 'uid-a' });
assert.deepEqual(
  officeQueryMode(actor({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MVN' }), 'hc'),
  { kind: 'entity', entity: 'MVN' },
);
assert.deepEqual(
  officeQueryMode(actor({ departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' }), 'bgd'),
  { kind: 'all' },
);
assert.deepEqual(
  officeQueryMode(actor({ departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: undefined }), 'hc'),
  { kind: 'entity', entity: 'MIG' },
);
assert.deepEqual(officeQueryMode(actor(), ''), { kind: 'none' });

assert.equal(nextOfficeCode('MIG', ['MIG-VP-0002', 'MSG-VP-0099', 'MIG-VP-0010']), 'MIG-VP-0011');
assert.equal(nextOfficeCode('MSG', []), 'MSG-VP-0001');
assert.equal(officeSerial('MIG-VP-0012', 'MIG'), 12);
assert.equal(officeSerial('MIG-VP-TEST', 'MIG'), 0);
assert.ok('MIG-VP-TEST' > officeCodeSpan('MIG').end);
const many = [1, 2, 3, 4].map((n) => ({ id: `l${n}`, name: 'Ghế', group: 'Nội thất' as const, qty: 20, estimate: 20 }));
const batch = expandReceipt('oap-big', many, many.map((item) => ({ itemId: item.id, qty: 20 })));
assert.equal(batch.ok, true);
if (batch.ok) {
  assert.equal(batch.rows.length, 80);
  assert.equal(receiptChunks(batch.rows, 40).length, 2);
}
const oneLine = expandReceipt('oap-big', many, [{ itemId: 'l1', qty: 5 }]);
assert.equal(oneLine.ok, true);
if (oneLine.ok) assert.equal(oneLine.rows.length, 5);
assert.deepEqual(codesFromSerial('MIG', 13, 2), ['MIG-VP-0013', 'MIG-VP-0014']);
assert.equal(duplicateCode('mig-vp-0001', [{ id: 'a', assetCode: 'MIG-VP-0001' }], 'b'), true);
assert.equal(duplicateCode('MIG-VP-0001', [{ id: 'a', assetCode: 'MIG-VP-0001' }], 'a'), false);

assert.equal(addCycle('2026-01-31', 1, 'MONTH'), '2026-02-28');
assert.equal(addCycle('2024-01-31', 1, 'MONTH'), '2024-02-29');
assert.equal(addCycle('2026-12-28', 7, 'DAY'), '2027-01-04');
assert.equal(addCycle('2026-03-15', 0, 'DAY'), '');
assert.equal(dueState('2026-12-01', '2026-12-15'), 'OVERDUE');
assert.equal(dueState('2026-12-15', '2026-12-15'), 'UPCOMING');
assert.equal(dueState('2026-12-20', '2026-12-15'), 'UPCOMING');
assert.equal(dueState('2026-12-23', '2026-12-15'), 'OK');
assert.equal(dueState('ngay-mai', '2026-12-15'), 'NONE');
assert.equal(dueLabel('2026-12-15', '2026-12-15'), 'Đến hạn hôm nay');
assert.equal(todayIso(new Date(2026, 11, 15, 8, 0, 0)), '2026-12-15');

const plan = (id: string, nextDue: string): OfficeDoc => ({
  id,
  kind: 'PLAN',
  entity: 'MIG',
  ownerUid: 'hc',
  ownerName: 'Người Giả Lập',
  departmentCode: 'PHONG_HANH_CHINH_NHAN_SU',
  departmentName: 'Phòng thử',
  title: 'Bảo dưỡng',
  status: 'ACTIVE',
  assetId: 'ast-1',
  cycleEvery: 1,
  cycleUnit: 'MONTH',
  nextDue,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});
const buckets = dueBuckets([plan('p1', '2026-12-01'), plan('p2', '2026-12-18'), { ...plan('p3', '2026-12-01'), status: 'PAUSED' }], '2026-12-15');
assert.deepEqual(buckets.overdue.map((item) => item.id), ['p1']);
assert.deepEqual(buckets.upcoming.map((item) => item.id), ['p2']);

const done = completePlan(plan('p1', '2026-12-01'), '2026-12-15', 'Thay dầu', 'Người Giả Lập', 150000, '2026-12-15T01:00:00.000Z');
assert.equal(done.lastDone, '2026-12-15');
assert.equal(done.nextDue, '2027-01-15');
assert.equal(done.history?.length, 1);
assert.equal(done.history?.[0].cost, 150000);

const items: PurchaseItem[] = [
  { id: 'i1', name: 'Ghế giả lập', group: 'Nội thất', qty: 2, estimate: 2000000 },
  { id: 'i2', name: 'Bút giả lập', group: 'Đồ dùng văn phòng', qty: 30, estimate: 300000 },
];
assert.equal(purchaseIssue({ title: '', reason: 'Cần thêm chỗ ngồi', departmentCode: 'PHONG_KINH_DOANH', items }), 'Cần tên đề xuất, tối đa 300 ký tự.');
assert.equal(purchaseIssue({ title: 'Mua ghế', reason: 'ngắn', departmentCode: 'PHONG_KINH_DOANH', items }), 'Cần lý do đề xuất.');
assert.equal(purchaseIssue({ title: 'Mua ghế', reason: 'Phòng thử thiếu chỗ ngồi', departmentCode: 'PHONG_KINH_DOANH', items }), '');
assert.equal(purchaseTotal(items), 2300000);
assert.equal(formatGot(applyGot(items, 'i1:1')), 'i1:1');
const longReason = 'Phòng thử thiếu chỗ ngồi. '.repeat(40);
const brief = approvalSummary({
  ...plan('sum', '2026-12-01'),
  kind: 'PURCHASE',
  title: 'Mua ghế',
  reason: longReason,
  items,
  departmentName: 'Phòng thử',
});
assert.ok(brief.length > 300 && brief.length <= 2000);

const oneByOne = expandReceipt('oap-1', items, [{ itemId: 'i1', qty: 1 }]);
assert.equal(oneByOne.ok, true);
if (oneByOne.ok) {
  assert.equal(oneByOne.rows.length, 1);
  assert.equal(oneByOne.rows[0].unitCost, 1000000);
  assert.equal(oneByOne.items.find((item) => item.id === 'i1')?.received, 1);
  const again = expandReceipt('oap-1', oneByOne.items, [{ itemId: 'i1', qty: 1 }]);
  assert.equal(again.ok, true);
  if (again.ok) assert.notEqual(again.rows[0].assetId, oneByOne.rows[0].assetId);
}
const longName = 'G'.repeat(300);
const named = expandReceipt('oap-1', [{ ...items[1], name: longName }], [{ itemId: 'i2', qty: 30 }]);
assert.equal(named.ok, true);
if (named.ok) assert.ok(named.rows[0].name.length <= 300);
const bulk = expandReceipt('oap-1', items, [{ itemId: 'i2', qty: 30 }]);
assert.equal(bulk.ok, true);
if (bulk.ok) {
  assert.equal(bulk.rows.length, 1);
  assert.equal(bulk.rows[0].units, 30);
  assert.match(bulk.rows[0].name, /30 chiếc/);
}
assert.equal(expandReceipt('oap-1', items, [{ itemId: 'i1', qty: 3 }]).ok, false);

const request: OfficeDoc = {
  id: 'oap-1',
  kind: 'PURCHASE',
  entity: 'MIG',
  ownerUid: 'staff-a',
  ownerName: 'Người Giả Lập',
  departmentCode: 'PHONG_KINH_DOANH',
  departmentName: 'Phòng thử',
  title: 'Mua ghế',
  status: 'SUBMITTED',
  approvalId: 'apr-1',
  items,
  estimate: 2300000,
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
};
assert.equal(canMarkPurchased(request, 'Đã phê duyệt'), true);
assert.equal(canMarkPurchased(request, 'Chờ phê duyệt'), false);
assert.equal(canMarkPurchased({ ...request, approvalState: 'APPROVED' }, undefined), true);
assert.equal(canMarkPurchased({ ...request, status: 'PURCHASED' }, 'Đã phê duyệt'), false);
assert.equal(approvalFor(request, [
  { id: 'apr-old', sourceId: 'oap-1', sourceType: 'erp_asset_office', status: 'Từ chối' },
  { id: 'apr-1', sourceId: 'oap-1', sourceType: 'erp_asset_office', status: 'Đã phê duyệt' },
])?.status, 'Đã phê duyệt');
assert.equal(officeStatusLabel(request, 'Đã phê duyệt'), 'Đã duyệt');
assert.equal(officeStatusLabel(request, 'Từ chối'), 'Bị từ chối');

const card = buildOfficeAsset({
  id: 'ast-MIG-VP-0001',
  assetCode: 'MIG-VP-0001',
  name: 'Ghế giả lập',
  group: 'Nội thất',
  entity: 'MIG',
  value: 1000000,
  purchaseDate: '2026-12-15',
  supplier: 'Nhà cung cấp giả lập',
  warrantyUntil: '2027-12-15',
  location: 'Kho thử',
  room: 'Phòng thử',
  department: 'Phòng thử',
  holderName: 'Kho hành chính',
  holderPosition: '',
  conditionNote: 'Mới',
  status: 'AVAILABLE',
  shared: false,
  purchaseRequestId: 'oap-1',
  nowIso: '2026-12-15T00:00:00.000Z',
});
assert.equal(card.category, 'Nội thất');
assert.equal(card.purchaseRequestId, 'oap-1');
assert.equal(card.value, 1000000);
assert.equal(isOfficeAsset(card), true);

const recall = buildMovementRecord({
  id: 'mv-1',
  kind: 'THU_HOI',
  date: '15/12/2026',
  fromPerson: 'Người Giả Lập',
  fromDepartment: 'Phòng thử',
  toPerson: 'Kho hành chính',
  toPosition: '',
  toDepartment: 'Phòng hành chính nhân sự',
  location: 'Kho thử',
  room: '',
  condition: 'Còn dùng được',
  purpose: 'Thu hồi về kho',
});
assert.equal(recall.movementKind, 'THU_HOI');
assert.match(recall.handoverCode, /^BBTH-/);
assert.equal(movementIssue({ ...recall, toDepartment: '' }), 'Cần phòng nhận.');
const held: ERPAsset = { ...card, status: 'IN_USE', holderName: 'Người Giả Lập', room: 'P.201' };
const back = applyMovement(held, recall, '2026-12-15T02:00:00.000Z');
assert.equal(back.status, 'AVAILABLE');
assert.equal(back.holderName, 'Kho hành chính');
assert.equal(back.room, '');
assert.equal(back.assignmentHistory[0].id, 'mv-1');
assert.equal(movementFrom(held, 'THU_HOI', 'Nhân sự HC').fromPerson, 'Người Giả Lập');
assert.equal(movementFrom(held, 'CAP_PHAT', 'Nhân sự HC').fromPerson, 'Nhân sự HC');

const transfer = buildMovementRecord({
  id: 'mv-2',
  kind: 'DIEU_CHUYEN',
  date: '15/12/2026',
  fromPerson: 'Kho hành chính',
  fromDepartment: 'Phòng hành chính nhân sự',
  toPerson: 'Người Nhận Giả',
  toPosition: 'Chuyên viên thử',
  toDepartment: 'Phòng thử khác',
  location: 'Tầng thử',
  room: 'P.202',
  condition: 'Tốt',
  purpose: 'Đổi phòng',
});
const moved = applyMovement(back, transfer, '2026-12-15T03:00:00.000Z');
assert.equal(moved.holderDept, 'Phòng thử khác');
assert.equal(moved.room, 'P.202');
assert.equal(moved.status, 'IN_USE');

const seeded = seedStockLines([
  { id: 'ast-1', assetCode: 'MIG-VP-0001', name: 'Ghế', entity: 'MIG', department: 'Phòng thử', category: 'Nội thất' },
  { id: 'ast-2', assetCode: 'MIG-AST-RD-001', name: 'Máy đo', entity: 'MIG', department: 'Phòng lab', category: 'Thiết bị Đo kiểm R&D' },
  { id: 'ast-3', assetCode: 'MVN-VP-0001', name: 'Bàn', entity: 'MVN', department: 'Phòng thử', category: 'Nội thất' },
], 'MIG', 'Phòng thử');
const lines = seeded.lines;
assert.equal(seeded.omitted, 0);
assert.deepEqual(lines.map((line) => line.assetCode), ['MIG-VP-0001']);
const withTechnical = seedStockLines([
  { id: 'ast-1', assetCode: 'MIG-VP-0001', name: 'Ghế', entity: 'MIG', department: 'Phòng thử', category: 'Nội thất' },
  { id: 'ast-2', assetCode: 'MIG-AST-RD-001', name: 'Máy đo', entity: 'MIG', department: 'Phòng thử', category: 'Thiết bị Đo kiểm R&D' },
], 'MIG', 'Phòng thử', true);
assert.deepEqual(withTechnical.lines.map((line) => line.assetCode), ['MIG-VP-0001', 'MIG-AST-RD-001']);
const scanned = applyScan(lines, [
  { id: 'ast-1', assetCode: 'MIG-VP-0001', name: 'Ghế', entity: 'MIG' },
  { id: 'ast-9', assetCode: 'MIG-VP-0099', name: 'Máy chiếu giả', entity: 'MIG', department: 'Phòng khác' },
], 'https://mig.example/app?assetVerify=MIG-VP-0001&token=abc');
assert.equal(scanned.lines[0].result, 'DU');
const extra = applyScan(scanned.lines, [
  { id: 'ast-9', assetCode: 'MIG-VP-0099', name: 'Máy chiếu giả', entity: 'MIG' },
], 'MIG-VP-0099');
assert.equal(extra.lines[1].result, 'THUA');
const unknown = applyScan(extra.lines, [], 'KHONG-CO');
assert.equal(unknown.lines[2].result, 'THUA');
assert.match(unknown.lines[2].name, /Không có/);
const closed = closeStockLines(seedStockLines([
  { id: 'ast-1', assetCode: 'MIG-VP-0001', name: 'Ghế', entity: 'MIG', department: '', category: 'Nội thất' },
], 'MIG', '').lines);
assert.equal(closed[0].result, 'THIEU');
const dropped = seedStockLines([
  { id: 'ast-x', assetCode: 'MIG-VP-0008', name: 'Đã bỏ', entity: 'MIG', department: 'Phòng thử', category: 'Nội thất', status: 'LIQUIDATED' },
], 'MIG', 'Phòng thử');
assert.equal(dropped.lines.length, 0);
const baseLines = [
  { assetId: 'a', assetCode: 'A', name: 'Ghế', result: 'CHUA' as const, note: '' },
  { assetId: 'b', assetCode: 'B', name: 'Bàn', result: 'CHUA' as const, note: '' },
];
const merged = mergeStockLines(
  baseLines,
  [{ ...baseLines[0], result: 'DU' }, baseLines[1]],
  [baseLines[0], { ...baseLines[1], result: 'HONG' }],
);
assert.equal(merged[0].result, 'DU');
assert.equal(merged[1].result, 'HONG');
const summary = stockSummary(unknown.lines);
assert.equal(summary.DU, 1);
assert.equal(summary.THUA, 2);
assert.equal(codeFromScan('  MIG-VP-0004  '), 'MIG-VP-0004');

const disposal: OfficeDoc = { ...request, id: 'oad-1', kind: 'DISPOSAL', assetId: card.id, reason: 'Hỏng không sửa', estimate: 0, items: undefined };
assert.equal(canCloseDisposal(disposal, 'Đã phê duyệt'), true);
assert.equal(canCloseDisposal(disposal, 'Chờ phê duyệt'), false);
const liquidated = applyLiquidation(card, '2026-12-20T00:00:00.000Z');
assert.equal(liquidated.status, 'LIQUIDATED');
assert.equal(liquidated.shared, false);

const messy = compactOfficeDoc({ ...request, photo: '', note: '', supplier: '', items });
assert.equal('photo' in messy, false);
assert.equal('note' in messy, false);
assert.equal(messy.items?.length, 2);

// Mở nháp mua sắm rồi bấm Trình duyệt mà không sửa gì: bản mới chỉ khác giờ nên không ghi lại nháp.
const draftDoc: OfficeDoc = { ...request, status: 'DRAFT', approvalId: '', items };
const reopened: OfficeDoc = { ...draftDoc, approvalId: '', updatedAt: '2027-01-02T00:00:00.000Z', items: items.map(({ id, ...rest }) => ({ ...rest, id })) };
assert.equal(sameOfficeDoc(draftDoc, reopened), true);
assert.equal(sameOfficeDoc(draftDoc, { ...reopened, reason: 'Lý do khác' }), false);
assert.equal(sameOfficeDoc(draftDoc, { ...reopened, items: [{ ...items[0], qty: items[0].qty + 1 }, ...items.slice(1)] }), false);

const hostile: ERPAsset = { ...card, name: '<img src=x onerror=alert(1)>', assetCode: 'MIG-VP-0001' };
const html = buildMovementHtml(hostile, { ...recall, purpose: 'Thu <script> hồi' });
assert.match(html, /BIÊN BẢN THU HỒI TÀI SẢN/);
assert.match(html, /Phòng hành chính nhân sự/);
const officeRecallHtml = buildMovementHtml(hostile, officePrintRecord({ ...recall, purpose: 'Thu hồi' }));
assert.match(officeRecallHtml, /Văn phòng/);
assert.equal(officeRecallHtml.includes('Phòng hành chính nhân sự'), false);
const legacyRecall = { ...recall, fromDepartment: undefined, purpose: 'Thu hồi cũ' };
const legacyHtml = buildMovementHtml({ ...hostile, holderDept: 'Phòng hành chính nhân sự' }, officePrintRecord(legacyRecall, 'Phòng hành chính nhân sự'));
assert.match(legacyHtml, /Văn phòng/);
assert.equal(legacyHtml.includes('Phòng hành chính nhân sự'), false);
const capPhatPrint = buildAssetHandoverHtml(card, officePrintRecord({
  ...recall,
  movementKind: 'CAP_PHAT',
  toDepartment: 'Phòng hành chính nhân sự',
}));
assert.match(capPhatPrint, /Văn phòng/);
assert.equal(capPhatPrint.includes('Phòng hành chính nhân sự'), false);
const technicalPrint = buildAssetHandoverHtml(card, {
  ...recall,
  movementKind: 'CAP_PHAT',
  toDepartment: 'Văn phòng – Nhân sự',
});
assert.match(technicalPrint, /Văn phòng – Nhân sự/);
assert.equal(html.includes('<img'), false);
assert.equal(html.includes('<script'), false);
assert.match(html, /&lt;img/);
const sheet = buildStocktakeHtml({
  ...request,
  id: 'oas-1',
  kind: 'STOCKTAKE',
  title: 'Kiểm kê <b>',
  status: 'CLOSED',
  lines: closed,
}, 'Công ty thử', '15/12/2026');
assert.match(sheet, /BIÊN BẢN KIỂM KÊ TÀI SẢN/);
assert.equal(sheet.includes('<b>'), false);
assert.match(sheet, /Kiểm kê &lt;b&gt;/);

// Duyệt biên bản bàn giao (Mục 19) ghi lại lên thẻ (Mục 17)
{
  const card = { category: 'Nội thất', entity: 'MIG' } as ERPAsset;
  const hc = { role: 'DEPT_HEAD', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG', status: 'ACTIVE' };
  assert.equal(handoverApprovalIssue(card, hc), '');
  assert.equal(handoverApprovalIssue(card, { role: 'STAFF', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL', status: 'ACTIVE' }), '');
  assert.match(handoverApprovalIssue(card, { role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE' }), /Hành chính/);
  assert.match(handoverApprovalIssue(card, { ...hc, entity: 'MVN' }), /pháp nhân/);
  assert.match(handoverApprovalIssue(card, null), /Hành chính/);
  assert.equal(handoverApprovalIssue({ category: 'Dây chuyền Máy SMT / FA', entity: 'MIG' } as ERPAsset, { role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }), '');
  const base = {
    id: 'a1', assetCode: 'TS-1', name: 'Bàn', category: 'Nội thất', entity: 'MIG', status: 'IN_USE',
    assignmentHistory: [
      { id: 'r1', approvalStatus: 'PENDING' },
      { id: 'r2', approvalStatus: 'PENDING' },
    ],
  } as unknown as ERPAsset;
  const ok = applyHandoverDecision(base, 'r1', true, '2026-12-16T00:00:00.000Z');
  assert.equal(ok.assignmentHistory?.[0].approvalStatus, 'APPROVED');
  assert.equal(ok.assignmentHistory?.[1].approvalStatus, 'PENDING');
  assert.equal(applyHandoverDecision(base, 'r2', false, 'x').assignmentHistory?.[1].approvalStatus, 'REJECTED');
  assert.equal(base.assignmentHistory?.[0].approvalStatus, 'PENDING');
}

console.log('officeAssets.test.ts: passed');
