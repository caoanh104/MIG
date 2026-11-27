import assert from 'node:assert/strict';
import {
  addMember,
  deptRoomName,
  desiredDeptRooms,
  diffMembers,
  isActiveInternalStaff,
  MAX_ROOM_MEMBERS,
  newCompanyRoom,
  newDeptRoom,
  pickLoginUid,
  planDeptMembership,
  readChatStaffProfile,
  removeMember,
  type ChatStaffProfile,
} from './chatRooms';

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

console.log('chatRooms.test.ts: OK');
