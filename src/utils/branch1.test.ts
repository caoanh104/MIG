import assert from 'node:assert/strict';
import { isPlainEcn } from './ecnKinds';
import { canDecideApprovalItem } from './dutyRoles';
import {
  BRANCH1_MODULE,
  CAMPAIGN_KIND,
  FEEDBACK_KIND,
  HANDOVER_KIND,
  PARTNER_KIND,
  PLAN_KIND,
  applyPartnerState,
  branch1ExtraSubsystems,
  branch1Flow,
  branch1Ids,
  campaignIssue,
  campaignMetrics,
  canCloseTechRecord,
  canOpenBranch1,
  careCandidates,
  checkCampaignState,
  checkCloseFeedback,
  checkCloseHandover,
  checkDecidePlan,
  checkDeliverHandover,
  checkForwardFeedback,
  checkPartnerState,
  checkReceiveHandover,
  checkRoadmapUpdate,
  checkSubmitPlan,
  dealerDiscountPercent,
  feedbackByProduct,
  feedbackDraftFromCare,
  feedbackStage,
  forwardFeedback,
  handoverStage,
  isBranch1Member,
  isTechMember,
  lastDecision,
  newBase,
  parseAmount,
  partnerDiscountWarning,
  partnerIssue,
  planIssue,
  planProgress,
  receiveHandover,
  severityFromCsat,
  updateRoadmap,
  withEdits,
  withStatus,
  type BizPlan,
  type Campaign,
  type ChannelPartner,
  type CustomerFeedback,
  type ProductHandover
} from './branch1';

const NOW = '2026-12-17T03:00:00.000Z';
const acc = (departmentCode: string, extra: Record<string, unknown> = {}) => ({
  id: `u-${departmentCode}`,
  role: 'STAFF',
  departmentCode,
  departmentName: '',
  entity: 'MIG',
  status: 'ACTIVE',
  ...extra
});
const cn1 = acc('PHONG_KINH_DOANH', { id: 'u-cn1', departmentName: 'Chi nhánh 1' });
const cn1Alias = acc('PHONG_KINH_DOANH', { departmentName: 'Chi nhánh số 1' });
const kd = acc('PHONG_KINH_DOANH', { departmentName: 'Kinh doanh' });
const tech = acc('KHOI_RD_CONG_NGHE', { id: 'u-tech', departmentName: 'Ban Công nghệ' });
const techHead = acc('KHOI_RD_CONG_NGHE', { id: 'u-tech-head', role: 'DEPT_HEAD' });
const board = acc('BAN_TONG_GIAM_DOC', { id: 'u-bgd' });
const admin = acc('BAN_TONG_GIAM_DOC', { id: 'u-admin', role: 'SUPREME_ADMIN' });
const lockedCn1 = { ...cn1, status: 'LOCKED' };
const customerCn1 = { ...cn1, accountKind: 'CUSTOMER' };
const extraTech = acc('PHONG_KINH_DOANH', { departmentName: 'Kinh doanh', extraDeptUntil: { KHOI_RD_CONG_NGHE: Date.now() + 86_400_000 } });

// --- Ai thấy mục Chi nhánh 1 ---
assert.equal(isBranch1Member(cn1), true);
assert.equal(isBranch1Member(cn1Alias), true, 'tên cũ "Chi nhánh số 1" vẫn là Chi nhánh 1');
assert.equal(isBranch1Member(kd), false, 'Phòng Kinh doanh dùng chung nhóm quyền nhưng không phải Chi nhánh 1');
assert.equal(isTechMember(tech), true);
assert.equal(isTechMember(extraTech), true, 'kiêm nhiệm Ban CN còn hạn');
assert.equal(canOpenBranch1(cn1), true);
assert.equal(canOpenBranch1(board), true);
assert.equal(canOpenBranch1(admin), true);
assert.equal(canOpenBranch1(tech), true);
assert.equal(canOpenBranch1(kd), false);
assert.equal(canOpenBranch1(acc('PHONG_TAI_CHINH_KE_TOAN')), false);
assert.equal(canOpenBranch1(lockedCn1), false);
assert.equal(canOpenBranch1(customerCn1), false);
assert.equal(canOpenBranch1(null), false);
assert.deepEqual(branch1ExtraSubsystems(cn1), [BRANCH1_MODULE]);
assert.deepEqual(branch1ExtraSubsystems(kd), []);
assert.equal(canCloseTechRecord(techHead), true);
assert.equal(canCloseTechRecord(tech), false);
assert.equal(canCloseTechRecord(board), true);
assert.equal(canCloseTechRecord(cn1), false);

// Hộp phê duyệt: kế hoạch CN1 chỉ Ban TGĐ quyết, Trưởng Ban CN (có quyền ECN) không.
const planApproval = { sourceType: 'erp_ecn', moduleCode: BRANCH1_MODULE, status: 'Chờ phê duyệt', requesterUid: 'u-cn1' } as const;
assert.equal(canDecideApprovalItem(board as never, planApproval as never), true);
assert.equal(canDecideApprovalItem(techHead as never, planApproval as never), false);
assert.equal(canDecideApprovalItem(cn1 as never, planApproval as never), false);

// --- Mã, khung hồ sơ, lịch sử như rules erp_ecn yêu cầu ---
const ids = branch1Ids(PLAN_KIND, new Date(NOW));
assert.match(ids.id, /^cn1-kh-\d+$/);
assert.match(ids.code, /^KHKD-2026-\d{6}$/);
assert.notEqual(branch1Ids(PLAN_KIND, new Date(NOW), 'a').id, ids.id);
const actor = { by: 'Lan CN1', byUid: 'u-cn1', at: NOW };
const base = newBase(PLAN_KIND, { title: 'x'.repeat(400), description: 'Mô tả', entity: 'MIG' }, actor, 'Lập');
assert.equal(base.title.length, 300);
assert.equal(base.status, 'DRAFT');
assert.equal(base.history.length, 1);
assert.equal(base.history[0].byUid, 'u-cn1');
assert.equal(base.history[0].to, 'DRAFT');
assert.equal(base.requestedByUid, 'u-cn1');
assert.equal(base.productCode, '');
assert.equal(isPlainEcn(base), false, 'không lẫn vào danh sách ECN thường');

assert.equal(parseAmount('1.250.000'), 1_250_000);
assert.equal(parseAmount('2,5'), 25);
assert.equal(parseAmount('abc'), 0);
assert.equal(parseAmount(''), 0);

// --- 1. Chuyển giao sản phẩm ---
const handover: ProductHandover = {
  ...newBase(HANDOVER_KIND, { title: 'Chuyển giao C8i', description: 'GPS', entity: 'MIG' }, { by: 'Kỹ sư', byUid: 'u-tech', at: NOW }, 'Lập'),
  recordKind: HANDOVER_KIND,
  productName: 'Định vị C8i',
  productCode: 'MIG-4G-C8i',
  version: 'HW2 – FW 1.4',
  documents: 'Catalogue\nHDSD',
  handoverDate: '2026-12-17',
  deliveredBy: 'Kỹ sư',
  teamId: 'cn1-gps-smart'
};
assert.equal(handoverStage(handover), 'NHAP');
assert.equal(checkDeliverHandover(handover, cn1).ok, false, 'CN1 không tự giao thay Ban CN');
assert.equal(checkDeliverHandover({ ...handover, documents: '' }, tech).ok, false);
// Mã sản phẩm bắt buộc (hợp đồng phân phối chọn sản phẩm theo mã, kho xuất đúng hàng).
assert.equal(checkDeliverHandover({ ...handover, productCode: '' }, tech).ok, false, 'thiếu mã sản phẩm');
assert.equal(checkDeliverHandover({ ...handover, productCode: 'A/B' }, tech).ok, false, 'mã có dấu /');
assert.equal(checkDeliverHandover(handover, tech).ok, true);
const delivered = withStatus(handover, 'PENDING_APPROVAL', { by: 'Kỹ sư', byUid: 'u-tech', at: NOW });
assert.equal(delivered.history.length, 2);
assert.equal(delivered.history[1].to, 'PENDING_APPROVAL');
assert.equal(handoverStage(delivered), 'DA_GIAO');
assert.equal(checkCloseHandover(delivered, techHead, 'APPROVED').ok, false, 'chưa nhận thì chưa chốt');
assert.equal(checkReceiveHandover(delivered, tech).ok, false);
assert.equal(checkReceiveHandover(delivered, cn1).ok, true);
const received = receiveHandover(delivered, actor, ' Đủ tài liệu ');
assert.equal(received.status, 'PENDING_APPROVAL');
assert.equal(received.history.length, delivered.history.length, 'nhận không đổi trạng thái, không thêm lịch sử');
assert.equal(received.receiptNote, 'Đủ tài liệu');
assert.equal(handoverStage(received), 'DA_NHAN');
assert.equal(checkReceiveHandover(received, cn1).ok, false, 'không nhận hai lần');
assert.equal(checkCloseHandover(received, cn1, 'APPROVED').ok, false);
assert.equal(checkCloseHandover(received, techHead, 'APPROVED').ok, true);
assert.equal(checkCloseHandover(received, techHead, 'REJECTED', '').ok, false);
assert.equal(handoverStage(withStatus(received, 'APPROVED', actor)), 'HOAN_TAT');
assert.equal(handoverStage(withStatus(received, 'REJECTED', actor)), 'TRA_LAI');

// --- 2. Kế hoạch kinh doanh ---
const plan: BizPlan = {
  ...newBase(PLAN_KIND, { title: 'KH C8i', description: 'Thuyết minh', entity: 'MIG' }, actor, 'Lập'),
  recordKind: PLAN_KIND,
  productName: 'Định vị C8i',
  handoverId: handover.id,
  period: 'Năm 2027',
  teamId: 'cn1-gps-smart',
  models: ['B2C', 'B2B'],
  channels: 'Đại lý, Shopee',
  targetQty: 5000,
  targetRevenueVnd: 6_000_000_000,
  retailPriceVnd: 1_500_000,
  dealerPriceVnd: 1_200_000,
  promoBudgetVnd: 300_000_000,
  partnerPlan: '20 đại lý miền Bắc'
};
assert.equal(dealerDiscountPercent(plan), 20);
assert.equal(dealerDiscountPercent({ retailPriceVnd: 100, dealerPriceVnd: 0 }), null);
assert.equal(planIssue(plan), null);
assert.match(String(planIssue({ ...plan, models: [] })), /B2C/);
assert.match(String(planIssue({ ...plan, dealerPriceVnd: 2_000_000 })), /không được cao hơn/);
assert.match(String(planIssue({ ...plan, dealerPriceVnd: 0 })), /giá đại lý/);
assert.equal(planIssue({ ...plan, models: ['B2C'], dealerPriceVnd: 0 }), null, 'chỉ B2C thì không bắt giá đại lý');
assert.match(String(planIssue({ ...plan, targetRevenueVnd: 0 })), /doanh số/);
assert.equal(checkSubmitPlan(plan, tech).ok, false, 'Ban CN không lập kế hoạch kinh doanh');
assert.equal(checkSubmitPlan(plan, cn1).ok, true);
const pending = withStatus(plan, 'PENDING_APPROVAL', actor, 'Trình');
assert.equal(checkDecidePlan(pending, techHead, 'u-tech-head', 'APPROVED').ok, false, 'Trưởng Ban CN không duyệt kế hoạch');
assert.equal(checkDecidePlan(pending, cn1, 'u-cn1', 'APPROVED').ok, false);
assert.equal(checkDecidePlan(pending, board, 'u-bgd', 'APPROVED').ok, true);
assert.equal(checkDecidePlan({ ...pending, requestedByUid: 'u-bgd' }, board, 'u-bgd', 'APPROVED').ok, false, 'không tự duyệt');
assert.equal(checkDecidePlan(pending, board, 'u-bgd', 'REJECTED', ' ').ok, false);
const approved = withStatus(pending, 'APPROVED', { by: 'TGĐ', byUid: 'u-bgd', at: '2026-12-18T00:00:00.000Z' });
assert.deepEqual(lastDecision(approved), { by: 'TGĐ', at: '2026-12-18T00:00:00.000Z', note: '' });
assert.equal(lastDecision(pending), null);
const rejected = withStatus(pending, 'REJECTED', { by: 'TGĐ', byUid: 'u-bgd' }, 'Thiếu phân tích đối thủ', { rejectReason: 'Thiếu phân tích đối thủ' });
assert.equal(lastDecision(rejected)?.note, 'Thiếu phân tích đối thủ');

// --- 3. Đối tác, chiến dịch ---
const partner: ChannelPartner = {
  ...newBase(PARTNER_KIND, { title: 'ĐL', description: 'ĐL', entity: 'MIG' }, actor, 'Thêm'),
  recordKind: PARTNER_KIND,
  partnerName: 'Đại lý Hà Nam',
  partnerType: 'DAI_LY',
  region: 'Hà Nam',
  contactName: '',
  phone: '',
  email: '',
  taxCode: '',
  planId: plan.id,
  discountPercent: 25,
  discountPolicy: '',
  targetRevenueVnd: 0,
  contractRef: '',
  partnerState: 'TIEM_NANG',
  stateLog: []
};
assert.equal(partnerIssue(partner), null);
assert.match(String(partnerIssue({ ...partner, region: '' })), /khu vực/);
assert.match(String(partnerIssue({ ...partner, discountPercent: NaN })), /Chiết khấu/);
assert.match(String(partnerIssue({ ...partner, discountPercent: 120 })), /Chiết khấu/);
assert.match(String(partnerDiscountWarning(partner, { ...approved, code: 'KHKD-1' })), /25% cao hơn mức đại lý 20%/);
assert.equal(partnerDiscountWarning({ discountPercent: 15 }, approved), null);
assert.equal(partnerDiscountWarning(partner, undefined), null);
assert.equal(checkPartnerState(partner, 'HOP_TAC', '').ok, false, 'phải qua đàm phán');
const talking = applyPartnerState(partner, 'DAM_PHAN', actor, '');
assert.equal(talking.status, 'DRAFT');
assert.equal(talking.history.length, partner.history.length, 'trạng thái hợp tác không đụng lịch sử ECN');
assert.equal(talking.stateLog.length, 1);
assert.equal(checkPartnerState(talking, 'HOP_TAC', '').ok, false, 'cần số hợp đồng');
const signed = applyPartnerState({ ...talking, contractRef: 'HĐĐL-01' }, 'HOP_TAC', actor, '');
assert.equal(checkPartnerState(signed, 'TAM_DUNG', '').ok, false, 'tạm dừng phải có lý do');
assert.equal(checkPartnerState(signed, 'TAM_DUNG', 'Nợ quá hạn').ok, true);
assert.equal(checkPartnerState(applyPartnerState(signed, 'CHAM_DUT', actor, 'x'), 'HOP_TAC', '').ok, false, 'chấm dứt là đóng');

const campaign: Campaign = {
  ...newBase(CAMPAIGN_KIND, { title: 'CD', description: 'CD', entity: 'MIG' }, actor, 'Lập'),
  recordKind: CAMPAIGN_KIND,
  campaignName: 'Ra mắt C8i',
  planId: plan.id,
  channel: 'Facebook / Zalo',
  startDate: '2027-01-01',
  endDate: '2027-01-31',
  costVnd: 200_000_000,
  leads: 0,
  orders: 0,
  revenueVnd: 0,
  resultNote: '',
  campaignState: 'DANG_CHAY'
};
assert.equal(campaignIssue(campaign), null);
assert.match(String(campaignIssue({ ...campaign, endDate: '2026-12-01' })), /kết thúc/);
assert.equal(checkCampaignState(campaign, 'DA_KET_THUC').ok, false, 'kết thúc phải có kết quả');
const doneCampaign = withEdits(campaign, { leads: 400, orders: 40, revenueVnd: 60_000_000, campaignState: 'DA_KET_THUC' as const });
assert.equal(checkCampaignState({ ...campaign, leads: 400 }, 'DA_KET_THUC').ok, true);
assert.deepEqual(campaignMetrics(doneCampaign), { costPerLead: 500_000, conversionPercent: 10, roas: 0.3 });
assert.deepEqual(campaignMetrics({ costVnd: 0, leads: 0, orders: 0, revenueVnd: 0 }), { costPerLead: null, conversionPercent: null, roas: null });
const second = { ...campaign, id: 'c2', costVnd: 150_000_000, revenueVnd: 0, leads: 0, orders: 0 };
const cancelled = { ...campaign, id: 'c3', costVnd: 999_000_000, campaignState: 'HUY' as const };
const prog = planProgress(approved, [doneCampaign, second, cancelled], [signed]);
assert.equal(prog.spentVnd, 350_000_000, 'chiến dịch hủy không tính');
assert.equal(prog.overBudget, true);
assert.equal(prog.budgetUsedPercent, 116.7);
assert.equal(prog.revenuePercent, 1);
assert.equal(prog.activePartners, 1);

// --- 4. Phản hồi và lộ trình ---
const feedback: CustomerFeedback = {
  ...newBase(FEEDBACK_KIND, { title: 'PH', description: 'Mất tín hiệu trong hầm', entity: 'MIG' }, actor, 'Ghi nhận'),
  recordKind: FEEDBACK_KIND,
  customerName: 'Taxi Hà Nội',
  productName: 'Định vị C8i',
  category: 'LOI_KY_THUAT',
  severity: 'CAO',
  source: 'CSKH',
  roadmapLog: []
};
assert.equal(feedbackStage(feedback), 'GHI_NHAN');
assert.equal(checkForwardFeedback(feedback, tech).ok, false);
assert.equal(checkForwardFeedback({ ...feedback, productName: '' }, cn1).ok, false);
assert.equal(checkForwardFeedback(feedback, cn1).ok, true);
const forwarded = forwardFeedback(feedback, actor);
assert.equal(forwarded.status, 'PENDING_APPROVAL');
assert.equal(forwarded.history.length, 2);
assert.equal(feedbackStage(forwarded), 'CHO_XEM_XET');
assert.equal(checkRoadmapUpdate(forwarded, cn1, 'DUA_VAO_LO_TRINH', 'v1.5').ok, false, 'CN1 không cập nhật lộ trình');
assert.equal(checkRoadmapUpdate(forwarded, tech, 'DUA_VAO_LO_TRINH', '').ok, false, 'phải có mốc dự kiến');
assert.equal(checkRoadmapUpdate(forwarded, tech, 'DUA_VAO_LO_TRINH', 'FW 1.5 – Q1/2027').ok, true);
assert.equal(checkCloseFeedback(forwarded, techHead, 'APPROVED', 'FW 1.5').ok, false, 'chưa vào lộ trình thì chưa phát hành');
const planned = updateRoadmap(forwarded, 'DUA_VAO_LO_TRINH', { by: 'Kỹ sư', byUid: 'u-tech' }, { targetRelease: 'FW 1.5 – Q1/2027', techOwner: 'Kỹ sư', techNote: 'Tăng độ nhạy GNSS' });
assert.equal(planned.status, 'PENDING_APPROVAL');
assert.equal(planned.history.length, forwarded.history.length, 'cập nhật lộ trình không thêm lịch sử ECN');
assert.equal(planned.roadmapLog.length, 1);
assert.equal(feedbackStage(planned), 'DUA_VAO_LO_TRINH');
assert.equal(checkCloseFeedback(planned, tech, 'APPROVED', 'FW 1.5').ok, false, 'nhân viên Ban CN không chốt');
assert.equal(checkCloseFeedback(planned, techHead, 'APPROVED', '').ok, false);
assert.equal(checkCloseFeedback(planned, techHead, 'APPROVED', 'FW 1.5').ok, true);
assert.equal(checkCloseFeedback(forwarded, techHead, 'REJECTED', 'Ngoài phạm vi phần cứng').ok, true);
assert.equal(feedbackStage(withStatus(planned, 'APPROVED', actor)), 'DA_PHAT_HANH');
assert.equal(feedbackStage(withStatus(planned, 'REJECTED', actor)), 'KHONG_DUA_VAO');

assert.equal(severityFromCsat(1), 'CAO');
assert.equal(severityFromCsat(3), 'TRUNG_BINH');
assert.equal(severityFromCsat(5), 'THAP');
assert.equal(severityFromCsat(undefined), 'TRUNG_BINH');
const care = [
  { id: 'care-1', code: 'CS-1', customerName: 'A', careType: 'CSAT_SURVEY', csatScore: 2, feedbackSummary: 'App chậm', careDate: '2026-12-01' },
  { id: 'care-2', code: 'CS-2', customerName: 'B', careType: 'CSAT_SURVEY', csatScore: 5, feedbackSummary: 'Tốt', careDate: '2026-12-02' },
  { id: 'care-3', code: 'CS-3', customerName: 'C', careType: 'COMPLAINT', feedback: 'Lắp sai', careDate: '2026-12-03' },
  { id: 'care-4', code: 'CS-4', customerName: 'D', careType: 'CARE_PLAN', csatScore: 3, careDate: '2026-12-04' }
];
assert.deepEqual(careCandidates(care, []).map((c) => c.id), ['care-3', 'care-1'], 'khiếu nại hoặc CSAT thấp có nội dung, mới nhất trước');
assert.deepEqual(careCandidates(care, [{ careRecordId: 'care-3' }]).map((c) => c.id), ['care-1'], 'đã chuyển thì không gợi ý lại');
const fromCare = feedbackDraftFromCare(care[2]);
assert.equal(fromCare.severity, 'CAO');
assert.equal(fromCare.content, 'Lắp sai');
assert.equal(fromCare.careRecordId, 'care-3');
assert.equal(fromCare.source, 'CSKH');
assert.equal(feedbackDraftFromCare(care[0]).csatScore, 2);

const byProduct = feedbackByProduct([forwarded, { ...feedback, id: 'f2', category: 'TINH_NANG_MOI', severity: 'THAP', status: 'APPROVED' }, { ...feedback, productName: 'Bếp từ' }]);
assert.equal(byProduct[0].productName, 'Định vị C8i');
assert.equal(byProduct[0].total, 2);
assert.equal(byProduct[0].high, 1);
assert.equal(byProduct[0].open, 1);
assert.equal(byProduct[0].byCategory.TINH_NANG_MOI, 1);

// --- Lưu đồ ---
const flow = branch1Flow([delivered, approved, pending, signed, talking, doneCampaign, campaign, forwarded, feedback, { recordKind: 'PRODUCT_IDEA' }]);
const step = (key: string) => flow.find((s) => s.key === key)!;
assert.equal(flow.length, 7);
assert.equal(step('TIEP_NHAN').waiting, 1);
assert.equal(step('DUYET').waiting, 1);
assert.equal(step('DUYET').done, 1);
assert.equal(step('DOI_TAC').waiting, 1);
assert.equal(step('DOI_TAC').done, 1);
assert.equal(step('QUANG_BA').waiting, 1);
assert.equal(step('QUANG_BA').done, 1);
assert.equal(step('PHAN_HOI').waiting, 1);
assert.equal(step('LO_TRINH').waiting, 1);

console.log('branch1.test.ts: OK');
