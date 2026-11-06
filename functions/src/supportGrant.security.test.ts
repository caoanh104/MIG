/**
 * Shared Firebase Auth boundary for support-upload claims.
 * Synthetic pure-policy probes; run against actual Auth/Firestore/Functions Emulator too.
 * No Production resources or secrets.
 */
import assert from 'node:assert/strict';
import { decideSupportUploadGrant, type UploadGrantInput } from './uploadGrant';

const NOW = 1_700_000_000_000;
const base: UploadGrantInput = {
  signedIn: true,
  emailVerified: true,
  email: 'staff@qa.invalid',
  uid: 'employee-qa',
  lockedClaim: false,
  adminClaim: false,
  supportClaim: false,
  tokenRole: 'STAFF',
  profileStatus: 'ACTIVE',
  ticketExists: true,
  ticketId: 'GY-1234',
  reporterUid: 'reporter-qa',
  assigneeUid: 'assigned-qa',
  ticketStatus: 'NEW',
  files: [{ leaf: 'supportcase01.png', contentType: 'image/png', size: 2048 }],
  nowMs: NOW,
};

function expectDecision(
  name: string,
  expected: boolean,
  overrides: Partial<UploadGrantInput> & { migOperatorApproved?: boolean },
) {
  const result = decideSupportUploadGrant({
    ...base,
    migOperatorApproved: false,
    ...overrides,
  } as UploadGrantInput);
  assert.equal(result.ok, expected, name + ': ' + JSON.stringify(result));
}

// Negative: foreign shared-project Auth claims must never make an operator.
expectDecision('foreign-admin-no-MIG-profile', false, {
  profileStatus: null, adminClaim: true, tokenRole: 'SUPREME_ADMIN',
});
expectDecision('foreign-support-no-MIG-profile', false, {
  profileStatus: null, supportClaim: true, tokenRole: 'SUPPORT',
});
expectDecision('stale-token-admin-ordinary-HR-profile', false, {
  adminClaim: true, tokenRole: 'SUPREME_ADMIN', profileStatus: 'ACTIVE',
});
expectDecision('hardcoded-email-without-persisted-MIG-operator', false, {
  email: 'admin@mig.com.vn', profileStatus: null,
});
expectDecision('closed-ticket-no-persisted-operator', false, {
  ticketStatus: 'CLOSED', uid: 'reporter-qa', reporterUid: 'reporter-qa',
  supportClaim: true,
});

// Positive: legitimate support operator may work on other staff ticket, even closed.
expectDecision('persisted-MIG-support-operator', true, {
  migOperatorApproved: true, ticketStatus: 'CLOSED',
});
expectDecision('persisted-MIG-board-operator', true, {
  migOperatorApproved: true, ticketStatus: 'NEW',
});
// Positive: support remains available for authenticated ticket reporter/assignee,
// including external/customer identity without MIG employee role, on OPEN ticket.
expectDecision('ordinary-reporter-open-ticket', true, {
  uid: 'reporter-qa', reporterUid: 'reporter-qa',
});
expectDecision('ordinary-assignee-open-ticket', true, {
  uid: 'assigned-qa', assigneeUid: 'assigned-qa',
});
console.log('supportGrant.security.test.ts: 9 synthetic operator/reporter/assignee cases passed');
