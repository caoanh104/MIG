import assert from 'node:assert/strict';
import {
  audienceFor,
  buildViewerScope,
  canReadApproval,
  canReadCommercial,
  canReadLead,
  canReadPayment,
  canReadStaffDoc,
  canViewCost,
  isCanonicalAdmin,
  isInternalStaff,
  lowestStaffScope,
  mayViewCost,
  roomScopes,
  type ViewerScope,
} from './scope';

function staff(uid: string, profile: Record<string, unknown>, opts: {
  claims?: Record<string, unknown>; deptAllowed?: string[]; emailVerified?: boolean; authEmail?: string; linked?: boolean;
} = {}): ViewerScope {
  const email = `${uid}@mig.com.vn`;
  return buildViewerScope({
    uid,
    authEmail: opts.authEmail ?? email,
    emailVerified: opts.emailVerified ?? true,
    claims: opts.claims ?? {},
    profileId: uid,
    linked: opts.linked ?? false,
    profile: { email, status: 'ACTIVE', accountKind: 'STAFF', entity: 'MIG', ...profile },
    deptAllowed: opts.deptAllowed ?? [],
  });
}

const salesStaff = staff('kd-nv', { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH' }, { deptAllowed: ['KD08'] });
const salesHead = staff('kd-tp', { role: 'DEPT_HEAD', departmentCode: 'PHONG_KINH_DOANH' }, { deptAllowed: ['KD08'] });
const finance = staff('kt', { role: 'STAFF', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' }, { deptAllowed: ['15_TAI_CHINH'] });
const rd = staff('rd', { role: 'STAFF', departmentCode: 'KHOI_RD_CONG_NGHE' });
const mvnStaff = staff('mvn', { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MVN' }, { deptAllowed: ['KD08'] });
const admin = staff('admin', { role: 'SUPREME_ADMIN', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'ALL' }, { claims: { admin: true, role: 'SUPREME_ADMIN' } });

const migPayment = { id: 'p1', entity: 'MIG', amount: 10 };
const mvnPayment = { id: 'p2', entity: 'MVN', amount: 20 };
const quote = { id: 'q1', entity: 'MIG', costTotal: 5 };

// --- Nhân sự nội bộ ---
assert.equal(isInternalStaff(salesStaff), true);
assert.equal(isInternalStaff(staff('x', { status: 'LOCKED' })), false, 'hồ sơ khóa');
assert.equal(isInternalStaff(staff('x', { accountKind: 'CUSTOMER' })), false, 'tài khoản khách');
assert.equal(isInternalStaff(staff('x', {}, { emailVerified: false })), false, 'email chưa xác minh');
assert.equal(isInternalStaff(staff('x', {}, { claims: { passwordResetRequired: true } })), false, 'cần đổi mật khẩu');
assert.equal(isInternalStaff(staff('x', { authPasswordResetRequired: true })), false);
assert.equal(isInternalStaff(staff('x', { status: undefined })), true, 'thiếu status = ACTIVE');
assert.equal(isInternalStaff(lowestStaffScope()), true);

// --- Phiếu thu (KD08) ---
assert.equal(canReadPayment(salesStaff, migPayment), true);
assert.equal(canReadPayment(salesStaff, mvnPayment), false, 'khác pháp nhân');
assert.equal(canReadPayment(rd, migPayment), false, 'R&D không có KD08');
assert.equal(canReadPayment(staff('x', { role: 'STAFF', departmentCode: 'KHOI_RD_CONG_NGHE', customSubsystems: ['05_BAO_GIA_HOP_DONG'] }), migPayment), true, 'cấp riêng 05 tương đương KD08');
assert.equal(canReadPayment(admin, mvnPayment), true);
assert.equal(isCanonicalAdmin(staff('a2', { role: 'SUPREME_ADMIN' })), false, 'thiếu claim admin');
assert.equal(canReadPayment(staff('x', {}, { authEmail: 'other@mig.com.vn', deptAllowed: ['KD08'] }), migPayment), false, 'email hồ sơ lệch Auth');
assert.equal(canReadPayment(lowestStaffScope(), { id: 'p3', entity: 'ALL' }), false);

// --- Hợp đồng / báo giá ---
assert.equal(canReadCommercial(rd, { entity: 'MIG' }), true);
assert.equal(canReadCommercial(rd, {}), true, 'thiếu entity = MIG');
assert.equal(canReadCommercial(mvnStaff, {}), false);
assert.equal(canReadCommercial(lowestStaffScope(), { entity: 'MIG' }), false);
assert.equal(canReadCommercial(lowestStaffScope(), { entity: 'ALL' }), true);

// --- Khách hàng, bảo hành, cơ hội ---
assert.equal(canReadStaffDoc(mvnStaff, { entity: 'MVN' }), true);
assert.equal(canReadStaffDoc(mvnStaff, { entity: 'MIG' }), false);
assert.equal(canReadLead(lowestStaffScope()), true, 'cơ hội: mọi nhân sự');

// --- Tờ trình ---
const approval = { id: 'a1', entity: 'MIG', requesterUid: 'kd-nv', status: 'Chờ phê duyệt' };
assert.equal(canReadApproval(salesStaff, approval), true, 'người trình');
assert.equal(canReadApproval(rd, approval), false);
assert.equal(canReadApproval(salesHead, approval), true, 'trưởng phòng trong hàng duyệt');
assert.equal(canReadApproval(finance, approval), true);
assert.equal(canReadApproval(salesHead, { ...approval, entity: 'MVN' }), false, 'khác pháp nhân');
assert.equal(canReadApproval(rd, { ...approval, approverUids: ['rd'] }), true);

// --- Giá vốn: nhân viên KD không thấy ---
assert.equal(canViewCost(salesStaff, quote), false, 'nhân viên KD không thấy giá vốn');
assert.equal(mayViewCost(salesStaff), false);
assert.equal(canViewCost(salesHead, quote), true, 'trưởng phòng KD thấy giá vốn');
assert.equal(canViewCost(finance, quote), true);
assert.equal(canViewCost(admin, { id: 'q', entity: 'MSG' }), true);
assert.equal(canViewCost(salesHead, { id: 'q', entity: 'MVN' }), false);
assert.equal(canViewCost(salesHead, { id: 'q' }), false, 'pnl thiếu entity: từ chối như rules');
assert.equal(canViewCost(staff('x', { role: 'DEPT_HEAD', departmentCode: 'KHOI_RD_CONG_NGHE' }), quote), false);

// --- Phòng và giao quyền ---
assert.deepEqual(roomScopes('AI', salesHead, []).map((s) => s.uid), ['kd-tp']);
assert.deepEqual(roomScopes('COMPANY', salesHead, []).map((s) => s.uid), ['kd-tp', '__lowest__']);
const group = roomScopes('GROUP', salesHead, [salesHead, salesStaff, null, staff('k', { status: 'LOCKED' })]);
assert.deepEqual(group.map((s) => s.uid), ['kd-tp', 'kd-nv', '__lowest__', '__lowest__'], 'thành viên khóa/không rõ = thấp nhất');

const costRender = (s: ViewerScope, q: typeof quote) => canReadCommercial(s, q)
  ? { id: q.id, cost: canViewCost(s, q) ? q.costTotal : null } : null;
assert.equal(audienceFor([quote], costRender, salesHead, roomScopes('AI', salesHead, [])), 'ROOM');
assert.equal(audienceFor([quote], costRender, salesHead, roomScopes('DM', salesHead, [finance])), 'ROOM', 'cả hai thấy giá vốn');
assert.equal(
  audienceFor([quote], costRender, salesHead, roomScopes('GROUP', salesHead, [salesStaff])),
  'PRIVATE',
  'Trưởng phòng hỏi trong nhóm có nhân viên: giá vốn phải gửi riêng'
);
const payRender = (s: ViewerScope, p: typeof migPayment) => canReadPayment(s, p) ? p : null;
assert.equal(audienceFor([migPayment], payRender, salesHead, roomScopes('DEPT', salesHead, [salesStaff])), 'ROOM');
assert.equal(audienceFor([migPayment], payRender, salesHead, roomScopes('GROUP', salesHead, [rd])), 'PRIVATE');
assert.equal(audienceFor([migPayment], payRender, salesHead, roomScopes('COMPANY', salesHead, [])), 'PRIVATE');
assert.equal(audienceFor([], payRender, salesHead, roomScopes('COMPANY', salesHead, [])), 'ROOM', 'không có số liệu thì không lộ gì');
assert.equal(audienceFor([mvnPayment], payRender, salesHead, roomScopes('GROUP', salesHead, [rd])), 'ROOM', 'bản ghi người hỏi không thấy không tính');

console.log('assistant scope: ok');
