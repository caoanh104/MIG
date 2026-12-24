/** Mục 18: thẻ có sẵn, cảnh báo hết hạn, bảng xuất hồ sơ thầu, quyền duyệt ở phân hệ 19. Chạy: tsx src/utils/capabilityRecords.test.ts */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { CapabilityDoc, CapabilityVersion } from '../../functions/src/capability';
import { expiringDocs, inEntity, SEED_CERTS, tenderRows, validityLabel, viDayOf, visibleSeeds } from './capabilityRecords';
import { canDecideApprovalItem } from './dutyRoles';

const today = '2026-12-22';
const ver = (title: string, over: Partial<CapabilityVersion> = {}): CapabilityVersion => ({
  title, category: 'ISO', certNumber: 'S1', issuer: 'QUACERT', issuedOn: '2025-01-10', expiresOn: '2028-01-09', noExpiry: false, scope: '', file: null,
  rev: 1, kind: 'NEW', changeNote: '', submittedBy: 'VP', submittedAt: '', approvedBy: 'TGĐ', approvedAt: '2026-12-21T18:00:00.000Z', ...over,
});
const doc = (id: string, current: CapabilityVersion | null, over: Partial<CapabilityDoc> = {}): CapabilityDoc => ({
  id, entity: 'MIG', seedKey: '', current, draft: null, past: [], history: [], submissionCount: 1, createdAt: '', createdBy: '', updatedAt: '', ...over,
});

// Thẻ có sẵn: đủ 6 thẻ cũ, khóa không trùng và hợp lệ với máy chủ.
assert.equal(SEED_CERTS.length, 6);
assert.equal(new Set(SEED_CERTS.map((s) => s.key)).size, 6);
assert.ok(SEED_CERTS.every((s) => /^seed-[a-z0-9-]{1,60}$/.test(s.key)));
assert.equal(visibleSeeds([]).length, 6);
assert.equal(visibleSeeds(['seed-iso-9001-14001']).length, 5);

// Cảnh báo.
const docs = [
  doc('a', ver('Còn lâu')),
  doc('b', ver('Sắp hết', { expiresOn: '2027-03-22' })),
  doc('c', ver('Đã hết', { expiresOn: '2026-12-21' })),
  doc('d', ver('Vô hạn', { expiresOn: '', noExpiry: true }), { entity: 'MVN' }),
  doc('e', null),
];
assert.deepEqual(expiringDocs(docs, today).map((d) => d.id), ['c', 'b']);
assert.equal(validityLabel(docs[1].current!, today), 'Còn 90 ngày');
assert.equal(validityLabel(docs[2].current!, today), 'Đã hết hạn từ 21/12/2026');
assert.equal(validityLabel({ expiresOn: today, noExpiry: false }, today), 'Hết hạn hôm nay');
assert.equal(viDayOf('2026-12-21T18:00:00.000Z'), '22/12/2026');
assert.deepEqual(docs.filter((d) => inEntity(d, 'MVN')).map((d) => d.id), ['d']);

// Hồ sơ thầu: chỉ bản đã duyệt; hồ sơ đang có bản nháp thì vẫn lấy bản đang dùng.
const pending = doc('p', null, { draft: { ...ver('Bản nháp'), state: 'PENDING', authorIds: [], approvalId: '', rejectReason: '', rejectedBy: '', rejectedAt: '' } });
const both = doc('q', ver('Đang dùng'), { draft: { ...ver('Bản sửa'), state: 'PENDING', authorIds: [], approvalId: '', rejectReason: '', rejectedBy: '', rejectedAt: '' } });
const rows = tenderRows([...docs, pending, both], today);
const flat = JSON.stringify(rows);
assert.equal(rows.length, 1 + 5);
assert.ok(flat.includes('Đang dùng') && !flat.includes('Bản sửa') && !flat.includes('Bản nháp'));
assert.ok(SEED_CERTS.every((s) => !flat.includes(s.title)), 'thẻ có sẵn không vào hồ sơ thầu');
assert.ok(rows.every((r) => r.length === rows[0].length));

// Phân hệ 19: chỉ Ban TGĐ, không tự duyệt trừ quản trị tối cao.
const slip = { sourceType: 'erp_capability_docs', moduleCode: '18_HO_SO_NANG_LUC', requesterUid: 'vp', createdByUid: 'vp', status: 'Chờ phê duyệt' as const, entity: 'MIG' as const };
const user = (id: string, departmentCode: string, role = 'STAFF') => ({ id, departmentCode, role, status: 'ACTIVE', entity: 'MIG' }) as Parameters<typeof canDecideApprovalItem>[0];
assert.equal(canDecideApprovalItem(user('tgd', 'BAN_TONG_GIAM_DOC'), slip), true);
assert.equal(canDecideApprovalItem(user('vp', 'BAN_TONG_GIAM_DOC'), slip), false);
assert.equal(canDecideApprovalItem(user('kd', 'PHONG_KINH_DOANH', 'DEPT_HEAD'), slip), false);
assert.equal(canDecideApprovalItem(user('kt', 'PHONG_TAI_CHINH_KE_TOAN'), slip), false);
assert.equal(canDecideApprovalItem(user('vp', 'PHONG_QA_QC', 'SUPREME_ADMIN'), slip), true);

assert.equal(canDecideApprovalItem(user('vpQt', 'PHONG_HANH_CHINH_NHAN_SU', 'SUPREME_ADMIN'), slip), false);

// Website công khai và cổng khách không đọc hồ sơ mới.
for (const path of ['src/components/public/PublicWebsite.tsx', 'src/components/portal/PartnerPortal.tsx']) {
  assert.ok(!/capability(Api|Records)|erp_capability_docs/.test(readFileSync(path, 'utf8')), path);
}
console.log('capabilityRecords.test.ts: ok');
