import assert from 'node:assert/strict';
import { isPlainEcn } from './ecnKinds';
import { handoverIssue } from './branch1';
import type { ProductIdea } from './productIdeas';
import {
  CHAIN_STEPS,
  DEV_GATES,
  PACKAGE_TEMPLATE,
  READINESS_ITEMS,
  addIssue,
  addSpend,
  addWeekly,
  budgetSummary,
  canRunDevProject,
  canViewDevChain,
  chainCounts,
  chainRowOf,
  chainRows,
  checkSubmitClose,
  closeIssue,
  confirmItem,
  confirmItemIssue,
  gateIdOf,
  gateOpenIssue,
  handoverFromProject,
  handoverIdOf,
  handoverOpenIssue,
  isTtPtspMember,
  isoWeek,
  issueIssue,
  newDevProject,
  newProjectGate,
  newReadiness,
  normalizePackage,
  openProjectIssue,
  packageIssue,
  packageOverdue,
  projectIdOf,
  projectPercent,
  readinessIdOf,
  readinessOpenIssue,
  readinessSubmitIssue,
  spendIssue,
  suggestedProposal,
  weeklyIssue,
  weeklyMissing,
  withStatus,
  type DevProject,
  type LaunchReadiness
} from './productDevChain';

const NOW = '2026-12-18T03:00:00.000Z';
const actor = { by: 'Khánh', byUid: 'u-khanh', at: NOW };

const idea = (over: Partial<ProductIdea> = {}): ProductIdea => ({
  id: 'idea-1',
  code: 'YT-1',
  recordKind: 'PRODUCT_IDEA',
  title: 'Định vị C9',
  productCode: '',
  description: 'Theo dõi xe máy',
  status: 'APPROVED',
  entity: 'MIG',
  buyerGroup: 'Chủ xe',
  targetMarket: 'VN',
  source: 'Khảo sát',
  reason: 'Nhu cầu lớn',
  requestedBy: 'KD',
  requestedByUid: 'u-kd',
  receivedAt: '2026-11-01',
  stage: 'PHUONG_AN',
  screeningNote: 'ok',
  history: [],
  stageLog: [],
  updatedAt: NOW,
  ...over
});

// ---------- Mã hồ sơ ----------
assert.equal(projectIdOf('idea-1'), 'pdp-idea-1');
assert.equal(gateIdOf('idea-1', 'MAU'), 'pdg-idea-1-MAU');
assert.equal(readinessIdOf('idea-1'), 'pdr-idea-1');
assert.equal(handoverIdOf('idea-1'), 'pdh-idea-1');
assert.equal(CHAIN_STEPS.length, 10);
assert.deepEqual(DEV_GATES, ['THIET_KE', 'MAU', 'TRIAL', 'HANG_LOAT']);
// Hồ sơ mới không lẫn vào danh sách ECN thường.
assert.equal(isPlainEcn({ recordKind: 'PRODUCT_DEV_PROJECT' }), false);
assert.equal(isPlainEcn({ recordKind: 'LAUNCH_READINESS' }), false);

// ---------- Quyền (giao diện) ----------
const tt = { role: 'STAFF', departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Trung tâm nghiên cứu phát triển sản phẩm', entity: 'MIG', status: 'ACTIVE' };
const banCn = { role: 'STAFF', departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', entity: 'MIG', status: 'ACTIVE' };
const kd = { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh', entity: 'MIG', status: 'ACTIVE' };
const qlsx = { role: 'STAFF', departmentCode: 'KHOI_SAN_XUAT_MES', departmentName: 'Quản lý sản xuất', entity: 'MIG', status: 'ACTIVE' };
assert.equal(isTtPtspMember(tt), true);
assert.equal(isTtPtspMember({ ...tt, departmentName: 'Trung tâm Nghiên cứu PTSP' }), true, 'tên gọi khác của đơn vị');
assert.equal(isTtPtspMember({ ...kd, departmentCode: 'TT_NC_PTSP' }), true, 'mã đơn vị mới của phần A');
assert.equal(isTtPtspMember(banCn), false);
// Phòng mới TT_NC_PTSP (Trưởng TT là vai trò trưởng phòng), kiêm nhiệm TT còn hạn / hết hạn.
const ttNew = { role: 'DEPT_HEAD', departmentCode: 'TT_NC_PTSP', departmentName: 'Trung tâm nghiên cứu phát triển sản phẩm', entity: 'MIG', status: 'ACTIVE' };
assert.equal(isTtPtspMember(ttNew), true);
assert.equal(canRunDevProject(ttNew), true);
assert.equal(canViewDevChain(ttNew), true);
assert.equal(isTtPtspMember({ ...qlsx, extraDeptUntil: { TT_NC_PTSP: Date.now() + 3_600_000 } } as never), true, 'kiêm nhiệm TT còn hạn');
assert.equal(isTtPtspMember({ ...qlsx, extraDeptUntil: { TT_NC_PTSP: Date.now() - 1000 } } as never), false, 'kiêm nhiệm TT hết hạn');
assert.equal(isTtPtspMember({ ...ttNew, status: 'LOCKED' }), false);
assert.equal(canRunDevProject(tt), true);
assert.equal(canRunDevProject(banCn), true);
assert.equal(canRunDevProject(kd), false);
assert.equal(canViewDevChain(kd), true);
assert.equal(canViewDevChain(qlsx), false);
assert.equal(canRunDevProject({ ...tt, status: 'LOCKED' }), false);

// ---------- Mở dự án ----------
const input = { productCode: 'MIG-C9', leadName: 'Khánh', startDate: '2026-12-21', endDate: '2027-06-30', budgetPlannedVnd: 500_000_000 };
assert.match(String(openProjectIssue(idea({ status: 'PENDING_APPROVAL' }), input)), /duyệt Go/);
assert.match(String(openProjectIssue(idea(), { ...input, productCode: '' })), /mã sản phẩm/);
assert.match(String(openProjectIssue(idea(), { ...input, productCode: 'A/B' })), /dấu/);
assert.match(String(openProjectIssue(idea(), { ...input, leadName: ' ' })), /chủ nhiệm/);
assert.match(String(openProjectIssue(idea(), { ...input, endDate: '2026-01-01' })), /sau ngày bắt đầu/);
assert.match(String(openProjectIssue(idea({ id: 'bad/id' }), input)), /không hợp lệ/);
assert.equal(openProjectIssue(idea(), input), null);

const project = newDevProject(idea(), input, actor);
assert.equal(project.id, 'pdp-idea-1');
assert.equal(project.ideaId, 'idea-1');
assert.equal(project.status, 'DRAFT');
assert.equal(project.history.length, 1);
assert.equal(project.history[0].byUid, 'u-khanh');
assert.equal(project.packages.length, PACKAGE_TEMPLATE.length);
assert.equal(project.packages[0].startDate, '2026-12-21');
assert.equal(project.packages[0].dueDate, '2027-01-31', '6 tuần');
assert.equal(project.packages[1].startDate, '2027-02-01', 'gói sau nối tiếp gói trước');
assert.ok(project.packages.every((p) => packageIssue({ ...p, ownerName: 'x' }) === null), 'mẫu đủ hạn, đầu ra');
assert.ok(project.title.length <= 300 && project.code.length <= 64);

// ---------- Gói việc, tiến độ, quá hạn ----------
assert.match(String(packageIssue({ name: 'Thiết kế', ownerName: 'A', dueDate: '2027-01-01', output: '' })), /đầu ra/);
assert.match(String(packageIssue({ name: 'Thiết kế', ownerName: '', ownerUnit: '', dueDate: '2027-01-01', output: 'x' })), /chủ trì/);
assert.match(String(packageIssue({ name: 'X', ownerName: 'A', startDate: '2027-02-01', dueDate: '2027-01-01', output: 'x' })), /hạn phải sau/);
const done = normalizePackage({ ...project.packages[0], percent: 140 }, NOW);
assert.equal(done.percent, 100);
assert.equal(done.doneAt, NOW);
assert.equal(normalizePackage({ ...project.packages[0], percent: -5, milestone: 'LAU' as never }).milestone, '');
assert.equal(packageOverdue({ percent: 50, dueDate: '2026-12-01' }, '2026-12-18'), true);
assert.equal(packageOverdue({ percent: 100, dueDate: '2026-12-01' }, '2026-12-18'), false);
assert.equal(projectPercent({ packages: [{ ...done }, { ...done, percent: 0 }] }), 50);
assert.equal(projectPercent({ packages: [] }), 0);

// ---------- Cập nhật tuần ----------
assert.equal(isoWeek(new Date(2026, 11, 18)), '2026-W51');
assert.equal(isoWeek(new Date(2027, 0, 1)), '2026-W53');
assert.match(String(weeklyIssue({ week: '2026-51', done: 'x' })), /tuần/);
assert.match(String(weeklyIssue({ week: '2026-W51', done: '' })), /đã làm/);
let p2 = addWeekly(project, { week: '2026-W51', done: 'Chốt spec', blockers: '', next: 'Vẽ mạch' }, actor);
p2 = addWeekly(p2, { week: '2026-W51', done: 'Chốt spec v2', blockers: '', next: '' }, actor);
assert.equal(p2.weekly.length, 1, 'cùng tuần thì thay bản cũ');
assert.equal(p2.weekly[0].done, 'Chốt spec v2');
assert.equal(p2.history, project.history, 'sửa nội dung giữ nguyên lịch sử');
assert.equal(p2.status, 'DRAFT');
assert.equal(weeklyMissing(p2, new Date(2026, 11, 18)), null);
assert.equal(weeklyMissing(p2, new Date(2026, 11, 25)), '2026-W52');

// ---------- Vấn đề / rủi ro ----------
assert.match(String(issueIssue({ text: 'x', ownerName: '', dueDate: '2027-01-01' })), /người xử lý/);
const p3 = addIssue(p2, { kind: 'RUI_RO', text: 'Chip khan hàng', impact: 'Trễ 4 tuần', ownerName: 'Mua hàng', dueDate: '2026-12-10', action: 'Tìm MPN thay thế', level: 'Trưởng Ban CN' }, NOW);
assert.equal(p3.issues.length, 1);
assert.equal(p3.issues[0].kind, 'RUI_RO');
const p4 = closeIssue(p3, p3.issues[0].id, 'Đã có MPN thay thế', NOW);
assert.equal(p4.issues[0].closedAt, NOW);
assert.equal(closeIssue(p4, p4.issues[0].id, 'lần hai', '2027-01-01').issues[0].resolution, 'Đã có MPN thay thế', 'đóng rồi không ghi đè');

// ---------- Kinh phí ----------
assert.match(String(spendIssue({ item: 'Mạch mẫu', amountVnd: 0, date: '2026-12-18' })), /lớn hơn 0/);
const p5 = addSpend(addSpend(p4, { date: '2026-12-18', item: 'Mạch mẫu', amountVnd: 300_000_000, by: 'Khánh' }, NOW), { date: '2026-12-19', item: 'Khuôn', amountVnd: 250_000_000, by: 'Khánh' }, NOW);
assert.deepEqual(budgetSummary(p5), { planned: 500_000_000, spent: 550_000_000, remaining: -50_000_000, percent: 110, over: true });
assert.deepEqual(budgetSummary({ budgetPlannedVnd: 0, spends: [] }), { planned: 0, spent: 0, remaining: 0, percent: 0, over: false });

// ---------- Đóng / dừng ----------
assert.match(String((checkSubmitClose(project, 'HOAN_THANH', '', false) as { reason: string }).reason), /chuyển giao/);
assert.match(String((checkSubmitClose(project, 'DUNG', ' ', false) as { reason: string }).reason), /lý do/);
assert.equal(checkSubmitClose(project, 'DUNG', 'Thị trường đổi', false).ok, true);
const pending = withStatus(project, 'PENDING_APPROVAL', actor, 'Dừng', { closeKind: 'DUNG' as const });
assert.equal(pending.history.length, 2);
assert.equal(pending.history[1].from, 'DRAFT');
assert.equal(pending.history[1].to, 'PENDING_APPROVAL');
assert.equal(checkSubmitClose(pending, 'DUNG', 'x', false).ok, false);

// ---------- Mốc: mốc sau chỉ mở khi mốc trước đã Go ----------
const ideaRec = idea();
let records: Array<Record<string, unknown>> = [ideaRec as never];
assert.match(String(gateOpenIssue(records, 'idea-1', 'THIET_KE')), /Chưa mở dự án/);
records = [...records, project as never];
assert.equal(gateOpenIssue(records, 'idea-1', 'THIET_KE'), null);
assert.match(String(gateOpenIssue(records, 'idea-1', 'MAU')), /Thiết kế chưa Go/);
assert.match(String(gateOpenIssue(records, 'idea-1', 'RELEASE_DV')), /không thuộc/);
const gateDesign = newProjectGate(project, 'THIET_KE', { description: 'Spec v1', proposal: 'GO', conditions: '', needsBoard: false }, actor);
assert.equal(gateDesign.id, 'pdg-idea-1-THIET_KE');
assert.equal(gateDesign.ideaId, 'idea-1');
assert.equal(gateDesign.productCode, 'MIG-C9');
assert.equal(gateDesign.recordKind, 'GATE_REVIEW');
records = [...records, gateDesign as never];
assert.match(String(gateOpenIssue(records, 'idea-1', 'THIET_KE')), /đã có biên bản/);
assert.match(String(gateOpenIssue(records, 'idea-1', 'MAU')), /chưa Go/);
records = records.map((r) => (r.id === gateDesign.id ? { ...r, status: 'APPROVED' } : r));
assert.equal(gateOpenIssue(records, 'idea-1', 'MAU'), null);

// ---------- Dòng luồng ----------
const row = (recs: Array<Record<string, unknown>>, ideaId = 'idea-1', today = '2026-12-18') =>
  chainRowOf(recs.find((r) => r.id === ideaId) as unknown as ProductIdea, recs as never, today);
assert.equal(row([idea({ status: 'DRAFT', stage: 'SANG_LOC' }) as never]).step, 'Y_TUONG');
const deciding = row([idea({ status: 'PENDING_APPROVAL' }) as never]);
assert.equal(deciding.step, 'CHU_TRUONG');
assert.equal(deciding.waitingDecision, true);
assert.equal(deciding.holder, 'Ban Tổng Giám đốc');
const stopped = row([idea({ status: 'REJECTED', outcome: 'DUNG', rejectReason: 'Không khả thi' }) as never]);
assert.equal(stopped.stopped, true);
assert.equal(stopped.stopNote, 'Không khả thi');
assert.equal(row([ideaRec as never]).step, 'DU_AN');
const atMau = row(records);
assert.equal(atMau.step, 'MAU');
assert.equal(atMau.dueDate, project.packages[1].dueDate, 'hạn lấy từ gói việc gắn mốc');
assert.equal(atMau.holder, 'Trung tâm Nghiên cứu PTSP', 'chưa điền người chủ trì thì lấy đơn vị');
// Biên bản lập ngoài dự án (mã khác) không được tính vào chuỗi.
const stray = { ...gateDesign, id: 'gate-999', milestone: 'MAU', status: 'APPROVED' };
assert.equal(row([...records, stray as never]).step, 'MAU');
// Quá hạn: gói việc + vấn đề mở.
const lateProject: DevProject = addIssue({ ...project, packages: project.packages.map((p, i) => (i === 0 ? { ...p, dueDate: '2026-12-01' } : p)) }, { kind: 'VAN_DE', text: 'Thiếu mẫu', impact: '', ownerName: 'A', dueDate: '2026-12-05', action: '', level: '' }, NOW);
const lateRow = row(records.map((r) => (r.id === project.id ? (lateProject as never) : r)));
assert.equal(lateRow.overdue.length, 2);
assert.deepEqual(lateRow.overdue.map((o) => o.kind).sort(), ['GOI_VIEC', 'VAN_DE']);
// Mốc đang chờ quyết định: người giữ việc là người quyết định.
const waitMau = newProjectGate(project, 'MAU', { description: 'Mẫu', proposal: 'GO', conditions: '', needsBoard: true }, actor);
const waitRow = row([...records, { ...waitMau, status: 'PENDING_APPROVAL' } as never]);
assert.equal(waitRow.waitingDecision, true);
assert.equal(waitRow.holder, 'Ban Tổng Giám đốc');

// ---------- Họp sẵn sàng ----------
const allGo = [...records.filter((r) => r.id !== gateDesign.id), ...DEV_GATES.map((m) => ({ ...newProjectGate(project, m, { description: 'x', proposal: 'GO', conditions: '', needsBoard: false }, actor), status: 'APPROVED' }))] as Array<Record<string, unknown>>;
assert.match(String(readinessOpenIssue(records, 'idea-1')), /hàng loạt chưa Go/);
assert.equal(readinessOpenIssue(allGo, 'idea-1'), null);
assert.equal(row(allGo).step, 'SAN_SANG');
const ready = newReadiness(project, actor, '2027-05-01');
assert.equal(ready.id, 'pdr-idea-1');
assert.equal(ready.items.length, READINESS_ITEMS.length);
assert.ok(['SPEC', 'GIA', 'BOM', 'NANG_LUC', 'CHAT_LUONG', 'TON_KHO', 'LISTING', 'MARKETING'].every((k) => ready.items.some((i) => i.key === k)), 'đủ 8 mục bắt buộc');
assert.equal(ready.needsBoard, true);
assert.match(String(readinessSubmitIssue(ready)), /chưa có người xác nhận/);
assert.match(String(confirmItemIssue({ state: 'DAT', confirmedBy: '', note: '', ownerName: '', dueDate: '' })), /người xác nhận/);
assert.match(String(confirmItemIssue({ state: 'CHUA_DAT', confirmedBy: 'A', note: '', ownerName: '', dueDate: '' })), /hạn đóng/);
assert.match(String(confirmItemIssue({ state: 'KHONG_AP_DUNG', confirmedBy: 'A', note: '', ownerName: '', dueDate: '' })), /lý do/);
let filled: LaunchReadiness = ready;
for (const item of ready.items) filled = confirmItem(filled, item.key, { state: 'DAT', confirmedBy: 'Trưởng đơn vị', note: '', ownerName: 'x', dueDate: 'y' }, actor);
assert.equal(filled.items[0].ownerName, '', 'Đạt thì không giữ người/hạn của điều kiện mở');
assert.equal(filled.items[0].recordedByUid, 'u-khanh');
assert.equal(readinessSubmitIssue(filled), null);
const withOpen = confirmItem(filled, 'TON_KHO', { state: 'CHUA_DAT', confirmedBy: 'Mua hàng', note: 'Thiếu 2 tuần hàng', ownerName: 'Mua hàng', dueDate: '2027-05-10' }, actor);
assert.equal(suggestedProposal(withOpen.items), 'GO_CO_DIEU_KIEN');
assert.match(String(readinessSubmitIssue(withOpen)), /Go có điều kiện/);
assert.equal(readinessSubmitIssue({ ...withOpen, proposal: 'GO_CO_DIEU_KIEN' }), null);
assert.match(String(readinessSubmitIssue({ ...filled, meetingDate: '' })), /ngày họp/);
const lateCond = row([...allGo, { ...withOpen, status: 'PENDING_APPROVAL' } as never], 'idea-1', '2027-06-01');
assert.equal(lateCond.waitingDecision, true);
assert.ok(lateCond.overdue.some((o) => o.kind === 'DIEU_KIEN'));

// ---------- Chuyển giao ----------
assert.match(String(handoverOpenIssue(allGo, 'idea-1')), /chưa Go/);
const readyGo = [...allGo, { ...withOpen, proposal: 'GO_CO_DIEU_KIEN', status: 'APPROVED', decision: 'GO_CO_DIEU_KIEN' } as never];
assert.equal(handoverOpenIssue(readyGo, 'idea-1'), null);
assert.equal(row(readyGo).step, 'CHUYEN_GIAO');
const mass = allGo.find((r) => r.id === gateIdOf('idea-1', 'HANG_LOAT')) as never;
const handover = handoverFromProject(project, withOpen, mass, { version: 'HW1/FW1.0', handoverDate: '2027-05-15', teamId: 'cn1-gps-smart' }, actor);
assert.equal(handover.id, 'pdh-idea-1');
assert.equal(handover.recordKind, 'CN1_HANDOVER');
assert.equal(handover.productCode, 'MIG-C9');
assert.equal(handover.ideaId, 'idea-1');
assert.equal(handover.gateReviewId, 'pdg-idea-1-HANG_LOAT');
assert.equal(handover.projectCode, project.code);
assert.equal(handover.status, 'DRAFT');
assert.match(handover.description, /Điều kiện còn mở: Tồn kho/);
assert.match(handover.documents, /Bộ thiết kế/);
assert.equal(handoverIssue(handover), null, 'phiếu điền sẵn đủ điều kiện giao (kể cả mã sản phẩm #200)');
const delivered = { ...handover, status: 'PENDING_APPROVAL' };
assert.equal(row([...readyGo, delivered as never]).holder, 'Chi nhánh 1 (xác nhận nhận)');
const closed = { ...handover, status: 'APPROVED', receivedAt: NOW };
const selling = row([...readyGo, closed as never]);
assert.equal(selling.step, 'DANG_BAN');
assert.equal(selling.percent, 100);

// Dự án đã duyệt dừng: dòng đánh dấu dừng ở bước đang dở.
const stoppedProject = { ...withStatus(pending, 'APPROVED', { ...actor, byUid: 'u-bgd' }, 'Đồng ý dừng'), closeNote: 'Thị trường đổi' };
const stoppedRow = row(records.map((r) => (r.id === project.id ? (stoppedProject as never) : r)));
assert.equal(stoppedRow.stopped, true);
assert.equal(stoppedRow.step, 'MAU');
assert.equal(stoppedRow.stopNote, 'Thị trường đổi');

// ---------- Danh sách và đếm ----------
const list = chainRows([...readyGo, closed as never, idea({ id: 'idea-2', code: 'YT-2', title: 'Cảm biến', status: 'DRAFT' }) as never, idea({ id: 'idea-3', code: 'YT-3', title: 'Bỏ', status: 'REJECTED', outcome: 'DUNG' }) as never, { id: 'bad/x', recordKind: 'PRODUCT_IDEA' }], '2026-12-18');
assert.equal(list.length, 3, 'bỏ ý tưởng có mã không hợp lệ');
assert.equal(list[list.length - 1].stopped, true, 'đã dừng xếp cuối');
const counts = chainCounts(list);
assert.equal(counts.DANG_BAN, 1);
assert.equal(counts.Y_TUONG, 1);
assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 2, 'không đếm dòng đã dừng');

console.log('productDevChain.test.ts: OK');
