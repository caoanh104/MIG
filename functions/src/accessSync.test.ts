import assert from 'node:assert/strict';
import {
  accessLowered,
  alignClaims,
  emailFallbackAllowed,
  planAccessSync,
  planForLiveProfile,
  planFromCurrent,
  readAccessProfile,
  syncClaims,
  type AccessProfile,
} from './accessSync';

const base = (overrides: Partial<AccessProfile> = {}): AccessProfile => ({
  status: 'ACTIVE',
  role: 'DEPT_HEAD',
  departmentCode: 'PHONG_QA_QC',
  entity: 'ALL',
  email: 'a@mig.com.vn',
  ...overrides,
});

const claims = {
  admin: true,
  role: 'SUPREME_ADMIN',
  departmentCode: 'BAN_TONG_GIAM_DOC',
  migUploadTicket: 'GY-0001',
  migUploadExp: 10,
  migUploadOrder: 'plan-1',
  migUploadOrderEntity: 'MIG',
  migUploadOrderCollection: 'erp_order_shipments',
  migUploadOrderExp: 11,
  migOrderReadEntity: 'MIG',
  migOrderReadRecord: 'plan-1',
  migOrderReadCollection: 'erp_order_shipments',
  migOrderReadExp: 12,
  migOrderEntity: 'MIG',
  // Phase-1 document file grants must be revoked alongside support/order grants.
  migDocUp: 'MIG/doc-mig-kh-04/doc-mig-kh-04-r-a',
  migDocUpExp: 1710000000000,
  migDocRd: 'MIG/doc-mig-kh-04/doc-mig-kh-04-r-a',
  migDocRdExp: 1710000000000,
  migNcrUp: 'MIG/ncr-1',
  migNcrUpExp: 1710000000000,
  migNcrRd: 'MIG/ncr-1',
  migNcrRdExp: 1710000000000,
  migPcostUp: 'pcost-lead-01',
  migPcostUpEnt: 'MIG',
  migPcostUpExp: 13,
  migPcostRd: 'pcost-lead-01',
  migPcostRdEnt: 'MIG',
  migPcostRdExp: 14,
  migPcostRdScope: 'record',
  migHrUp: 'MIG/emp-mig',
  migHrUpExp: 1710000000000,
  migHrRd: 'MIG/emp-mig',
  migHrRdExp: 1710000000000,
  migRfqUp: 'lead-081',
  migRfqUpEnt: 'MIG',
  migRfqUpExp: 15,
  migRfqRd: 'lead-081',
  migRfqRdEnt: 'MIG',
  migRfqRdExp: 16,
  migStaff: true,
  passwordResetRequired: true,
  support: true,
};

function stripped(extra: Record<string, unknown> = {}) {
  return { migStaff: true, passwordResetRequired: true, ...extra };
}

const lock = planAccessSync(base(), base({ status: 'LOCKED' }));
assert.deepEqual(lock, { action: 'lock', disable: true, setLockedClaim: true });
assert.deepEqual(syncClaims(claims, lock), stripped({ locked: true }));
assert.equal(syncClaims(syncClaims(claims, lock), lock).admin, undefined);

const deleted = planAccessSync(base(), base({ status: 'DELETED' }));
assert.deepEqual(deleted, { action: 'lock', disable: true, setLockedClaim: true });

const pending = planAccessSync(base(), base({ status: 'PENDING' }));
assert.deepEqual(pending, { action: 'lock', disable: false, setLockedClaim: false });
assert.equal(syncClaims(claims, pending).locked, undefined);
assert.equal(syncClaims(claims, pending).role, undefined);
assert.equal(syncClaims(claims, pending).passwordResetRequired, true);

const createdLocked = planAccessSync(null, base({ status: 'LOCKED' }));
assert.equal(createdLocked.action, 'lock');
assert.equal(planAccessSync(null, base()).action, 'none');
assert.deepEqual(planAccessSync(base(), null), { action: 'lock', disable: true, setLockedClaim: true });
assert.deepEqual(planFromCurrent(null), { action: 'lock', disable: true, setLockedClaim: true });
assert.equal(planFromCurrent(base()).action, 'sync');
assert.equal(
  planForLiveProfile(base({ role: 'DEPT_HEAD', departmentCode: 'PHONG_TAI_CHINH_KE_TOAN' }), base({ role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU' })).action,
  'demote'
);
assert.equal(
  planForLiveProfile(base({ entity: 'ALL' }), base({ entity: 'MIG' })).action,
  'demote'
);
assert.equal(
  planForLiveProfile(base({ role: 'STAFF' }), base({ role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC' })).action,
  'sync'
);

const unlock = planAccessSync(base({ status: 'LOCKED', role: 'STAFF' }), base({ role: 'STAFF' }));
assert.deepEqual(unlock, { action: 'unlock', stripPrivileges: false });
const unlockedClaims = syncClaims({ ...claims, locked: true }, unlock);
assert.equal(unlockedClaims.locked, undefined);
assert.equal(unlockedClaims.admin, undefined);
assert.equal(unlockedClaims.role, 'SUPREME_ADMIN');
assert.equal(unlockedClaims.migStaff, true);

const unlockLower = planAccessSync(base({ status: 'LOCKED', role: 'SUPREME_ADMIN' }), base({ role: 'STAFF' }));
assert.deepEqual(unlockLower, { action: 'unlock', stripPrivileges: true });
assert.equal(syncClaims(claims, unlockLower).role, undefined);
assert.equal(syncClaims(claims, unlockLower).admin, undefined);

assert.equal(planAccessSync(base({ role: 'SUPREME_ADMIN' }), base({ role: 'DEPT_HEAD' })).action, 'demote');
assert.equal(planAccessSync(base({ role: 'STAFF' }), base({ role: 'DEPT_HEAD' })).action, 'none');
assert.equal(
  planAccessSync(base({ departmentCode: 'PHONG_QA_QC' }), base({ departmentCode: 'PHONG_KINH_DOANH' })).action,
  'demote'
);
assert.equal(
  planAccessSync(base({ departmentCode: 'PHONG_QA_QC' }), base({ departmentCode: 'BAN_TONG_GIAM_DOC' })).action,
  'none'
);
assert.equal(planAccessSync(base({ entity: 'ALL' }), base({ entity: 'MIG' })).action, 'demote');
assert.equal(planAccessSync(base({ entity: 'MIG' }), base({ entity: 'MVN' })).action, 'demote');
assert.equal(planAccessSync(base({ entity: 'MIG' }), base({ entity: 'ALL' })).action, 'none');
assert.equal(planAccessSync(base(), base()).action, 'none');
assert.equal(accessLowered(base({ role: 'STAFF' }), base({ role: 'SUPREME_ADMIN' })), false);

const demote = planAccessSync(base({ role: 'SUPREME_ADMIN' }), base({ role: 'STAFF' }));
const demoted = syncClaims(claims, demote);
assert.equal(demoted.admin, undefined);
assert.equal(demoted.departmentCode, undefined);
assert.equal(demoted.migUploadOrder, undefined);
assert.equal(demoted.migOrderReadExp, undefined);
for (const key of [
  'migDocUp', 'migDocUpExp', 'migDocRd', 'migDocRdExp',
  'migNcrUp', 'migNcrUpExp', 'migNcrRd', 'migNcrRdExp',
  'migPcostUp', 'migPcostUpEnt', 'migPcostUpExp',
  'migPcostRd', 'migPcostRdEnt', 'migPcostRdExp', 'migPcostRdScope',
  'migHrUp', 'migHrUpExp', 'migHrRd', 'migHrRdExp',
  'migRfqUp', 'migRfqUpEnt', 'migRfqUpExp',
  'migRfqRd', 'migRfqRdEnt', 'migRfqRdExp',
]) {
  assert.equal(demoted[key as keyof typeof demoted], undefined, 'demote must revoke ' + key);
}
assert.equal(demoted.locked, undefined);
assert.equal(demoted.support, undefined);
assert.equal(demoted.financeDuty, undefined);
assert.equal(demoted.canSignSeal, undefined);

const again = syncClaims(demoted, demote);
assert.deepEqual(again, demoted);

assert.equal(readAccessProfile({ status: 'LOCKED', email: ' A@MIG.com.vn ' }).email, 'a@mig.com.vn');
assert.equal(readAccessProfile({}).status, '');
assert.equal(planAccessSync(base({ status: '' }), base({ status: 'ACTIVE' })).action, 'none');

const upward = alignClaims(
  {
    admin: true,
    role: 'DEPT_HEAD',
    departmentCode: 'PHONG_KINH_DOANH',
    support: true,
    financeDuty: 'KE_TOAN_TRUONG',
    canSignSeal: true,
    migUploadTicket: 'GY-1',
    migStaff: true,
  },
  base({ role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC', financeDuty: '' })
);
assert.equal(upward.changed, true);
assert.equal(upward.claims.role, 'DEPT_HEAD');
assert.equal(upward.claims.departmentCode, undefined);
assert.equal(upward.claims.admin, undefined);
assert.equal(upward.claims.support, undefined);
assert.equal(upward.claims.financeDuty, undefined);
assert.equal(upward.claims.canSignSeal, undefined);
assert.equal(upward.claims.migUploadTicket, undefined);
for (const key of ['migDocUp', 'migDocUpExp', 'migDocRd', 'migDocRdExp']) {
  assert.equal(
    alignClaims({ ...claims, role: 'SUPREME_ADMIN' }, base({ role: 'DEPT_HEAD' })).claims[key],
    undefined,
    'profile/claim mismatch must revoke ' + key
  );
}
assert.equal(upward.claims.migStaff, true);

const same = alignClaims(
  { role: 'DEPT_HEAD', departmentCode: 'PHONG_QA_QC', migStaff: true },
  base()
);
assert.equal(same.changed, false);
assert.equal(same.claims.role, 'DEPT_HEAD');
const unchangedDocClaim = alignClaims({
  role: 'DEPT_HEAD', departmentCode: 'PHONG_QA_QC', migStaff: true,
  migDocRd: 'MIG/doc-mig-kh-04/doc-mig-kh-04-r-a', migDocRdExp: 1710000000000,
  migNcrRd: 'MIG/ncr-1', migNcrRdExp: 1710000000000,
  migPcostRd: 'pcost-lead-01', migPcostRdEnt: 'MIG', migPcostRdExp: 14, migPcostRdScope: 'record',
  migRfqRd: 'lead-081', migRfqRdEnt: 'MIG', migRfqRdExp: 16,
}, base());
assert.equal(unchangedDocClaim.changed, false, 'unchanged staff privileges must not trigger grant revocation');
assert.equal(unchangedDocClaim.claims.migDocRd, 'MIG/doc-mig-kh-04/doc-mig-kh-04-r-a');
assert.equal(unchangedDocClaim.claims.migNcrRd, 'MIG/ncr-1');
assert.equal(unchangedDocClaim.claims.migPcostRd, 'pcost-lead-01');
assert.equal(unchangedDocClaim.claims.migPcostRdScope, 'record');
assert.equal(unchangedDocClaim.claims.migRfqRd, 'lead-081');

assert.equal(emailFallbackAllowed({
  profileId: 'usr-1',
  indexProfileId: 'usr-1',
  authUidHasProfile: false,
  authUidStatus: '',
  unlocking: false,
}), true);
assert.equal(emailFallbackAllowed({
  profileId: 'usr-stale',
  indexProfileId: 'usr-real',
  authUidHasProfile: false,
  authUidStatus: '',
  unlocking: false,
}), false);
assert.equal(emailFallbackAllowed({
  profileId: 'usr-1',
  indexProfileId: 'usr-1',
  authUidHasProfile: true,
  authUidStatus: 'LOCKED',
  unlocking: true,
}), false);
assert.equal(emailFallbackAllowed({
  profileId: 'usr-1',
  indexProfileId: 'usr-1',
  authUidHasProfile: true,
  authUidStatus: 'ACTIVE',
  unlocking: false,
}), false);

console.log('accessSync.test.ts: passed');
