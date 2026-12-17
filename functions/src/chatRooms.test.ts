import assert from 'node:assert/strict';
import {
  addMember,
  claimAllowedInRoom,
  deptRoomClaimsOf,
  deptRoomName,
  desiredDeptRooms,
  diffMembers,
  isActiveInternalStaff,
  MAX_ROOM_MEMBERS,
  newCompanyRoom,
  newDeptRoom,
  pickLoginUid,
  planDeptMembership,
  planDeptRoomSync,
  readChatStaffProfile,
  removeMember,
  type ChatStaffProfile,
} from './chatRooms';
import {
  employeeChatKey,
  inferHostDeptCodesServer,
  pickEmployeeProfileId,
  profileEmails,
  profileLinkable,
  readServerSecondments,
  serverHostDeptCodes,
  vnToday,
  type ServerSecondment,
} from './secondmentRooms';

function staff(overrides: Partial<ChatStaffProfile> = {}): ChatStaffProfile {
  return {
    status: 'ACTIVE',
    accountKind: 'STAFF',
    departmentCode: 'PHONG_KINH_DOANH',
    departmentName: 'Phòng Kinh Doanh & Dự Án B2B',
    entity: 'MIG',
    email: 'a@mig.com.vn',
    passwordResetRequired: false,
    ...overrides,
  };
}

// readChatStaffProfile
{
  const p = readChatStaffProfile({ status: ' ACTIVE ', departmentCode: 'PHONG_QA_QC', email: 'X@MIG.com.vn', authPasswordResetRequired: true });
  assert.equal(p?.status, 'ACTIVE');
  assert.equal(p?.email, 'x@mig.com.vn');
  assert.equal(p?.accountKind, '');
  assert.equal(p?.passwordResetRequired, true);
  assert.equal(readChatStaffProfile(undefined), null);
}

// isActiveInternalStaff: giống profileIsActive (thiếu status = ACTIVE), loại khách
{
  assert.equal(isActiveInternalStaff(staff()), true);
  assert.equal(isActiveInternalStaff(staff({ status: '' })), true);
  assert.equal(isActiveInternalStaff(staff({ accountKind: '' })), true);
  assert.equal(isActiveInternalStaff(staff({ status: 'LOCKED' })), false);
  assert.equal(isActiveInternalStaff(staff({ status: 'DELETED' })), false);
  assert.equal(isActiveInternalStaff(staff({ status: 'PENDING' })), false);
  assert.equal(isActiveInternalStaff(staff({ accountKind: 'CUSTOMER' })), false);
  assert.equal(isActiveInternalStaff(staff({ accountKind: 'PARTNER' })), false);
  assert.equal(isActiveInternalStaff(staff({ passwordResetRequired: true })), false);
  assert.equal(isActiveInternalStaff(null), false);
}

// planDeptMembership
{
  // Tạo mới hồ sơ ACTIVE: vào phòng
  let plan = planDeptMembership(null, null, staff(), 'u1');
  assert.deepEqual(plan.ensure, { roomId: 'dept_PHONG_KINH_DOANH', departmentCode: 'PHONG_KINH_DOANH', uid: 'u1' });
  assert.equal(plan.remove, null);

  // Sửa trường không liên quan: vẫn bảo đảm (idempotent), không gỡ
  plan = planDeptMembership(staff(), 'u1', staff({ entity: 'MVN' }), 'u1');
  assert.equal(plan.ensure?.roomId, 'dept_PHONG_KINH_DOANH');
  assert.equal(plan.remove, null);

  // Chuyển phòng: gỡ phòng cũ, vào phòng mới
  plan = planDeptMembership(staff(), 'u1', staff({ departmentCode: 'PHONG_QA_QC' }), 'u1');
  assert.deepEqual(plan.remove, { roomId: 'dept_PHONG_KINH_DOANH', uid: 'u1' });
  assert.equal(plan.ensure?.roomId, 'dept_PHONG_QA_QC');

  // Khoá: gỡ, không thêm
  plan = planDeptMembership(staff(), 'u1', staff({ status: 'LOCKED' }), 'u1');
  assert.deepEqual(plan.remove, { roomId: 'dept_PHONG_KINH_DOANH', uid: 'u1' });
  assert.equal(plan.ensure, null);

  // Xoá hồ sơ
  plan = planDeptMembership(staff(), 'u1', null, null);
  assert.deepEqual(plan.remove, { roomId: 'dept_PHONG_KINH_DOANH', uid: 'u1' });
  assert.equal(plan.ensure, null);

  // Mở khoá: vào lại
  plan = planDeptMembership(staff({ status: 'LOCKED' }), 'u1', staff(), 'u1');
  assert.equal(plan.remove, null);
  assert.equal(plan.ensure?.uid, 'u1');

  // Đổi uid đăng nhập (email đổi): gỡ uid cũ, thêm uid mới
  plan = planDeptMembership(staff(), 'u1', staff({ email: 'b@mig.com.vn' }), 'u2');
  assert.deepEqual(plan.remove, { roomId: 'dept_PHONG_KINH_DOANH', uid: 'u1' });
  assert.equal(plan.ensure?.uid, 'u2');

  // Chưa có đăng nhập: không làm gì
  plan = planDeptMembership(null, null, staff(), null);
  assert.equal(plan.ensure, null);
  assert.equal(plan.remove, null);

  // Mã phòng rỗng hoặc lạ: không tạo phòng
  plan = planDeptMembership(null, null, staff({ departmentCode: '' }), 'u1');
  assert.equal(plan.ensure, null);
  plan = planDeptMembership(null, null, staff({ departmentCode: '../x' }), 'u1');
  assert.equal(plan.ensure, null);

  // Khách không vào phòng ban
  plan = planDeptMembership(null, null, staff({ accountKind: 'CUSTOMER' }), 'u1');
  assert.equal(plan.ensure, null);
}

// addMember / removeMember
{
  assert.deepEqual(addMember(['a'], 'b'), { action: 'write', memberUids: ['a', 'b'] });
  assert.deepEqual(addMember(['a', 'b'], 'b'), { action: 'none', memberUids: ['a', 'b'] });
  assert.deepEqual(addMember(undefined, 'a'), { action: 'write', memberUids: ['a'] });
  const full = Array.from({ length: MAX_ROOM_MEMBERS }, (_, i) => `u${i}`);
  assert.equal(addMember(full, 'new').action, 'full');
  assert.deepEqual(removeMember(['a', 'b'], 'a'), { action: 'write', memberUids: ['b'] });
  assert.deepEqual(removeMember(['b'], 'a'), { action: 'none', memberUids: ['b'] });
}

// Tên phòng và dữ liệu tạo phòng
{
  assert.equal(deptRoomName('PHONG_QA_QC'), 'Phòng Chất lượng (QA/QC)');
  assert.equal(deptRoomName('PHONG_MOI', 'Phòng Mới'), 'Phòng Mới');
  assert.equal(deptRoomName('PHONG_MOI'), 'PHONG_MOI');
  const room = newDeptRoom('PHONG_KINH_DOANH', ['b', 'a', 'a']);
  assert.equal(room.type, 'DEPT');
  assert.equal(room.createdBy, 'system');
  assert.equal(room.departmentCode, 'PHONG_KINH_DOANH');
  assert.deepEqual(room.memberUids, ['a', 'b']);
  assert.equal('entity' in room, false);
  const company = newCompanyRoom();
  assert.equal(company.type, 'COMPANY');
  assert.equal(company.name, 'Toàn công ty');
  assert.equal('memberUids' in company, false);
}

// pickLoginUid: giống findAuthUser
{
  const base = { profileId: 'usr-1', profileIdIsAuthUser: false, indexProfileId: 'usr-1', emailAuthUid: 'auth-1', emailAuthUidHasProfile: false };
  assert.equal(pickLoginUid({ ...base, profileId: 'auth-0', profileIdIsAuthUser: true }), 'auth-0');
  assert.equal(pickLoginUid(base), 'auth-1');
  assert.equal(pickLoginUid({ ...base, indexProfileId: 'usr-2' }), null);
  assert.equal(pickLoginUid({ ...base, indexProfileId: '' }), null);
  assert.equal(pickLoginUid({ ...base, emailAuthUidHasProfile: true }), null);
  assert.equal(pickLoginUid({ ...base, emailAuthUid: '' }), null);
}

// desiredDeptRooms / diffMembers (backfill)
{
  const rooms = desiredDeptRooms([
    { profileId: 'u1', uid: 'u1', profile: staff() },
    { profileId: 'usr-2', uid: 'u2', profile: staff() },
    { profileId: 'u3', uid: 'u3', profile: staff({ departmentCode: 'PHONG_QA_QC' }) },
    { profileId: 'u4', uid: 'u4', profile: staff({ status: 'LOCKED' }) },
    { profileId: 'usr-5', uid: null, profile: staff() },
    // Hồ sơ cũ trỏ cùng uid u1 nhưng khác phòng: hồ sơ id == uid thắng
    { profileId: 'usr-old', uid: 'u1', profile: staff({ departmentCode: 'PHONG_QA_QC' }) },
  ]);
  assert.deepEqual(rooms.get('dept_PHONG_KINH_DOANH')?.memberUids, ['u1', 'u2']);
  assert.deepEqual(rooms.get('dept_PHONG_QA_QC')?.memberUids, ['u3']);
  assert.equal(rooms.size, 2);
  assert.deepEqual(diffMembers(['u1', 'x'], ['u1', 'u2']), { add: ['u2'], remove: ['x'] });
  assert.deepEqual(diffMembers(undefined, ['u1']), { add: ['u1'], remove: [] });
}


// ---- Kiêm nhiệm: một uid thuộc nhiều phòng dept_*
const ON = '2026-12-20';
function sec(overrides: Partial<ServerSecondment> = {}): ServerSecondment {
  return {
    id: 'sec-1',
    hostEntity: 'MIG',
    hostUnit: 'Kinh doanh',
    status: 'ACTIVE',
    confirmed: true,
    effectiveFrom: '2026-12-16',
    ...overrides,
  };
}
const roomsOf = (claims: ReturnType<typeof deptRoomClaimsOf>) => claims.map((c) => c.roomId);

// readServerSecondments: đọc đúng dạng, bỏ mục sai, mảng nhiều phòng thắng mã đơn
{
  const list = readServerSecondments([
    { id: 'a', hostEntity: 'MVN', hostUnit: 'KH-SX-KD', effectiveFrom: '2026-12-16', confirmed: true,
      hostDepartmentCode: 'PHONG_KINH_DOANH', hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES', 'PHONG_LA', 'PHONG_KINH_DOANH'] },
    { id: 'b', hostEntity: 'XYZ', hostUnit: 'Kinh doanh', effectiveFrom: '2026-12-16' }, // pháp nhân lạ
    { id: '', hostEntity: 'MIG', effectiveFrom: '2026-12-16' }, // thiếu id
    { id: 'c', hostEntity: 'MIG', effectiveFrom: '16/12/2026' }, // ngày sai
    { id: 'd', hostEntity: 'MIG', hostUnit: 'x', effectiveFrom: '2026-12-16', confirmed: 'true', status: 'ENDED', effectiveTo: 'abc' },
    null,
  ]);
  assert.deepEqual(list.map((s) => s.id), ['a', 'd']);
  assert.deepEqual(list[0].hostDepartmentCodes, ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
  assert.equal(list[1].confirmed, false); // chỉ true thật mới là đã xác nhận
  assert.equal(list[1].status, 'ENDED');
  assert.equal(list[1].effectiveTo, undefined);
  assert.deepEqual(readServerSecondments('x'), []);
}

// Phòng nhận ở máy chủ: mảng > mã đơn > suy (thận trọng)
{
  assert.deepEqual(serverHostDeptCodes({ hostUnit: 'Kinh doanh', hostDepartmentCodes: ['PHONG_QA_QC', 'KHOI_SAN_XUAT_MES'], hostDepartmentCode: 'PHONG_KINH_DOANH' }), ['PHONG_QA_QC', 'KHOI_SAN_XUAT_MES']);
  assert.deepEqual(serverHostDeptCodes({ hostUnit: 'Kinh doanh', hostDepartmentCodes: [] }), []); // mảng rỗng: không phòng nào
  assert.deepEqual(serverHostDeptCodes({ hostUnit: 'Kinh doanh', hostDepartmentCode: '' }), []);
  assert.deepEqual(serverHostDeptCodes({ hostUnit: 'Kinh doanh', hostDepartmentCode: 'PHONG_QA_QC' }), ['PHONG_QA_QC']);
  assert.deepEqual(serverHostDeptCodes({ hostUnit: 'Kinh doanh' }), ['PHONG_KINH_DOANH']);
  assert.deepEqual(inferHostDeptCodesServer('P. KH-SX-KD'), ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
  assert.deepEqual(inferHostDeptCodesServer('KH-SX-KD'), ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES']);
  assert.deepEqual(inferHostDeptCodesServer('Quản lý sản xuất'), ['KHOI_SAN_XUAT_MES']);
  assert.deepEqual(inferHostDeptCodesServer('Đầu tư'), []);
  assert.deepEqual(inferHostDeptCodesServer('Tài chính – Kinh doanh'), []); // hai phòng: không đoán
  assert.deepEqual(inferHostDeptCodesServer(''), []);
}

// deptRoomClaimsOf
{
  // Người chỉ có phòng chính
  assert.deepEqual(roomsOf(deptRoomClaimsOf(staff(), 'u1', [], ON)), ['dept_PHONG_KINH_DOANH']);
  // Kiêm nhiệm đã xác nhận, đang hiệu lực: vào thêm phòng nhận
  const ha = staff({ departmentCode: 'BAN_TONG_GIAM_DOC' });
  let claims = deptRoomClaimsOf(ha, 'u-ha', [sec()], ON);
  assert.deepEqual(roomsOf(claims), ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']);
  assert.deepEqual(claims.find((c) => c.roomId === 'dept_PHONG_KINH_DOANH'), {
    roomId: 'dept_PHONG_KINH_DOANH', departmentCode: 'PHONG_KINH_DOANH', uid: 'u-ha', primary: false, hostEntities: ['MIG'],
  });
  assert.equal(claims.find((c) => c.roomId === 'dept_BAN_TONG_GIAM_DOC')?.primary, true);
  // Chưa xác nhận: không vào
  assert.deepEqual(roomsOf(deptRoomClaimsOf(ha, 'u-ha', [sec({ confirmed: false })], ON)), ['dept_BAN_TONG_GIAM_DOC']);
  // Hết hạn / chưa tới ngày / đã kết thúc: không vào
  assert.deepEqual(roomsOf(deptRoomClaimsOf(ha, 'u-ha', [sec({ effectiveTo: '2026-12-19' })], ON)), ['dept_BAN_TONG_GIAM_DOC']);
  assert.deepEqual(roomsOf(deptRoomClaimsOf(ha, 'u-ha', [sec({ effectiveTo: '2026-12-20' })], ON)), ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']); // ngày cuối còn hiệu lực
  assert.deepEqual(roomsOf(deptRoomClaimsOf(ha, 'u-ha', [sec({ effectiveFrom: '2026-12-21' })], ON)), ['dept_BAN_TONG_GIAM_DOC']);
  assert.deepEqual(roomsOf(deptRoomClaimsOf(ha, 'u-ha', [sec({ status: 'ENDED' })], ON)), ['dept_BAN_TONG_GIAM_DOC']);
  // Không có ngày tính: không tính kiêm nhiệm
  assert.deepEqual(roomsOf(deptRoomClaimsOf(ha, 'u-ha', [sec()])), ['dept_BAN_TONG_GIAM_DOC']);
  // Đã chọn "không tính vào phòng nào"
  assert.deepEqual(roomsOf(deptRoomClaimsOf(ha, 'u-ha', [sec({ hostDepartmentCode: '' })], ON)), ['dept_BAN_TONG_GIAM_DOC']);
  // Tài khoản khóa / chờ đổi mật khẩu / khách / chưa có uid: không phòng nào, kể cả phòng kiêm nhiệm
  assert.deepEqual(deptRoomClaimsOf(staff({ status: 'LOCKED' }), 'u1', [sec()], ON), []);
  assert.deepEqual(deptRoomClaimsOf(staff({ passwordResetRequired: true }), 'u1', [sec()], ON), []);
  assert.deepEqual(deptRoomClaimsOf(staff({ accountKind: 'CUSTOMER' }), 'u1', [sec()], ON), []);
  assert.deepEqual(deptRoomClaimsOf(staff(), null, [sec()], ON), []);
  // Không có phòng chính hợp lệ nhưng có kiêm nhiệm: chỉ phòng kiêm nhiệm
  assert.deepEqual(roomsOf(deptRoomClaimsOf(staff({ departmentCode: '' }), 'u1', [sec({ hostUnit: 'Mua hàng' })], ON)), ['dept_PHONG_MUA_HANG_KHO']);
  // Một mục tính vào nhiều phòng (Hoàng Khánh Tùng: KH-SX-KD tại MVN) + kiêm nhiệm trùng phòng chính
  const tung = staff({ departmentCode: 'KHOI_SAN_XUAT_MES', entity: 'MIG' });
  claims = deptRoomClaimsOf(tung, 'u-tung', [
    sec({ id: 's1', hostEntity: 'MVN', hostUnit: 'KH-SX-KD', hostDepartmentCode: 'PHONG_KINH_DOANH', hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'] }),
    sec({ id: 's2', hostEntity: 'MSG', hostUnit: 'Chất lượng' }),
  ], ON);
  assert.deepEqual(roomsOf(claims), ['dept_KHOI_SAN_XUAT_MES', 'dept_PHONG_KINH_DOANH', 'dept_PHONG_QA_QC']);
  const sx = claims.find((c) => c.roomId === 'dept_KHOI_SAN_XUAT_MES')!;
  assert.equal(sx.primary, true);
  assert.deepEqual(sx.hostEntities, ['MVN']);
  // Mục cũ chỉ có hostUnit KH-SX-KD cũng ra hai phòng
  assert.deepEqual(roomsOf(deptRoomClaimsOf(staff({ departmentCode: 'PHONG_QA_QC' }), 'u1', [sec({ hostEntity: 'MVN', hostUnit: 'P. KH-SX-KD' })], ON)),
    ['dept_KHOI_SAN_XUAT_MES', 'dept_PHONG_KINH_DOANH', 'dept_PHONG_QA_QC']);
}

// claimAllowedInRoom: phòng không ghi pháp nhân nhận mọi kiêm nhiệm; phòng có pháp nhân chỉ nhận đúng pháp nhân
{
  const migOnly = { primary: false, hostEntities: ['MIG'] };
  assert.equal(claimAllowedInRoom(migOnly, undefined), true);
  assert.equal(claimAllowedInRoom(migOnly, ''), true);
  assert.equal(claimAllowedInRoom(migOnly, 'ALL'), true);
  assert.equal(claimAllowedInRoom(migOnly, 'MIG'), true);
  assert.equal(claimAllowedInRoom(migOnly, 'MVN'), false); // khác pháp nhân: không vào
  assert.equal(claimAllowedInRoom({ primary: false, hostEntities: ['MIG', 'MVN'] }, 'MVN'), true);
  assert.equal(claimAllowedInRoom({ primary: true, hostEntities: [] }, 'MVN'), true); // phòng chính giữ như cũ
  assert.equal(claimAllowedInRoom({ primary: false, hostEntities: [] }, ''), false);
}

// planDeptRoomSync: thêm phòng thiếu, gỡ phòng DEPT không còn lý do (hết hạn, bị xóa, đổi phòng)
{
  const ha = staff({ departmentCode: 'BAN_TONG_GIAM_DOC' });
  const now = deptRoomClaimsOf(ha, 'u-ha', [sec()], ON);
  let plan = planDeptRoomSync(now, ['dept_BAN_TONG_GIAM_DOC']);
  assert.deepEqual(plan.ensure.map((c) => c.roomId), ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']);
  assert.deepEqual(plan.remove, []);
  // Hết hạn: gỡ khỏi Kinh doanh, giữ phòng chính
  const expired = deptRoomClaimsOf(ha, 'u-ha', [sec({ effectiveTo: '2026-12-19' })], ON);
  plan = planDeptRoomSync(expired, ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']);
  assert.deepEqual(plan.remove, ['dept_PHONG_KINH_DOANH']);
  // Mục bị xóa
  plan = planDeptRoomSync(deptRoomClaimsOf(ha, 'u-ha', [], ON), ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']);
  assert.deepEqual(plan.remove, ['dept_PHONG_KINH_DOANH']);
  // Đổi phòng chính sang Kinh doanh trong khi vẫn kiêm nhiệm Kinh doanh: không gỡ nhầm
  plan = planDeptRoomSync(deptRoomClaimsOf(staff(), 'u-ha', [sec()], ON), ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']);
  assert.deepEqual(plan.remove, ['dept_BAN_TONG_GIAM_DOC']);
  // Bị khóa: ra khỏi mọi phòng dept_*
  plan = planDeptRoomSync(deptRoomClaimsOf(staff({ status: 'LOCKED' }), 'u-ha', [sec()], ON), ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']);
  assert.deepEqual(plan.ensure, []);
  assert.deepEqual(plan.remove, ['dept_BAN_TONG_GIAM_DOC', 'dept_PHONG_KINH_DOANH']);
}

// Backfill có kiêm nhiệm: không gỡ người kiêm nhiệm hợp lệ, gỡ người hết hạn (diffMembers với --prune)
{
  const rows = [
    { profileId: 'u1', uid: 'u1', profile: staff() },
    { profileId: 'u-ha', uid: 'u-ha', profile: staff({ departmentCode: 'BAN_TONG_GIAM_DOC' }), secondments: [sec()] },
    { profileId: 'u-old', uid: 'u-old', profile: staff({ departmentCode: 'PHONG_QA_QC' }), secondments: [sec({ effectiveTo: '2026-12-01' })] },
    { profileId: 'u-unconf', uid: 'u-unconf', profile: staff({ departmentCode: 'PHONG_QA_QC' }), secondments: [sec({ confirmed: false })] },
    { profileId: 'u-lock', uid: 'u-lock', profile: staff({ status: 'LOCKED' }), secondments: [sec()] },
    { profileId: 'u-mvn', uid: 'u-mvn', profile: staff({ departmentCode: 'PHONG_QA_QC' }), secondments: [sec({ hostEntity: 'MVN', hostUnit: 'Mua hàng – XNK' })] },
    { profileId: 'u-tung', uid: 'u-tung', profile: staff({ departmentCode: 'PHONG_QA_QC' }),
      secondments: [sec({ hostEntity: 'MVN', hostUnit: 'KH-SX-KD', hostDepartmentCodes: ['PHONG_KINH_DOANH', 'KHOI_SAN_XUAT_MES'] })] },
  ];
  // Phòng Mua hàng giả định đã ghi pháp nhân MIG: người kiêm nhiệm tại MVN không vào
  const rooms = desiredDeptRooms(rows, { on: ON, roomEntityOf: (id) => (id === 'dept_PHONG_MUA_HANG_KHO' ? 'MIG' : '') });
  assert.deepEqual(rooms.get('dept_PHONG_KINH_DOANH')?.memberUids, ['u-ha', 'u-tung', 'u1']);
  assert.deepEqual(rooms.get('dept_KHOI_SAN_XUAT_MES')?.memberUids, ['u-tung']);
  assert.equal(rooms.get('dept_KHOI_SAN_XUAT_MES')?.departmentName, ''); // phòng chỉ có người kiêm nhiệm: tên theo mã
  assert.equal(rooms.get('dept_PHONG_KINH_DOANH')?.departmentName, 'Phòng Kinh Doanh & Dự Án B2B');
  assert.deepEqual(rooms.get('dept_PHONG_QA_QC')?.memberUids, ['u-mvn', 'u-old', 'u-tung', 'u-unconf']);
  assert.equal(rooms.has('dept_PHONG_MUA_HANG_KHO'), false);
  // Không ghi pháp nhân phòng: kiêm nhiệm MVN vào được
  assert.deepEqual(desiredDeptRooms(rows, { on: ON }).get('dept_PHONG_MUA_HANG_KHO')?.memberUids, ['u-mvn']);
  // Không có ngày: như trước, chỉ phòng chính
  assert.deepEqual(desiredDeptRooms(rows).get('dept_PHONG_KINH_DOANH')?.memberUids, ['u1']);
  // Người kiêm nhiệm hợp lệ không bị gỡ; người hết hạn (u-old) có trong phòng thì bị gỡ khi --prune
  assert.deepEqual(diffMembers(['u1', 'u-ha', 'u-old'], rooms.get('dept_PHONG_KINH_DOANH')!.memberUids), { add: ['u-tung'], remove: ['u-old'] });
}

// pickEmployeeProfileId: profileId trước, rồi email trùng đúng MỘT hồ sơ; không khớp theo tên
{
  assert.equal(pickEmployeeProfileId({ profileId: 'p1', profileIdUsable: true, emailMatches: ['p2'] }), 'p1');
  assert.equal(pickEmployeeProfileId({ profileId: 'p1', profileIdUsable: false, emailMatches: ['p2'] }), 'p2');
  assert.equal(pickEmployeeProfileId({ profileId: '', profileIdUsable: false, emailMatches: ['p2', 'p2'] }), 'p2');
  assert.equal(pickEmployeeProfileId({ profileId: '', profileIdUsable: false, emailMatches: ['p2', 'p3'] }), null);
  assert.equal(pickEmployeeProfileId({ profileId: '', profileIdUsable: false, emailMatches: [] }), null);
  assert.equal(profileLinkable({ accountKind: 'CUSTOMER' }), false);
  assert.equal(profileLinkable({ status: 'DELETED' }), false);
  assert.equal(profileLinkable({ status: 'LOCKED' }), true); // nối được, nhưng tài khoản khóa không vào phòng (xem trên)
  assert.equal(profileLinkable(undefined), false);
  assert.deepEqual(profileEmails({ email: ' A@X.vn ', alternateEmails: ['a@x.vn', 'B@x.vn', 'khong-phai-email', 3] }), ['a@x.vn', 'b@x.vn']);
}

// employeeChatKey: chỉ profileId / email / mục kiêm nhiệm làm trigger chạy
{
  const emp = { profileId: 'p1', email: 'a@x.vn', fullName: 'A', salary: 1, secondments: [{ id: 's', hostEntity: 'MIG', hostUnit: 'Kinh doanh', effectiveFrom: '2026-12-16', confirmed: true }] };
  assert.equal(employeeChatKey(emp), employeeChatKey({ ...emp, fullName: 'B', salary: 2 }));
  assert.notEqual(employeeChatKey(emp), employeeChatKey({ ...emp, email: 'b@x.vn' }));
  assert.notEqual(employeeChatKey(emp), employeeChatKey({ ...emp, secondments: [] }));
  assert.notEqual(employeeChatKey(emp), employeeChatKey({ ...emp, secondments: [{ ...emp.secondments[0], confirmed: false }] }));
  assert.notEqual(employeeChatKey(emp), employeeChatKey(null));
}

// vnToday: theo giờ Việt Nam
{
  assert.equal(vnToday(new Date('2026-12-16T17:30:00Z')), '2026-12-17');
  assert.equal(vnToday(new Date('2026-12-16T16:59:00Z')), '2026-12-16');
}

console.log('chatRooms.test.ts: OK');
