import assert from 'node:assert/strict';
import { desiredAuthDisabled, planForLiveProfile, readAccessProfile } from './accessSync';

const profile = (status: string, role = 'DEPT_HEAD') => readAccessProfile({
  email: 'qa-auth-disabled@mig.example', status, role,
  departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG',
});

// NEGATIVE: normal active edits and demotion do NOT undo an out-of-band Auth disable.
const activeEdit = planForLiveProfile(profile('ACTIVE'), profile('ACTIVE'));
assert.deepEqual(activeEdit, { action: 'sync' });
assert.equal(desiredAuthDisabled(activeEdit, true), true);
assert.equal(desiredAuthDisabled(activeEdit, false), false);
const demote = planForLiveProfile(profile('ACTIVE', 'SUPREME_ADMIN'), profile('ACTIVE', 'STAFF'));
assert.equal(demote.action, 'demote');
assert.equal(desiredAuthDisabled(demote, true), true);
const createdActive = planForLiveProfile(null, profile('ACTIVE'));
assert.equal(createdActive.action, 'sync');
assert.equal(desiredAuthDisabled(createdActive, true), true);

// POSITIVE: intentional inactive -> ACTIVE transition can enable Auth.
for (const prior of ['LOCKED', 'DELETED', 'PENDING']) {
  const unlock = planForLiveProfile(profile(prior), profile('ACTIVE'));
  assert.equal(unlock.action, 'unlock', prior);
  assert.equal(desiredAuthDisabled(unlock, true), false, prior);
}
const loweredUnlock = planForLiveProfile(profile('LOCKED', 'SUPREME_ADMIN'), profile('ACTIVE', 'STAFF'));
assert.deepEqual(loweredUnlock, { action: 'unlock', stripPrivileges: true });

// Inactive and deletion continue to fail closed.
const lock = planForLiveProfile(profile('ACTIVE'), profile('LOCKED'));
assert.equal(lock.action, 'lock');
assert.equal(desiredAuthDisabled(lock, false), true);
assert.equal(desiredAuthDisabled(lock, true), true);
const gone = planForLiveProfile(profile('ACTIVE'), null);
assert.equal(desiredAuthDisabled(gone, false), true);

// PENDING while still inactive must not implicitly re-enable disabled Auth.
const pending = planForLiveProfile(profile('LOCKED'), profile('PENDING'));
assert.equal(pending.action, 'lock');
assert.equal(desiredAuthDisabled(pending, true), true);

console.log('authSyncEnablePlan.test.ts: PASS (sync, demote, inactive, intentional unlock)');
