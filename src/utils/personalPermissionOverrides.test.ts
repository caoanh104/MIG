import assert from 'node:assert/strict';
import {
  resolvePersonalPermission,
  type PermissionAction,
  type PermissionResolutionInput,
  type PersonalPermissionOverride,
  type PermissionSubject
} from './personalPermissionOverrides';

const NOW = '2026-11-05T02:00:00.000Z';
const sales: PermissionSubject = {
  uid: 'uid-sales-a', entity: 'MIG', status: 'ACTIVE', accountKind: 'STAFF',
  role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH'
};
const baseline: PermissionResolutionInput = {
  subject: sales, entity: 'MIG', subsystemCode: '04_CRM', action: 'VIEW',
  baseAllowed: true, asOf: NOW, overrides: []
};
const common: PersonalPermissionOverride = {
  subjectUid: sales.uid, entity: 'MIG', subsystemCode: '04_CRM', action: 'VIEW',
  decision: 'ALLOW', approvedByUid: 'uid-security-owner',
  approvalTicketId: 'ACCESS-2026-01', reason: 'Temporary cross-team assignment',
  expiresAt: '2026-12-01T00:00:00.000Z'
};
let assertions = 0;
function check(input: PermissionResolutionInput, expected: boolean, source: string): void {
  const outcome = resolvePersonalPermission(input);
  assert.equal(outcome.allowed, expected, `${source}: ${outcome.reason}`);
  assert.equal(outcome.source, source);
  assertions += 1;
}
function withRules(rules: PersonalPermissionOverride[], diff: Partial<PermissionResolutionInput> = {}): PermissionResolutionInput {
  return { ...baseline, ...diff, overrides: rules };
}

// Positive controls — ordinary inherited role permissions and approved exceptions.
check(baseline, true, 'INHERITED');
check({ ...baseline, baseAllowed: false }, false, 'INHERITED');
check(withRules([common], { baseAllowed: false }), true, 'PERSONAL_ALLOW');
check(withRules([{ ...common, decision: 'INHERIT' }]), true, 'INHERITED');
check(withRules([common], { baseAllowed: true }), true, 'PERSONAL_ALLOW');
check(withRules([{ ...common, action: 'EDIT' }]), true, 'INHERITED');

// Negative controls — an explicit deny defeats both group inheritance and individual allow.
const deny = { ...common, decision: 'DENY' } as const;
check(withRules([deny]), false, 'PERSONAL_DENY');
check(withRules([common, deny]), false, 'PERSONAL_DENY');
check(withRules([deny, common]), false, 'PERSONAL_DENY');
check(withRules([deny], { baseAllowed: false }), false, 'PERSONAL_DENY');

// No identity by human name, email, title or department: canonical Auth UID only.
check(withRules([{ ...common, subjectUid: 'uid-other-person' }], { baseAllowed: false }), false, 'INHERITED');
check(withRules([{ ...common, entity: 'MVN' }], { baseAllowed: false }), false, 'INHERITED');
check(withRules([{ ...common, subsystemCode: '15_TAI_CHINH' }], { baseAllowed: false }), false, 'INHERITED');
check(withRules([common], { subject: { ...sales, uid: 'uid-other-person' }, baseAllowed: false }), false, 'INHERITED');

// Invalid identity/status/customer and scope ALWAYS override a permitted base.
for (const status of ['LOCKED', 'PENDING', 'DELETED'] as const) {
  check(withRules([common], { subject: { ...sales, status } }), false, 'HARD_DENY');
}
check(withRules([common], { subject: { ...sales, accountKind: 'CUSTOMER' } }), false, 'HARD_DENY');
check(withRules([common], { subject: null }), false, 'HARD_DENY');
check(withRules([common], { subject: { ...sales, uid: '' } }), false, 'HARD_DENY');
check(withRules([common], { entity: 'MVN' }), false, 'HARD_DENY');
check(withRules([common], { subject: { ...sales, entity: 'ALL' }, entity: 'MVN' }), false, 'HARD_DENY');
check(withRules([{ ...common, entity: 'MVN' }], {
  subject: { ...sales, entity: 'ALL', role: 'SUPREME_ADMIN' },
  entity: 'MVN', baseAllowed: false
}), true, 'PERSONAL_ALLOW');

// Time-bounded grant. Expired or future grants revert to base; malformed grant fails closed.
check(withRules([{ ...common, validFrom: '2026-12-02T00:00:00.000Z', expiresAt: '2026-12-10T00:00:00.000Z' }], { baseAllowed: false }), false, 'INHERITED');
check(withRules([{ ...common, expiresAt: '2026-11-05T02:00:00.000Z' }], { baseAllowed: false }), false, 'INHERITED');
check(withRules([{ ...common, expiresAt: 'bad-date' }]), false, 'HARD_DENY');
check(withRules([{ ...common, validFrom: '2026-12-02T00:00:00.000Z', expiresAt: '2026-12-01T00:00:00.000Z' }]), false, 'HARD_DENY');
check({ ...baseline, asOf: 'no-date' }, false, 'HARD_DENY');

// Positive per-user ALLOW requires different approver, ticket and time limit.
check(withRules([{ ...common, approvedByUid: undefined }], { baseAllowed: false }), false, 'HARD_DENY');
check(withRules([{ ...common, approvedByUid: sales.uid }], { baseAllowed: false }), false, 'HARD_DENY');
check(withRules([{ ...common, approvalTicketId: '' }], { baseAllowed: false }), false, 'HARD_DENY');
check(withRules([{ ...common, expiresAt: undefined }], { baseAllowed: false }), false, 'HARD_DENY');
check(withRules([{ ...common, reason: '' }]), false, 'HARD_DENY');
check(withRules([{ ...common, decision: 'SUPERUSER' as PersonalPermissionOverride['decision'] }]), false, 'HARD_DENY');

// Sensitive actions cannot be elevated by per-person override even with a valid ticket.
const protectedActions: PermissionAction[] = [
  'APPROVE', 'SIGN_SEAL', 'CONFIRM_CASH', 'DELETE', 'MANAGE_ACCESS'
];
for (const action of protectedActions) {
  check(withRules([{ ...common, action }], { action, baseAllowed: false }), false, 'INHERITED');
  check(withRules([{ ...common, action, decision: 'DENY' }], { action, baseAllowed: true }), false, 'PERSONAL_DENY');
}
check(withRules([{ ...common, action: 'CREATE' }], { action: 'CREATE', baseAllowed: false }), true, 'PERSONAL_ALLOW');
check(withRules([{ ...common, action: 'EDIT' }], { action: 'EDIT', baseAllowed: false }), true, 'PERSONAL_ALLOW');
check(withRules([{ ...common, action: 'EXPORT_PRINT' }], { action: 'EXPORT_PRINT', baseAllowed: false }), true, 'PERSONAL_ALLOW');

// Scope/expires safety: a previous DENY ceases only after its formally defined expiration.
check(withRules([{ ...deny, expiresAt: '2026-10-01T00:00:00.000Z' }]), true, 'INHERITED');
console.log(`personalPermissionOverrides.test.ts: ${assertions} positive/negative assertions passed (pure resolver; no server wiring)`);
