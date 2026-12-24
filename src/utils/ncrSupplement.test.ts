import assert from 'node:assert/strict';
import {
  addCalendarDays,
  applyNcrDraftChange,
  buyerOptions,
  catalogProducts,
  daysBetween,
  emptyNcrDraft,
  ncrAnchorDate,
  ncrAttachmentIssue,
  ncrContentType,
  ncrDeadline,
  ncrDueState,
  ncrImageReminder,
  ncrDisplayedHeads,
  ncrDisplayedProduction,
  ncrDueApplies,
  ncrHasSavedSupplement,
  ncrIsIqc,
  ncrNoticeLine,
  ncrSalesQualitySubsystems,
  ncrTracksDeadline,
  productionManagersOf,
  purchasingHeadsOf,
  supplementFromDraft,
  supplementIssue
} from './ncrSupplement';
import { INITIAL_DEPT_PERMISSIONS } from '../data/rbacSeedData';

const mig = catalogProducts('MIG', [
  { productCode: 'MIG-4G-C8i', productName: 'Trùng danh mục', entity: 'MIG' },
  { productCode: 'MIG-CUSTOM-1', productName: 'Hàng ngoài danh mục tĩnh', entity: 'MIG' },
  { productCode: 'MVN-ONLY', productName: 'Sai pháp nhân', entity: 'MVN' }
]);
assert.ok(mig.some((item) => item.code === 'MIG-4G-C8i'));
assert.equal(mig.filter((item) => item.code === 'MIG-4G-C8i').length, 1);
assert.ok(mig.some((item) => item.code === 'MIG-CUSTOM-1'));
assert.equal(mig.some((item) => item.code === 'MVN-C2i'), false);
assert.equal(catalogProducts('MVN').some((item) => item.code === 'MVN-C2i'), true);

const accounts = [
  { id: 'buyer', fullName: 'Nguyễn Mua', departmentCode: 'PHONG_MUA_HANG_KHO', departmentName: 'Mua hàng', role: 'STAFF', entity: 'MIG', status: 'ACTIVE' },
  { id: 'head', fullName: 'Phạm Thị Lan', departmentCode: 'PHONG_MUA_HANG_KHO', departmentName: 'Mua hàng', role: 'DEPT_HEAD', entity: 'MIG', status: 'ACTIVE' },
  { id: 'head-all', fullName: 'Trưởng tất cả', departmentCode: 'PHONG_MUA_HANG_KHO', role: 'DEPT_HEAD', entity: 'ALL', status: 'ACTIVE' },
  { id: 'mvn-head', fullName: 'Trưởng MVN', departmentCode: 'PHONG_MUA_HANG_KHO', role: 'DEPT_HEAD', entity: 'MVN', status: 'ACTIVE' },
  { id: 'locked', fullName: 'Đã khóa', departmentCode: 'PHONG_MUA_HANG_KHO', role: 'DEPT_HEAD', entity: 'MIG', status: 'LOCKED' },
  { id: 'customer', fullName: 'Khách', departmentCode: 'PHONG_MUA_HANG_KHO', role: 'DEPT_HEAD', entity: 'MIG', status: 'ACTIVE', accountKind: 'CUSTOMER' },
  { id: 'qa', fullName: 'QA', departmentCode: 'PHONG_QA_QC', role: 'STAFF', entity: 'MIG', status: 'ACTIVE' },
  { id: 'sx', fullName: 'Nguyễn Thị Thu Hằng', departmentCode: 'KHOI_SAN_XUAT_MES', departmentName: 'Quản lý sản xuất', role: 'STAFF', entity: 'MIG', status: 'ACTIVE' },
  { id: 'sx-head', fullName: 'Lê Quang Hùng', departmentCode: 'KHOI_SAN_XUAT_MES', role: 'DEPT_HEAD', entity: 'MIG', status: 'ACTIVE' },
  { id: 'sx-all', fullName: 'Sản xuất tập đoàn', departmentCode: 'KHOI_SAN_XUAT_MES', role: 'STAFF', entity: 'ALL', status: 'ACTIVE' },
  { id: 'sx-mvn', fullName: 'CN Đồng Nai', departmentCode: 'KHOI_SAN_XUAT_MES', role: 'STAFF', entity: 'MVN', status: 'ACTIVE' },
  { id: 'sx-locked', fullName: 'Sản xuất khóa', departmentCode: 'KHOI_SAN_XUAT_MES', role: 'STAFF', entity: 'MIG', status: 'LOCKED' },
  { id: 'tgd', fullName: 'Sử Từ Tân', departmentCode: 'BAN_TONG_GIAM_DOC', role: 'DEPT_HEAD', entity: 'ALL', status: 'ACTIVE' }
];
assert.deepEqual(purchasingHeadsOf(accounts, 'MIG').map((item) => item.uid), ['head', 'head-all']);
assert.equal(purchasingHeadsOf(accounts, 'MSG').map((item) => item.uid).join(), 'head-all');
assert.deepEqual(productionManagersOf(accounts, 'MIG').map((item) => item.uid), ['sx-head', 'sx', 'sx-all']);
assert.equal(productionManagersOf(accounts, 'MIG').some((item) => item.uid === 'tgd'), false);
assert.equal(productionManagersOf(accounts, 'MIG').some((item) => item.uid === 'sx-locked'), false);
assert.equal(productionManagersOf(accounts, 'MVN').map((item) => item.uid).join(), 'sx-mvn,sx-all');
assert.ok(buyerOptions(accounts, 'MIG').some((item) => item.uid === 'qa'));
assert.equal(buyerOptions(accounts, 'MIG').some((item) => item.uid === 'customer'), false);
assert.equal(buyerOptions(accounts, 'MIG').some((item) => item.uid === 'mvn-head'), false);

assert.equal(addCalendarDays('2026-12-01', 10), '2026-12-11');
assert.equal(addCalendarDays('2026-12-30', 5), '2027-01-04');
assert.equal(daysBetween('2026-12-01', '2026-12-11'), 10);
const fromIssued = applyNcrDraftChange(emptyNcrDraft(), { processDays: '10' }, '2026-12-01');
assert.equal(fromIssued.processDueOn, '2026-12-11');
const fromDue = applyNcrDraftChange(emptyNcrDraft(), { processDueOn: '2026-12-11' }, '2026-12-01');
assert.equal(fromDue.processDays, '10');
assert.equal(emptyNcrDraft().processDays, '');

const saved = supplementFromDraft(fromIssued, mig, buyerOptions(accounts, 'MIG'), purchasingHeadsOf(accounts, 'MIG').map((item) => ({ uid: item.uid, name: item.name })), '', '2026-12-01');
assert.equal(saved.issuedOn, '2026-12-01');
assert.equal(saved.processDays, 10);
assert.equal(saved.processDueOn, '2026-12-11');
const noDeadline = supplementFromDraft(emptyNcrDraft(), mig, [], [], '', '2026-12-01');
assert.equal(noDeadline.processDays, null);
assert.equal(noDeadline.processDueOn, '');
assert.equal(supplementIssue(emptyNcrDraft(), '2026-12-01', mig, []), null);
assert.equal(supplementIssue(emptyNcrDraft(), '', mig, []), null);
assert.equal(
  supplementIssue({ ...emptyNcrDraft(), buyerUid: 'khong-co' }, '', mig, []),
  'Người mua không thuộc pháp nhân của biên bản.'
);
assert.equal(
  supplementIssue({ ...emptyNcrDraft(), buyerUid: 'buyer' }, '', mig, buyerOptions(accounts, 'MIG')),
  null
);
assert.equal(supplementIssue({ ...emptyNcrDraft(), productCode: 'KHONG-CO' }, '2026-12-01', mig, []), 'Mã sản phẩm phải chọn từ danh mục của pháp nhân này.');
assert.equal(supplementIssue({ ...emptyNcrDraft(), productCode: 'MA-CU' }, '2026-12-01', mig, [], 'MA-CU'), null);

const old = { createdAt: '2026-11-01T00:00:00.000Z', history: [{ at: '2026-10-01T00:00:00.000Z' }] };
assert.equal(ncrAnchorDate(old), '2026-11-01');
assert.equal(ncrAnchorDate({ history: [{ at: '2026-10-01T17:00:00.000Z' }] }), '2026-10-02');
assert.equal(ncrDeadline({ ...old, processDays: 2 }).due, '2026-11-03');
assert.equal(ncrDeadline({}).due, '');
assert.equal(ncrDueState('2026-11-03', '2026-11-04'), 'OVERDUE');
assert.equal(ncrDueState('2026-11-04', '2026-11-04'), 'DUE_SOON');
assert.equal(ncrDueState('2026-11-07', '2026-11-04'), 'DUE_SOON');
assert.equal(ncrDueState('2026-11-08', '2026-11-04'), 'ON_TRACK');
assert.equal(ncrDueState('', '2026-11-04'), 'NONE');

assert.equal(ncrImageReminder('MIG-4G-C8i', 0), 'Nên đính ít nhất 1 ảnh hàng lỗi cho mã sản phẩm. Biên bản vẫn được lưu.');
assert.equal(ncrImageReminder('MIG-4G-C8i', 1), null);
assert.equal(ncrImageReminder('', 0), null);
assert.equal(ncrContentType({ name: 'a.HEIC', type: '' }), 'image/heic');
assert.equal(ncrContentType({ name: 'a.jpg', type: 'image/jpg' }), 'image/jpeg');
assert.equal(ncrAttachmentIssue({ name: 'a.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 100 }, { images: 0, pdfs: 0 }), 'Chỉ nhận ảnh (png, jpg, webp, heic) và PDF.');
assert.equal(ncrAttachmentIssue({ name: 'a.png', type: 'image/png', size: 10 * 1024 * 1024 + 1 }, { images: 0, pdfs: 0 }), 'Mỗi tệp tối đa 10 MB.');
assert.equal(ncrAttachmentIssue({ name: 'a.png', type: 'image/png', size: 10 * 1024 * 1024 }, { images: 0, pdfs: 0 }), null);
assert.equal(ncrAttachmentIssue({ name: 'a.png', type: 'image/png', size: 100 }, { images: 6, pdfs: 0 }), 'Mỗi mã tối đa 6 ảnh.');
assert.equal(ncrAttachmentIssue({ name: 'a.pdf', type: 'application/pdf', size: 100 }, { images: 0, pdfs: 2 }), 'Mỗi mã tối đa 2 PDF.');

const notice = ncrNoticeLine(
  { code: 'NCR-1', stage: 'IQC', entity: 'MIG', buyerName: 'Nguyễn Mua', issuedOn: '2026-12-01', processDueOn: '2026-12-02' },
  accounts,
  '2026-12-02'
);
assert.ok(notice && notice.includes('Sắp đến hạn') && notice.includes('Nguyễn Mua') && notice.includes('Phạm Thị Lan'));
assert.ok(notice && notice.includes('Nguyễn Thị Thu Hằng') && notice.includes('Lê Quang Hùng'));
assert.equal(ncrNoticeLine({ code: 'NCR-2', stage: 'IQC', issuedOn: '2026-12-01' }, accounts, '2026-12-02'), null);
assert.equal(ncrTracksDeadline('CLOSED'), false);
assert.equal(ncrTracksDeadline('OPEN'), true);
assert.equal(ncrIsIqc('IQC'), true);
assert.equal(ncrIsIqc('IPQC'), false);
assert.equal(ncrDueApplies({ stage: 'IQC', status: 'OPEN' }), true);
assert.equal(ncrDueApplies({ stage: 'IPQC', status: 'OPEN' }), false);
assert.equal(ncrDueApplies({ stage: 'OQC', status: 'OPEN' }), false);
assert.equal(
  ncrNoticeLine(
    { code: 'NCR-DONG', stage: 'IQC', status: 'CLOSED', entity: 'MIG', buyerName: 'Nguyễn Mua', issuedOn: '2026-12-01', processDueOn: '2026-12-02' },
    accounts,
    '2026-12-04'
  ),
  null
);
assert.equal(
  ncrNoticeLine(
    { code: 'NCR-IPQC', stage: 'IPQC', status: 'OPEN', entity: 'MIG', buyerName: 'Nguyễn Mua', issuedOn: '2026-12-01', processDueOn: '2026-12-02' },
    accounts,
    '2026-12-02'
  ),
  null
);
assert.equal(
  ncrNoticeLine(
    { code: 'NCR-OQC', stage: 'OQC', status: 'OPEN', entity: 'MIG', buyerName: 'Nguyễn Mua', issuedOn: '2026-12-01', processDueOn: '2026-12-01' },
    accounts,
    '2026-12-04'
  ),
  null
);
assert.equal(ncrHasSavedSupplement({ issuedOn: '2026-12-01' }), false);
assert.equal(ncrHasSavedSupplement({ purchasingHeads: [{ uid: 'head', name: 'Phạm Thị Lan' }] }), false);
assert.equal(ncrHasSavedSupplement({ productionManagers: [{ uid: 'sx', name: 'Nguyễn Thị Thu Hằng' }] }), false);
assert.equal(ncrHasSavedSupplement({ productCode: 'MIG-4G-C8i' }), true);
assert.equal(ncrHasSavedSupplement({ defectFiles: [{ id: 'f1', name: 'a.png', storagePath: 'x', contentType: 'image/png', size: 1, kind: 'image', uploadedAt: '' }] }), true);
assert.deepEqual(
  ncrDisplayedHeads({ purchasingHeads: [{ uid: 'old-head', name: 'Lan đã lưu' }] }, [], 'MIG'),
  [{ uid: 'old-head', name: 'Lan đã lưu' }]
);
assert.deepEqual(
  ncrDisplayedProduction({ productionManagers: [{ uid: 'old-sx', name: 'Hằng đã lưu' }] }, [], 'MIG'),
  [{ uid: 'old-sx', name: 'Hằng đã lưu' }]
);

const salesPerm = INITIAL_DEPT_PERMISSIONS.find((item) => item.deptCode === 'PHONG_KINH_DOANH');
assert.ok(salesPerm?.allowedSubsystems.includes('12_CHAT_LUONG'));
assert.deepEqual(ncrSalesQualitySubsystems({ departmentCode: 'PHONG_KINH_DOANH', accountKind: 'STAFF', status: 'ACTIVE' }), ['12_CHAT_LUONG']);
assert.deepEqual(ncrSalesQualitySubsystems({ departmentCode: 'PHONG_KINH_DOANH' }), ['12_CHAT_LUONG']);
assert.deepEqual(ncrSalesQualitySubsystems({ departmentCode: 'PHONG_MUA_HANG_KHO' }), []);
assert.deepEqual(ncrSalesQualitySubsystems({ departmentCode: 'PHONG_KINH_DOANH', accountKind: 'CUSTOMER' }), []);
assert.deepEqual(ncrSalesQualitySubsystems({ departmentCode: 'PHONG_KINH_DOANH', status: 'LOCKED' }), []);

console.log('ncrSupplement.test.ts: passed');
