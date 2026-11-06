import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import {
  buildAudit,
  callerIsMigAdmin,
  classifyAccount,
  generateTempPassword,
  mutationGuard,
  passwordIssue,
  refusalForCreate
} from './policy';

const admin: Parameters<typeof callerIsMigAdmin>[0] = {
  uid: 'admin-1',
  email: 'admin@mig.com.vn',
  adminClaim: true,
  tokenRole: 'SUPREME_ADMIN',
  migClaim: true,
  profileRole: 'SUPREME_ADMIN',
  profileStatus: 'ACTIVE'
};

assert.equal(callerIsMigAdmin(admin), true);
assert.equal(callerIsMigAdmin({ ...admin, adminClaim: false, tokenRole: '', profileRole: 'STAFF' }), false);
assert.equal(callerIsMigAdmin({ ...admin, migClaim: false, profileRole: undefined, tokenRole: 'SUPREME_ADMIN' }), false);
assert.equal(callerIsMigAdmin({ ...admin, profileStatus: 'LOCKED' }), false);
assert.equal(
  callerIsMigAdmin({
    uid: 'other-app',
    email: 'boss@other.app',
    adminClaim: true,
    tokenRole: '',
    migClaim: false
  }),
  false
);

assert.equal(classifyAccount({ authExists: false, emailVerified: false, migClaim: false, hasStaffProfile: false }), 'absent');
assert.equal(classifyAccount({ authExists: true, emailVerified: false, migClaim: false, hasStaffProfile: false }), 'foreign');
assert.equal(classifyAccount({ authExists: true, emailVerified: true, migClaim: false, hasStaffProfile: false }), 'foreign');
assert.equal(classifyAccount({ authExists: true, emailVerified: true, migClaim: true, hasStaffProfile: false }), 'foreign');
assert.equal(classifyAccount({ authExists: true, emailVerified: true, migClaim: false, hasStaffProfile: true }), 'foreign');
assert.equal(refusalForCreate('absent'), null);
assert.match(refusalForCreate('foreign') || '', /không tiếp quản/i);
assert.match(refusalForCreate('mig') || '', /đã là tài khoản/i);

assert.match(mutationGuard({
  action: 'disable',
  actorUid: 'admin-1',
  targetUid: 'admin-1',
  targetIsActiveAdmin: true,
  otherActiveAdminCount: 2
}) || '', /chính tài khoản/);
assert.match(mutationGuard({
  action: 'delete',
  actorUid: 'admin-1',
  targetUid: 'admin-2',
  targetIsActiveAdmin: true,
  otherActiveAdminCount: 0
}) || '', /cuối cùng/);
assert.equal(mutationGuard({
  action: 'delete',
  actorUid: 'admin-1',
  targetUid: 'admin-2',
  targetIsActiveAdmin: true,
  otherActiveAdminCount: 1
}), null);
assert.equal(mutationGuard({
  action: 'disable',
  actorUid: 'admin-1',
  targetUid: 'staff-9',
  targetIsActiveAdmin: false,
  otherActiveAdminCount: 0
}), null);
assert.equal(mutationGuard({
  action: 'resetPassword',
  actorUid: 'admin-1',
  targetUid: 'admin-1',
  targetIsActiveAdmin: true,
  otherActiveAdminCount: 0
}), null);

assert.equal(passwordIssue('short'), 'Mật khẩu cần ít nhất 12 ký tự.');
assert.equal(passwordIssue('abcdefghijkl'), 'Mật khẩu cần có chữ hoa.');
assert.equal(passwordIssue(generateTempPassword((max) => randomInt(max))), null);

const audit = buildAudit({
  actorUid: 'admin-1',
  targetUid: 'staff-9',
  targetEmail: 'nv@mig.com.vn',
  action: 'Đặt lại mật khẩu'
});
assert.equal(audit.actorUid, 'admin-1');
assert.equal('password' in audit, false);
assert.equal(JSON.stringify(audit).toLowerCase().includes('password'), false);

console.log('policy.test.ts: all assertions passed');

assert.equal(callerIsMigAdmin({...admin, migClaim:false}),false);
assert.equal(callerIsMigAdmin({...admin, passwordResetRequired:true}),false);
assert.ok(mutationGuard({action:'enable',actorUid:'a',targetUid:'a',targetIsActiveAdmin:false,otherActiveAdminCount:1}));
