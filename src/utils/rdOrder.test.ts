import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { ContractResearchMilestone } from '../types/erp';
import { acceptMilestone } from './contractModel';
import {
  NPI_DEMO_NOTICE,
  appendMilestone,
  canReviewMilestone,
  isRdOrderType,
  orderDeskContracts,
  orderDeskRole,
  parseEvidenceLinks,
  rdContractModelIssue,
  reviewMilestone,
  showOrderDesk
} from './rdOrder';

const user = (role: string, departmentCode: string, entity = 'MIG', status = 'ACTIVE') =>
  ({ role, departmentCode, entity, status }) as never;

// ---- Bắt buộc chọn loại hình cho đơn R&D ----
assert.equal(isRdOrderType('NGHIEN_CUU_PHAT_TRIEN'), true);
assert.equal(isRdOrderType('DON_PHAT_TRIEN'), true);
assert.equal(isRdOrderType('SAN_PHAM_CU'), false);
assert.equal(isRdOrderType(undefined), false);
assert.match(rdContractModelIssue({ orderType: 'NGHIEN_CUU_PHAT_TRIEN' }), /phải chọn loại hình/);
assert.match(rdContractModelIssue({ orderType: 'DON_PHAT_TRIEN', contractModel: 'xyz' as never }), /phải chọn loại hình/);
assert.equal(rdContractModelIssue({ orderType: 'NGHIEN_CUU_PHAT_TRIEN', contractModel: 'GIAI_PHAP_DE_TAI' }), '');
assert.equal(rdContractModelIssue({ orderType: 'SAN_PHAM_MOI' }), '', 'đơn không phải R&D thì không bắt');
assert.equal(rdContractModelIssue({}), '');
// Hợp đồng cũ chưa chép loại đơn: lấy loại đơn của cơ hội.
assert.match(rdContractModelIssue({}, 'DON_PHAT_TRIEN'), /phải chọn loại hình/);

// ---- Bằng chứng: đường link ----
assert.deepEqual(parseEvidenceLinks(''), { ok: true, value: [] });
assert.deepEqual(parseEvidenceLinks(' https://drive.google.com/a \n\nhttps://drive.google.com/a\nhttp://x.vn/b '), {
  ok: true,
  value: ['https://drive.google.com/a', 'http://x.vn/b']
});
assert.equal(parseEvidenceLinks('không phải link').ok, false);
assert.equal(parseEvidenceLinks('javascript:alert(1)').ok, false);
assert.equal(parseEvidenceLinks('ftp://x.vn/a').ok, false);
assert.equal(parseEvidenceLinks(`https://x.vn/${'a'.repeat(600)}`).ok, false);
assert.equal(parseEvidenceLinks(Array.from({ length: 11 }, (_, i) => `https://x.vn/${i}`).join('\n')).ok, false);

// ---- Mốc: chỉ đổi đúng mốc đang chỉnh, áp trên bản mới nhất ----
const base = (id: string, extra: Partial<ContractResearchMilestone> = {}): ContractResearchMilestone => ({
  id,
  title: id,
  deliverable: 'Báo cáo',
  budgetVnd: 100,
  dueDate: '2026-12-31',
  status: 'DANG_LAM',
  createdAt: 't0',
  createdByUid: 'kd',
  ...extra
});
// Người A đang xem [m1, m2]; trong lúc đó người B nghiệm thu m2 và thêm m3 trên máy chủ.
const latest = [base('m1'), base('m2', { status: 'DA_NGHIEM_THU', acceptedByUid: 'b' }), base('m3')];
const reviewed = reviewMilestone(latest, 'm1', { note: '  Đã thử mẫu lần 1 ', evidenceText: 'https://drive.google.com/x' }, 'a', 't1');
assert.ok(reviewed.ok);
if (reviewed.ok) {
  assert.equal(reviewed.value.length, 3, 'không mất mốc m3 người khác vừa thêm');
  assert.equal(reviewed.value[1].status, 'DA_NGHIEM_THU', 'không ghi đè nghiệm thu của người khác');
  assert.deepEqual(reviewed.value[1], latest[1]);
  assert.deepEqual(reviewed.value[2], latest[2]);
  assert.equal(reviewed.value[0].reviewNote, 'Đã thử mẫu lần 1');
  assert.deepEqual(reviewed.value[0].evidenceLinks, ['https://drive.google.com/x']);
  assert.equal(reviewed.value[0].reviewedByUid, 'a');
  assert.equal(reviewed.value[0].reviewedAt, 't1');
}
assert.equal(reviewMilestone(latest, 'm2', { note: 'x', evidenceText: '' }, 'a', 't').ok, false, 'mốc đã nghiệm thu thì khóa');
assert.equal(reviewMilestone(latest, 'gone', { note: 'x', evidenceText: '' }, 'a', 't').ok, false, 'mốc đã bị xóa');
assert.equal(reviewMilestone(latest, 'm1', { note: 'x'.repeat(2001), evidenceText: '' }, 'a', 't').ok, false);
assert.equal(reviewMilestone(latest, 'm1', { note: 'x', evidenceText: 'abc' }, 'a', 't').ok, false);

const appended = appendMilestone(latest, base('m4'));
assert.ok(appended.ok && appended.value.map((item) => item.id).join() === 'm1,m2,m3,m4');
assert.equal(appendMilestone(latest, base('m3')).ok, false);
// Nghiệm thu trên bản mới nhất: giữ nhận xét người khác vừa ghi.
if (reviewed.ok) {
  const accepted = acceptMilestone(reviewed.value, 'm3', 'head', 't2');
  assert.ok(accepted.ok && accepted.value[0].reviewNote === 'Đã thử mẫu lần 1');
}

assert.equal(canReviewMilestone(user('STAFF', 'KHOI_RD_CONG_NGHE'), 'MIG'), true);
assert.equal(canReviewMilestone(user('STAFF', 'KHOI_RD_CONG_NGHE', 'MVN'), 'MIG'), false);
assert.equal(canReviewMilestone(user('STAFF', 'KHOI_RD_CONG_NGHE', 'MIG', 'LOCKED'), 'MIG'), false);
assert.equal(canReviewMilestone(user('STAFF', 'PHONG_KINH_DOANH'), 'MIG'), true);
assert.equal(canReviewMilestone(user('STAFF', 'PHONG_QA_QC'), 'MIG'), false);
assert.equal(canReviewMilestone(user('SUPREME_ADMIN', ''), 'MSG'), true);

// ---- Bàn phối hợp KD06 cho Ban Công nghệ, QA, Sản xuất ----
assert.equal(orderDeskRole(user('STAFF', 'KHOI_RD_CONG_NGHE')), 'RD');
assert.equal(orderDeskRole(user('STAFF', 'PHONG_QA_QC')), 'QA');
assert.equal(orderDeskRole(user('STAFF', 'KHOI_SAN_XUAT_MES')), 'SX');
assert.equal(orderDeskRole(user('STAFF', 'BAN_TONG_GIAM_DOC')), 'BOARD');
assert.equal(orderDeskRole(user('STAFF', 'PHONG_KINH_DOANH')), null, 'Kinh doanh đã có KD06');
assert.equal(orderDeskRole(user('STAFF', 'PHONG_QA_QC', 'MIG', 'LOCKED')), null);
assert.equal(orderDeskRole({ ...(user('STAFF', 'PHONG_QA_QC') as object), accountKind: 'CUSTOMER' } as never), null);
assert.equal(orderDeskRole(null), null);
assert.equal(showOrderDesk(user('STAFF', 'KHOI_RD_CONG_NGHE'), '06_RD_NPI'), true);
assert.equal(showOrderDesk(user('STAFF', 'KHOI_RD_CONG_NGHE'), '12_CHAT_LUONG'), false);
assert.equal(showOrderDesk(user('STAFF', 'PHONG_QA_QC'), '12_CHAT_LUONG'), true);
assert.equal(showOrderDesk(user('STAFF', 'KHOI_SAN_XUAT_MES'), '11_THUC_HIEN_SX'), true);
assert.equal(showOrderDesk(user('STAFF', 'KHOI_SAN_XUAT_MES'), '06_RD_NPI'), false);

const contracts = [
  { id: 'c-rd', orderType: 'NGHIEN_CUU_PHAT_TRIEN' as const },
  { id: 'c-spec', contractModel: 'THIET_KE_THEO_DAC_TA' as const },
  { id: 'c-plan', orderType: 'SAN_PHAM_CU' as const },
  { id: 'c-none', orderType: 'SAN_PHAM_MOI' as const }
];
const approved = new Set(['c-plan']);
const ids = (role: Parameters<typeof orderDeskContracts>[0]) => orderDeskContracts(role, contracts, approved).map((c) => c.id).join();
assert.equal(ids('RD'), 'c-rd,c-spec,c-plan');
assert.equal(ids('QA'), 'c-plan');
assert.equal(ids('SX'), 'c-plan');
assert.equal(ids('BOARD'), 'c-rd,c-spec,c-plan');
assert.equal(ids(null), '');

// ---- Gắn kết giao diện ----
const dashboard = readFileSync(new URL('../components/admin/AdminDashboard.tsx', import.meta.url), 'utf8');
const npiStart = dashboard.indexOf("{/* 06: R&D VA NPI (QUY TRINH 8 GIAI DOAN) */}");
assert.ok(npiStart > 0, 'màn hình NPI 8 giai đoạn');
const npiBlock = dashboard.slice(npiStart, npiStart + 600);
assert.match(npiBlock, /<DemoDataBanner message=\{NPI_DEMO_NOTICE\} \/>/, 'NPI 8 giai đoạn phải có dải Dữ liệu minh họa');
assert.match(NPI_DEMO_NOTICE, /^Dữ liệu minh họa/);
assert.match(dashboard, /<RdOrderDeskPanel subsystem=\{activeSubsystem\}/);

const modelPanel = readFileSync(new URL('../components/erp/ContractModelPanel.tsx', import.meta.url), 'utf8');
assert.ok(modelPanel.includes('saveResearchMilestones('), 'mốc đề tài lưu bằng giao dịch đọc-rồi-ghi');
assert.ok(!/write\(\{\s*researchMilestones/.test(modelPanel), 'không ghi đè cả danh sách mốc từ bản đang xem');

const sales = readFileSync(new URL('../components/erp/SalesProcessPanel.tsx', import.meta.url), 'utf8');
assert.ok(sales.includes('rdContractModelIssue(contract, lead?.orderType)'), 'lập kế hoạch đơn R&D phải có loại hình');

console.log('rdOrder.test.ts: ok');
