// Lưu đồ V10.03 giai đoạn I–III: hồ sơ dự án, báo giá đầu vào NCC, cổng cơ hội khi lập báo giá, thương lượng giá.
import assert from 'node:assert/strict';
import type { ERPQuote, ProjectProfile, SupplierInputQuote } from '../types/erp';
import {
  cooperationMismatch,
  emptyProjectProfile,
  normalizeProjectProfile,
  profileEstimatedValue,
  projectProfileBrief,
  projectProfileIssues,
  suggestProjectContractModel
} from './projectProfile';
import {
  applySupplierQuote,
  buildInputQuote,
  buildSupplier,
  canEditSourcing,
  cheapestQuoteIds,
  costSourceLabel,
  costSourceOf,
  inputQuoteIssues,
  longestLeadTime,
  quoteCountByItem,
  removeInputQuote,
  supplierChoices,
  supplierIdFor,
  supplierIssues,
  upsertInputQuote
} from './supplierQuotes';
import {
  appendBrief,
  canRecordNegotiation,
  keepApprovedPrice,
  markRoundRevised,
  negotiationBriefLine,
  negotiationIssue,
  openRoundOf,
  recordCustomerCounter,
  roundOutcomeLabel
} from './quoteNegotiation';
import { feasibilityIdForQuote, quoteCandidateLeads, quoteOpportunityGate } from './quoteOpportunity';

const now = new Date('2026-12-17T03:00:00.000Z');

// ---- Bước I: hồ sơ dự án ----
const blank = emptyProjectProfile({ customerNeed: 'Thiết bị giám sát hành trình 4G', expectedCloseDate: '2027-03-01' });
assert.equal(blank.requirements, 'Thiết bị giám sát hành trình 4G');
assert.equal(blank.desiredDeadline, '2027-03-01');
assert.ok(projectProfileIssues(blank).some((issue) => issue.includes('số lượng')));
assert.ok(projectProfileIssues(blank).some((issue) => issue.includes('mô hình hợp tác')));
assert.deepEqual(projectProfileIssues(undefined), ['Chưa lập hồ sơ dự án.']);
assert.ok(projectProfileIssues({ ...blank, expectedQuantity: 10, cooperationModel: 'LAM_MAU', desiredDeadline: '2027-02-30' }).some((issue) => issue.includes('thời hạn')), 'ngày không có thật');

const filled: ProjectProfile = {
  requirements: 'Bo mạch 4G, pin 7 ngày, chống nước IP67',
  expectedQuantity: 500,
  targetUnitPriceVnd: 1_200_000,
  desiredDeadline: '2027-03-01',
  cooperationModel: 'THIET_KE_THEO_YEU_CAU',
  marketNote: 'Xe tải liên tỉnh'
};
assert.deepEqual(projectProfileIssues(filled), []);
assert.equal(profileEstimatedValue(filled), 600_000_000);
assert.equal(profileEstimatedValue({ expectedQuantity: 5, targetUnitPriceVnd: 0 }), 0);

// Gợi ý mô hình hợp đồng: mô hình hợp tác thắng loại đơn; chưa chọn thì theo loại đơn.
assert.equal(suggestProjectContractModel('SAN_PHAM_CU', 'THIET_KE_THEO_YEU_CAU'), 'THIET_KE_THEO_DAC_TA');
assert.equal(suggestProjectContractModel('SAN_PHAM_MOI', 'LAM_MAU'), 'PROTO_HANG_MAU');
assert.equal(suggestProjectContractModel('SAN_PHAM_MOI', 'HOP_TAC_PHAT_TRIEN'), 'HOP_TAC_SAN_PHAM');
assert.equal(suggestProjectContractModel('SAN_PHAM_MOI', 'SAN_PHAM_CO_SAN'), 'SAN_PHAM_TU_PHAT_TRIEN');
assert.equal(suggestProjectContractModel('GIA_CONG_MOI', 'SAN_XUAT_THEO_THIET_KE_KHACH'), 'SAN_XUAT_ON_DINH');
assert.equal(suggestProjectContractModel('NGHIEN_CUU_PHAT_TRIEN', 'DE_TAI_GIAI_PHAP'), 'GIAI_PHAP_DE_TAI');
assert.equal(suggestProjectContractModel('SAN_PHAM_CU', ''), 'SAN_XUAT_ON_DINH');
assert.equal(suggestProjectContractModel('NGHIEN_CUU_PHAT_TRIEN', undefined), 'THIET_KE_THEO_DAC_TA');
assert.equal(suggestProjectContractModel('SAN_PHAM_MOI', 'XYZ'), '');
assert.notEqual(cooperationMismatch('NGHIEN_CUU_PHAT_TRIEN', 'SAN_PHAM_CO_SAN'), '');
assert.notEqual(cooperationMismatch('SAN_PHAM_CU', 'THIET_KE_THEO_YEU_CAU'), '');
assert.equal(cooperationMismatch('SAN_PHAM_MOI', 'THIET_KE_THEO_YEU_CAU'), '');

const saved = normalizeProjectProfile({ ...filled, expectedQuantity: 500.4, targetUnitPriceVnd: -5 }, 'NGHIEN_CUU_PHAT_TRIEN', 'An', now);
assert.equal(saved.expectedQuantity, 500);
assert.equal(saved.targetUnitPriceVnd, 0);
assert.equal(saved.suggestedContractModel, 'THIET_KE_THEO_DAC_TA');
assert.equal(saved.updatedBy, 'An');
const brief = projectProfileBrief(normalizeProjectProfile(filled, 'SAN_PHAM_MOI', 'An', now), 'SAN_PHAM_MOI', 'Rủi ro linh kiện');
assert.match(brief, /Số lượng dự kiến: 500/);
assert.match(brief, /Giá mục tiêu: 1\.200\.000 đ\/đơn vị/);
assert.match(brief, /Thời hạn mong muốn: 01\/03\/2027/);
assert.match(brief, /Hợp đồng gợi ý: Thiết kế theo đặc tả/);
assert.match(brief, /Ghi chú: Rủi ro linh kiện/);
assert.ok(projectProfileBrief({ ...filled, requirements: 'x'.repeat(5000) }, 'SAN_PHAM_MOI').length <= 2000, 'brief vừa giới hạn rules');
// Mở lại hồ sơ đã lưu: giữ nguyên.
assert.equal(emptyProjectProfile({ projectProfile: saved }).cooperationModel, 'THIET_KE_THEO_YEU_CAU');

// ---- Bước II: nhà cung cấp và báo giá đầu vào ----
assert.equal(supplierIssues({ name: '', items: '', contact: '' }).length, 3);
assert.deepEqual(supplierIssues({ name: 'ABC', items: 'IC', contact: '0900' }), []);
assert.match(supplierIdFor('Công ty Điện tử Hòa An', () => 0.5), /^sup-cong-ty-dien-tu-hoa-an-[0-9a-z]{4}$/);
const supplier = buildSupplier({ name: '  Hòa An  ', items: 'Vỏ nhựa', contact: 'Chị Lan 0900' }, 'MVN', 'An', now);
assert.equal(supplier.name, 'Hòa An');
assert.equal(supplier.entity, 'MVN');

assert.ok(inputQuoteIssues({}).length >= 4);
assert.ok(inputQuoteIssues({ supplierName: 'A', item: 'PCB', quantity: 1, unitPriceVnd: 10, leadTimeDays: 900 }).some((i) => i.includes('Leadtime')));
assert.deepEqual(inputQuoteIssues({ supplierName: 'A', item: 'PCB', quantity: 100, unitPriceVnd: 10, leadTimeDays: 14 }), []);

let seq = 0;
const make = (supplierName: string, item: string, unitPriceVnd: number, leadTimeDays: number): SupplierInputQuote =>
  buildInputQuote({ id: `iq-${++seq}`, supplierName, item, quantity: 500, unitPriceVnd, leadTimeDays }, 'An', now);
let list: SupplierInputQuote[] = [];
list = upsertInputQuote(list, make('Meritronics', 'PCB 4 lớp', 120_000, 21));
list = upsertInputQuote(list, make('JLC', 'pcb 4  LỚP', 95_000, 30));
list = upsertInputQuote(list, make('Fast PCB', 'PCB 4 lớp', 95_000, 18));
list = upsertInputQuote(list, make('DigiKey', 'STM32', 60_000, 45));
assert.equal(list.length, 4);
const cheapest = cheapestQuoteIds(list);
assert.ok(cheapest.has('iq-3'), 'cùng giá thì leadtime ngắn hơn thắng');
assert.ok(!cheapest.has('iq-2'));
assert.ok(cheapest.has('iq-4'), 'mặt hàng chỉ có một báo giá cũng là rẻ nhất');
assert.equal(quoteCountByItem(list).get('pcb 4 lop'), 3);
assert.equal(upsertInputQuote(list, { ...list[0], unitPriceVnd: 1 }).length, 4, 'sửa dòng không nhân bản');
assert.equal(removeInputQuote(list, 'iq-1').length, 3);

const line = { id: 'l1', description: 'Bo mạch', quantity: 500, costUnit: 0, sellUnit: 300_000 };
const picked = applySupplierQuote(line, list[2]);
assert.equal(picked.costUnit, 95_000);
assert.equal(picked.supplierQuoteId, 'iq-3');
assert.equal(picked.supplierName, 'Fast PCB');
assert.equal(costSourceLabel(picked, list), 'NCC Fast PCB');
assert.deepEqual(costSourceOf({ ...picked, costUnit: 99_000 }, list), { kind: 'SUPPLIER', supplierName: 'Fast PCB', edited: true, leadTimeDays: 18 });
assert.equal(costSourceLabel({ ...picked, costUnit: 99_000 }, list), 'NCC Fast PCB, đã sửa tay');
assert.equal(costSourceLabel(picked, removeInputQuote(list, 'iq-3')), 'NCC Fast PCB (báo giá đã xóa)');
assert.equal(costSourceLabel(line, list), 'Gõ tay');
assert.equal(costSourceLabel(picked), 'NCC Fast PCB', 'không có danh sách: đọc tên đã chép trên dòng');
const unpicked = applySupplierQuote(picked, undefined);
assert.equal(unpicked.supplierQuoteId, undefined);
assert.equal(unpicked.costUnit, 95_000, 'bỏ chọn NCC giữ giá vốn để gõ tay');
assert.equal(longestLeadTime([picked, applySupplierQuote({ ...line, id: 'l2' }, list[3])], list), 45);
assert.deepEqual(
  supplierChoices([{ id: 'sup-1', name: 'Fast PCB' }], list).map((c) => c.name),
  ['DigiKey', 'Fast PCB', 'JLC', 'Meritronics']
);

const kd = { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE' } as const;
assert.equal(canEditSourcing(kd, 'MIG'), true);
assert.equal(canEditSourcing(kd, 'MVN'), false);
assert.equal(canEditSourcing({ ...kd, departmentCode: 'PHONG_MUA_HANG_KHO', entity: 'MVN' }, 'MVN'), true);
assert.equal(canEditSourcing({ ...kd, departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' }, 'MIG'), false);
assert.equal(canEditSourcing({ ...kd, departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'MIG' }, 'MSG'), true);
assert.equal(canEditSourcing({ ...kd, status: 'LOCKED' }, 'MIG'), false);

// ---- Bước III: báo giá phải gắn cơ hội đã duyệt nhận làm đơn ----
const lead = { id: 'lead-1', code: 'CH-1', feasibilityStatus: 'APPROVED' as const };
assert.equal(feasibilityIdForQuote(lead), 'apr-feas-lead-1');
assert.equal(quoteOpportunityGate(undefined, undefined).ok, false, 'báo giá không gắn cơ hội bị chặn');
assert.equal(quoteOpportunityGate(lead, { status: 'Đã phê duyệt' }).ok, true);
assert.equal(quoteOpportunityGate(lead, undefined).ok, true, 'chưa đọc được phiếu: tin trạng thái cơ hội');
assert.equal(quoteOpportunityGate(lead, null).ok, false, 'cơ hội ghi đã duyệt nhưng không có phiếu: máy chủ sẽ chặn');
assert.equal(quoteOpportunityGate({ ...lead, feasibilityStatus: 'PENDING' }, { status: 'Chờ phê duyệt' }).ok, false);
assert.equal(quoteOpportunityGate({ ...lead, feasibilityStatus: 'REJECTED' }, { status: 'Từ chối' }).ok, false);
const legacy = quoteOpportunityGate({ id: 'old', code: 'CH-OLD', feasibilityStatus: undefined }, null);
assert.equal(legacy.ok, false, 'sản phẩm cũ dưới ngưỡng không còn được bỏ cổng nhận đơn');
if (!legacy.ok) assert.match(legacy.message, /kể cả sản phẩm cũ/);
const candidates = quoteCandidateLeads(
  [
    { id: 'a', customerId: 'c1', stage: 'QUOTING' as const, feasibilityStatus: 'PENDING' as const, updatedAt: '2026-12-10' },
    { id: 'b', customerId: 'c1', stage: 'NEW' as const, feasibilityStatus: 'APPROVED' as const, updatedAt: '2026-12-01' },
    { id: 'c', customerId: 'c1', stage: 'WON' as const, feasibilityStatus: 'APPROVED' as const, updatedAt: '2026-12-11' },
    { id: 'd', customerId: 'c2', stage: 'NEW' as const, feasibilityStatus: 'APPROVED' as const, updatedAt: '2026-12-11' }
  ],
  'c1'
);
assert.deepEqual(candidates.map((item) => item.id), ['b', 'a'], 'chỉ cơ hội mở của khách, đã duyệt xếp trước');

// ---- Bước III: khách đề nghị chỉnh giá, lịch sử các vòng ----
const sent: Pick<ERPQuote, 'status' | 'totalAmount' | 'negotiationRounds'> = { status: 'SENT', totalAmount: 1_100_000 };
assert.equal(canRecordNegotiation(sent), true);
assert.equal(canRecordNegotiation({ status: 'PENDING_APPROVAL' }), false);
assert.notEqual(negotiationIssue('  ', 0), '');
assert.notEqual(negotiationIssue('Giảm giá', -1), '');
assert.equal(negotiationIssue('Giảm 5%', 1_000_000), '');
const r1 = recordCustomerCounter(sent, ' Giảm 5% ', 1_045_000, 'An', now);
assert.equal(r1.status, 'NEGOTIATING');
assert.equal(r1.negotiationRounds.length, 1);
assert.deepEqual(openRoundOf(r1), {
  round: 1,
  requestedAt: now.toISOString(),
  requestedBy: 'An',
  customerRequest: 'Giảm 5%',
  previousTotal: 1_100_000,
  customerTargetTotal: 1_045_000
});
assert.match(negotiationBriefLine(openRoundOf(r1)), /Thương lượng vòng 1: Giảm 5%\. Khách đề nghị 1\.045\.000 đ \(giá cũ 1\.100\.000 đ\)/);
const kept = keepApprovedPrice(r1, 'An', now);
assert.equal(kept.status, 'SENT');
assert.equal(kept.negotiationRounds?.[0].outcome, 'KEPT');
assert.equal(openRoundOf(kept), undefined);
assert.equal(roundOutcomeLabel(kept.negotiationRounds![0]), 'Khách đồng ý giữ giá cũ');
const r2 = recordCustomerCounter(kept, 'Giảm thêm', 0, 'An', now);
assert.equal(r2.negotiationRounds.length, 2);
assert.equal(r2.negotiationRounds[1].round, 2);
assert.equal('customerTargetTotal' in r2.negotiationRounds[1], false, 'khách không nêu số thì không ghi');
const revised = markRoundRevised({ ...r2, totalAmount: 1_050_000 }, 1_050_000, 'An', now);
assert.equal(revised.negotiationRounds?.[1].outcome, 'REVISED');
assert.equal(revised.negotiationRounds?.[1].revisedTotal, 1_050_000);
assert.equal(revised.negotiationRounds?.[0].outcome, 'KEPT', 'vòng cũ giữ nguyên');
assert.match(roundOutcomeLabel(revised.negotiationRounds![1]), /1\.050\.000 đ/);
assert.equal(markRoundRevised(revised, 1, 'An', now).negotiationRounds?.[1].revisedTotal, 1_050_000, 'không ghi đè vòng đã đóng');
assert.equal(appendBrief(undefined, 'A'), 'A');
assert.equal(appendBrief('X', 'A'), 'X\nA');
assert.equal(appendBrief('X', ''), 'X');
assert.equal(appendBrief('y'.repeat(1999), 'Thương lượng')!.length, 2000);

console.log('flowQuoteSupplier.test.ts: all assertions passed');
