import assert from 'node:assert/strict';
import { DEPARTMENT_DIRECTORY, INITIAL_DEPT_PERMISSIONS } from '../data/rbacSeedData';
import { SUBSYSTEMS } from '../data/migData';
import { canOpenBranch1, canWriteHandover, isTechMember } from './branch1';
import { canFreezeDesign } from './contractModel';
import { canApproveEcn } from './dutyRoles';
import { canEnterTechCost } from './productionCost';
import { assignableOrgUnits, findOrgUnitById } from './orgStructure';
import { DOC_DEPARTMENTS } from './docControl';
import { missingDeptPermissions } from './deptPermissionSetup';
import {
  TTPTSP_DEFAULT_SUBSYSTEMS,
  TTPTSP_DEPT,
  TTPTSP_DEPT_PERMISSION,
  TTPTSP_DUTIES,
  TTPTSP_DUTY_WHERE,
  TTPTSP_FUNCTIONS,
  TTPTSP_UNIT_ID,
  canProcessIdea,
  canSubmitReviewRound,
  isProductTechMember,
  isTtptspHead,
  isTtptspMember,
  ttptspLegacyAccounts,
  ttptspMembers
} from './ttptsp';
import {
  NEW_PRODUCT_LINE_PREFIX,
  PRODUCT_LINE_OPTIONS,
  ideaLeadUnitId,
  missingBusinessPlanFields,
  missingPlanFields,
  parseAmount,
  parseChannelMargins,
  parsePercent,
  readIdeaPlanForm,
  unitMarginPct
} from './productIdeaPlan';

// ---- Đơn vị và nhóm quyền
assert.equal(TTPTSP_DEPT, 'TT_NC_PTSP');
assert.equal(findOrgUnitById(TTPTSP_UNIT_ID)?.permissionDept, 'TT_NC_PTSP');
assert.ok(assignableOrgUnits('MIG').some((u) => u.id === TTPTSP_UNIT_ID));
assert.equal(DEPARTMENT_DIRECTORY.TT_NC_PTSP.name, 'Trung tâm nghiên cứu phát triển sản phẩm');
assert.ok(!/[A-ZĐ][a-zà-ỹ]+ [A-ZĐ][a-zà-ỹ]+ [A-ZĐ][a-zà-ỹ]+/.test(DEPARTMENT_DIRECTORY.TT_NC_PTSP.lead)); // không ghi tên người
assert.ok(INITIAL_DEPT_PERMISSIONS.some((p) => p.id === 'dept-perm-ttptsp' && p.deptCode === 'TT_NC_PTSP'));
assert.ok(DOC_DEPARTMENTS.some((d) => d.code === 'TT_NC_PTSP'));
// Quyền phân hệ mặc định: 06, KD04, Chi nhánh 1; mã nào cũng có thật; không có quyền duyệt cấp phòng.
for (const code of ['06_RD_NPI', 'KD04', 'CN1', '01_DIEU_HANH']) assert.ok(TTPTSP_DEFAULT_SUBSYSTEMS.includes(code), code);
const known = new Set<string>(SUBSYSTEMS.map((s) => s.code));
for (const code of TTPTSP_DEFAULT_SUBSYSTEMS) assert.ok(known.has(code), `không có phân hệ ${code}`);
assert.equal(TTPTSP_DEPT_PERMISSION.canApprove, false);
assert.equal(TTPTSP_FUNCTIONS.length, 3);
assert.equal(TTPTSP_DUTIES.length, 9);
assert.equal(TTPTSP_DUTY_WHERE.length, TTPTSP_DUTIES.length);

// ---- Thành viên, Trưởng Trung tâm (vai trò, không theo tên)
const now = Date.parse('2027-01-10T00:00:00Z');
const staff = (over: Record<string, unknown> = {}) => ({
  id: 'u',
  role: 'STAFF',
  departmentCode: 'TT_NC_PTSP',
  departmentName: 'Trung tâm nghiên cứu phát triển sản phẩm',
  entity: 'MIG',
  status: 'ACTIVE',
  accountKind: 'STAFF',
  ...over
});
assert.equal(isTtptspMember(staff(), now), true);
assert.equal(isTtptspHead(staff(), now), false);
assert.equal(isTtptspHead(staff({ role: 'DEPT_HEAD' }), now), true);
assert.equal(isTtptspMember(staff({ status: 'LOCKED' }), now), false);
assert.equal(isTtptspMember(staff({ accountKind: 'CUSTOMER' }), now), false);
// Tài khoản cũ: nhóm quyền Ban Công nghệ, tên đơn vị TT.
const legacy = staff({ departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Trung tâm R&D sản phẩm' });
assert.equal(isTtptspMember(legacy, now), true);
assert.equal(isTtptspHead({ ...legacy, role: 'DEPT_HEAD' }, now), true);
const banCn = staff({ departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', role: 'DEPT_HEAD' });
assert.equal(isTtptspMember(banCn, now), false);
assert.equal(isTtptspHead(banCn, now), false);
// Kiêm nhiệm còn hạn / hết hạn.
const sales = staff({ departmentCode: 'PHONG_KINH_DOANH', departmentName: 'Kinh doanh' });
assert.equal(isTtptspMember({ ...sales, extraDeptUntil: { TT_NC_PTSP: now + 1000 } }, now), true);
assert.equal(isTtptspMember({ ...sales, extraDeptUntil: { TT_NC_PTSP: now - 1000 } }, now), false);
assert.equal(isTtptspHead({ ...sales, extraDeptHeadUntil: { TT_NC_PTSP: now + 1000 } }, now), true);
assert.deepEqual(ttptspMembers([staff(), legacy, sales, banCn], now).length, 2);
assert.deepEqual(ttptspLegacyAccounts([staff(), legacy, sales, banCn]), [legacy]);

// ---- Ai làm các bước ý tưởng / trình đợt quý
const board = staff({ departmentCode: 'BAN_TONG_GIAM_DOC', departmentName: 'Ban Tổng Giám đốc' });
const head = staff({ role: 'DEPT_HEAD' });
assert.equal(canProcessIdea(sales, [], now), true); // TT chưa có ai: không để việc treo
assert.equal(canProcessIdea(sales, [staff()], now), false);
assert.equal(canProcessIdea(staff(), [staff()], now), true);
assert.equal(canProcessIdea(board, [staff()], now), true);
assert.equal(canSubmitReviewRound(staff(), [staff()], now), true); // chưa có Trưởng TT: thành viên trình thay
assert.equal(canSubmitReviewRound(staff(), [staff(), head], now), false);
assert.equal(canSubmitReviewRound(head, [staff(), head], now), true);
assert.equal(canSubmitReviewRound(board, [head], now), true);
assert.equal(canSubmitReviewRound(sales, [head], now), false);

// Cách chủ repo chốt (18/12/2026): người phụ trách giữ phòng chính Ban Công nghệ (Trưởng ban) và kiêm Trưởng Trung tâm;
// Giám đốc Trung tâm ở phòng TT_NC_PTSP với vai trò trưởng. Cả hai làm việc của trưởng TT; Trưởng Ban CN vẫn duyệt ECN.
const phuTrach = staff({ departmentCode: 'KHOI_RD_CONG_NGHE', departmentName: 'Ban Công nghệ', role: 'DEPT_HEAD',
  extraDeptUntil: { TT_NC_PTSP: now + 3_600_000 }, extraDeptHeadUntil: { TT_NC_PTSP: now + 3_600_000 } });
const giamDoc = staff({ role: 'DEPT_HEAD' });
for (const u of [phuTrach, giamDoc]) {
  assert.equal(isTtptspMember(u, now), true);
  assert.equal(isTtptspHead(u, now), true);
  assert.equal(canProcessIdea(u, [phuTrach, giamDoc, staff()], now), true);
  assert.equal(canSubmitReviewRound(u, [phuTrach, giamDoc, staff()], now), true);
}
assert.equal(canSubmitReviewRound(staff(), [phuTrach, giamDoc, staff()], now), false);
assert.equal(canApproveEcn(phuTrach as never), true); // vẫn là Trưởng Ban Công nghệ
assert.equal(canApproveEcn(giamDoc as never), false); // quyết định cuối: Ban TGĐ hoặc Trưởng Ban CN

// ---- Trung tâm giữ các việc kỹ thuật làm khi còn chung nhóm quyền Ban Công nghệ
assert.equal(isProductTechMember(staff(), now), true);
assert.equal(isProductTechMember(banCn, now), true);
assert.equal(isProductTechMember(sales, now), false);
const ttUser = { role: 'STAFF', departmentCode: 'TT_NC_PTSP', entity: 'MIG', status: 'ACTIVE' } as const;
assert.equal(isTechMember(ttUser), true);
assert.equal(canOpenBranch1(ttUser), true);
assert.equal(canWriteHandover(ttUser), true);
assert.equal(canEnterTechCost(ttUser as never, 'MIG'), true);
assert.equal(canEnterTechCost(ttUser as never, 'MVN'), false);
assert.equal(canFreezeDesign({ ...ttUser, role: 'DEPT_HEAD' }, 'MIG'), true);
assert.equal(canFreezeDesign(ttUser, 'MIG'), false);

// ---- Hồ sơ ý tưởng giai đoạn I–III
assert.equal(ideaLeadUnitId({}), TTPTSP_UNIT_ID);
assert.equal(ideaLeadUnitId({ leadUnitId: 'mig-kinh-doanh' }), 'mig-kinh-doanh');
assert.ok(PRODUCT_LINE_OPTIONS.length >= 7);
assert.equal(parseAmount('1.200.000 đ'), 1200000);
assert.equal(parseAmount(''), undefined);
assert.equal(parsePercent('22,5%'), 22.5);
assert.equal(parsePercent('-3'), -3);
assert.deepEqual(parseChannelMargins('Amazon US: 22\nsai dòng\nĐại lý: 18,5'), [
  { channel: 'Amazon US', marginPct: 22 },
  { channel: 'Đại lý', marginPct: 18.5 }
]);
assert.equal(unitMarginPct({ targetCostVnd: 75, proposedPriceVnd: 100 }), 25);
assert.equal(unitMarginPct({ targetCostVnd: 75 }), null);
assert.deepEqual(missingBusinessPlanFields(undefined), [
  'giá thành mục tiêu',
  'giá bán đề xuất',
  'lãi góp theo kênh',
  'kịch bản sản lượng (thấp ≤ cơ sở ≤ cao)',
  'kinh phí nghiên cứu',
  'kênh dự kiến'
]);
assert.ok(missingBusinessPlanFields({ volumeLow: 10, volumeBase: 5, volumeHigh: 20 }).includes('kịch bản sản lượng (thấp ≤ cơ sở ≤ cao)'));
assert.ok(!missingBusinessPlanFields({ researchBudgetVnd: 0 }).includes('kinh phí nghiên cứu')); // 0 đồng là hợp lệ
assert.ok(missingPlanFields({ productLine: NEW_PRODUCT_LINE_PREFIX.trim() }).includes('ngành hàng'));

// Đọc form: ô bỏ trống lưu null (ghi gộp mới xóa được), đề xuất ngành mới.
const fd = new FormData();
fd.set('productLine', '__NEW__');
fd.set('productLineNew', 'Thiết bị y tế');
fd.set('researchBrief', ' Phạm vi ');
fd.set('researchConclusion', '');
fd.set('researchBasis', 'x');
fd.set('targetCostVnd', '');
fd.set('proposedPriceVnd', '350.000');
fd.set('channelMargins', 'Shopee: 12');
fd.set('channels', 'Shopee');
const read = readIdeaPlanForm(fd, { businessPlan: { targetCostVnd: 5, volumeBase: 9 } });
assert.equal(read.productLine, 'Ngành mới: Thiết bị y tế');
assert.equal(read.researchBrief, 'Phạm vi');
assert.equal(read.researchConclusion, '');
assert.equal(read.businessPlan?.targetCostVnd, null);
assert.equal(read.businessPlan?.proposedPriceVnd, 350000);
assert.equal(read.businessPlan?.volumeBase, 9); // ô không có trên form thì giữ
assert.deepEqual(read.businessPlan?.channelMargins, [{ channel: 'Shopee', marginPct: 12 }]);
// Form không có các ô của bước sau (ví dụ đang sàng lọc): giữ nguyên dữ liệu đã lưu.
const keep = readIdeaPlanForm(new FormData(), { researchBrief: 'cũ', researchConclusion: 'GO', productLine: 'Nhóm 1' });
assert.equal(keep.researchBrief, 'cũ');
assert.equal(keep.researchConclusion, 'GO');
assert.equal(keep.productLine, 'Nhóm 1');

console.log('ttptsp: OK');

// ---- Phân hệ 20: phòng chưa có cấu hình quyền trên dữ liệu thật
const live = INITIAL_DEPT_PERMISSIONS.filter((p) => p.deptCode !== 'TT_NC_PTSP').map(({ id, deptCode }) => ({ id, deptCode }));
assert.deepEqual(missingDeptPermissions(live, INITIAL_DEPT_PERMISSIONS).map((p) => p.id), ['dept-perm-ttptsp']);
assert.deepEqual(missingDeptPermissions([], INITIAL_DEPT_PERMISSIONS), []);
assert.deepEqual(missingDeptPermissions([...live, { id: 'tu-tao', deptCode: 'TT_NC_PTSP' }], INITIAL_DEPT_PERMISSIONS), []);
console.log('ttptsp (cấu hình quyền phòng): OK');
