import assert from 'node:assert/strict';
import {
  resolvePersonalPermission,
  type PersonalPermissionCheck,
  type PersonalPermissionOverride
} from './personalPermissionPolicy';

const inherited: PersonalPermissionCheck = {
  actor: {
    uid: 'uid-sales',
    status: 'ACTIVE',
    accountKind: 'STAFF',
    emailVerified: true,
    entity: 'MIG',
    role: 'STAFF'
  },
  moduleCode: '04_CRM',
  action: 'VIEW',
  resourceEntity: 'MIG',
  resourceCreatedByUid: 'uid-other',
  at: '2026-11-05T07:00:00Z',
  knownModules: ['04_CRM', '09_KHO_TRUY_XUAT', '15_TAI_CHINH'],
  departmentModules: ['04_CRM'],
  roleAllowedActions: ['VIEW', 'CREATE', 'EDIT'],
  personalOverrides: [],
  validatedSensitiveActions: []
};

const allowedWarehouse: PersonalPermissionOverride = {
  targetUid: 'uid-sales',
  moduleCode: '09_KHO_TRUY_XUAT',
  action: 'VIEW',
  state: 'ALLOW',
  reason: 'Kiêm nhiệm giám sát tồn kho',
  approvedByUid: 'uid-admin',
  approvedAt: '2026-11-01T07:00:00Z',
  expiresAt: '2026-12-01T07:00:00Z'
};
const denyCrm: PersonalPermissionOverride = {
  targetUid: 'uid-sales',
  moduleCode: '04_CRM',
  action: 'VIEW',
  state: 'DENY',
  reason: 'Tạm hạn chế quyền xem khách hàng'
};

function check(patch: Partial<PersonalPermissionCheck> = {}) {
  return resolvePersonalPermission({ ...inherited, ...patch });
}
function result(allowed: boolean, reason: string, patch: Partial<PersonalPermissionCheck> = {}) {
  const actual = check(patch);
  assert.equal(actual.allowed, allowed, JSON.stringify(actual));
  assert.equal(actual.reason, reason);
}

let total = 0;
function test(name: string, fn: () => void) {
  fn();
  total++;
  console.log('PASS RBAC-' + String(total).padStart(2, '0') + ' ' + name);
}

test('department module and role action are both required for inherited VIEW', () => {
  const got = check();
  assert.equal(got.allowed, true);
  assert.equal(got.source, 'INHERITED');
});
test('department module without role action is denied', () => result(false, 'NO_EFFECTIVE_GRANT', {
  roleAllowedActions: ['CREATE']
}));
test('role action without department module is denied', () => result(false, 'NO_EFFECTIVE_GRANT', {
  departmentModules: []
}));
test('unlisted module is denied', () => result(false, 'UNKNOWN_PERMISSION', {
  moduleCode: 'NOT_A_MODULE'
}));
test('individual can get extra warehouse VIEW with approved time-bound exception', () => {
  const got = check({
    moduleCode: '09_KHO_TRUY_XUAT',
    departmentModules: [],
    personalOverrides: [allowedWarehouse]
  });
  assert.equal(got.allowed, true);
  assert.equal(got.source, 'PERSONAL_ALLOW');
});
test('individual explicit DENY overrides inherited department CRM right', () => {
  const got = check({ personalOverrides: [denyCrm] });
  assert.equal(got.allowed, false);
  assert.equal(got.source, 'PERSONAL_DENY');
});
test('DENY wins even if another approved personal ALLOW is present', () => result(false, 'PERSONAL_EXPLICIT_DENY', {
  personalOverrides: [
    denyCrm,
    { ...allowedWarehouse, moduleCode: '04_CRM' }
  ]
}));
test('personal DENY must not erase rights to other actions', () => result(true, 'ROLE_AND_DEPARTMENT', {
  action: 'CREATE',
  personalOverrides: [denyCrm]
}));
test('personal DENY must not apply to another user', () => result(true, 'ROLE_AND_DEPARTMENT', {
  personalOverrides: [{ ...denyCrm, targetUid: 'uid-other' }]
}));
test('expired personal DENY falls back to valid inherited grant', () => result(true, 'ROLE_AND_DEPARTMENT', {
  personalOverrides: [{ ...denyCrm, expiresAt: '2026-11-01T00:00:00Z' }]
}));
test('expired personal ALLOW is not an entitlement', () => result(false, 'NO_EFFECTIVE_GRANT', {
  moduleCode: '09_KHO_TRUY_XUAT',
  departmentModules: [],
  personalOverrides: [{ ...allowedWarehouse, expiresAt: inherited.at }]
}));
test('personal ALLOW without expiry never confers exceptional permission', () => result(false, 'NO_EFFECTIVE_GRANT', {
  moduleCode: '09_KHO_TRUY_XUAT',
  departmentModules: [],
  personalOverrides: [{ ...allowedWarehouse, expiresAt: undefined }]
}));
test('personal ALLOW without approver never confers exceptional permission', () => result(false, 'NO_EFFECTIVE_GRANT', {
  moduleCode: '09_KHO_TRUY_XUAT',
  departmentModules: [],
  personalOverrides: [{ ...allowedWarehouse, approvedByUid: '' }]
}));
test('self-approved extra personal ALLOW is rejected', () => result(false, 'NO_EFFECTIVE_GRANT', {
  moduleCode: '09_KHO_TRUY_XUAT',
  departmentModules: [],
  personalOverrides: [{ ...allowedWarehouse, approvedByUid: 'uid-sales' }]
}));
test('future-dated exception cannot activate early', () => result(false, 'NO_EFFECTIVE_GRANT', {
  moduleCode: '09_KHO_TRUY_XUAT',
  departmentModules: [],
  personalOverrides: [{ ...allowedWarehouse, approvedAt: '2026-11-06T00:00:00Z' }]
}));
test('INHERIT override has no independent granting power', () => result(false, 'NO_EFFECTIVE_GRANT', {
  departmentModules: [],
  personalOverrides: [{ ...denyCrm, state: 'INHERIT' }]
}));
test('locked staff is denied regardless of inherited or personal grants', () => result(false, 'INACTIVE_OR_UNVERIFIED_STAFF', {
  actor: { ...inherited.actor, status: 'LOCKED' },
  personalOverrides: [{ ...allowedWarehouse, moduleCode: '04_CRM' }]
}));
test('deleted staff is denied', () => result(false, 'INACTIVE_OR_UNVERIFIED_STAFF', {
  actor: { ...inherited.actor, status: 'DELETED' }
}));
test('pending staff is denied', () => result(false, 'INACTIVE_OR_UNVERIFIED_STAFF', {
  actor: { ...inherited.actor, status: 'PENDING' }
}));
test('CUSTOMER with stale staff grants is denied', () => result(false, 'INACTIVE_OR_UNVERIFIED_STAFF', {
  actor: { ...inherited.actor, accountKind: 'CUSTOMER' },
  personalOverrides: [{ ...allowedWarehouse, moduleCode: '04_CRM' }]
}));
test('email not verified is denied', () => result(false, 'INACTIVE_OR_UNVERIFIED_STAFF', {
  actor: { ...inherited.actor, emailVerified: false }
}));
test('another legal entity is forbidden even with explicit ALLOW', () => result(false, 'LEGAL_ENTITY_SCOPE', {
  moduleCode: '09_KHO_TRUY_XUAT',
  departmentModules: [],
  resourceEntity: 'MVN',
  personalOverrides: [allowedWarehouse]
}));
test('entity ALL on ordinary staff is not cross-entity authority', () => result(false, 'LEGAL_ENTITY_SCOPE', {
  actor: { ...inherited.actor, entity: 'ALL' },
  resourceEntity: 'MSG'
}));
test('approved ALL-entity board admin can inherit authorization', () => result(true, 'ROLE_AND_DEPARTMENT', {
  actor: { ...inherited.actor, entity: 'ALL', role: 'SUPREME_ADMIN' },
  resourceEntity: 'MSG'
}));
test('valid personal VIEW grant cannot bypass privileged cash confirmation duty', () => result(false, 'SENSITIVE_BUSINESS_CONTROL', {
  moduleCode: '15_TAI_CHINH',
  action: 'CONFIRM_CASH',
  departmentModules: [],
  roleAllowedActions: [],
  personalOverrides: [{ ...allowedWarehouse, moduleCode: '15_TAI_CHINH', action: 'CONFIRM_CASH' }]
}));
test('server-qualified accountant still needs actual module or explicit grant', () => result(false, 'NO_EFFECTIVE_GRANT', {
  moduleCode: '15_TAI_CHINH',
  action: 'CONFIRM_CASH',
  validatedSensitiveActions: ['CONFIRM_CASH']
}));
test('server-qualified accountant with scoped permission can confirm other person receipt', () => result(true, 'ROLE_AND_DEPARTMENT', {
  moduleCode: '15_TAI_CHINH',
  action: 'CONFIRM_CASH',
  departmentModules: ['15_TAI_CHINH'],
  roleAllowedActions: ['CONFIRM_CASH'],
  validatedSensitiveActions: ['CONFIRM_CASH']
}));
test('maker-checker blocks person confirming own receipt', () => result(false, 'MAKER_CHECKER_CONFLICT', {
  moduleCode: '15_TAI_CHINH',
  action: 'CONFIRM_CASH',
  resourceCreatedByUid: 'uid-sales',
  departmentModules: ['15_TAI_CHINH'],
  roleAllowedActions: ['CONFIRM_CASH'],
  validatedSensitiveActions: ['CONFIRM_CASH']
}));
test('maker-checker blocks self approval even with personal grant', () => result(false, 'MAKER_CHECKER_CONFLICT', {
  action: 'APPROVE',
  resourceCreatedByUid: 'uid-sales',
  validatedSensitiveActions: ['APPROVE'],
  personalOverrides: [{ ...allowedWarehouse, moduleCode: '04_CRM', action: 'APPROVE' }]
}));
test('salary VIEW cannot bypass verified business right', () => result(false, 'SENSITIVE_BUSINESS_CONTROL', {
  action: 'VIEW_PAYROLL',
  personalOverrides: [{ ...allowedWarehouse, moduleCode: '04_CRM', action: 'VIEW_PAYROLL' }]
}));
test('ordinary account cannot SIGN without server-validated signing credential', () => result(false, 'SENSITIVE_BUSINESS_CONTROL', {
  action: 'SIGN',
  personalOverrides: [{ ...allowedWarehouse, moduleCode: '04_CRM', action: 'SIGN' }]
}));
test('invalid client-local datetime fails closed', () => result(false, 'INVALID_TIME', {
  at: '2026-11-05T07:00:00'
}));
test('invalid calendar date fails closed', () => result(false, 'INVALID_TIME', {
  at: '2026-02-30T07:00:00Z'
}));

test('maker-checker fails closed when original preparer UID is absent', () => result(false, 'MAKER_CHECKER_CONFLICT', {
  action: 'APPROVE',
  resourceCreatedByUid: undefined,
  roleAllowedActions: ['APPROVE'],
  validatedSensitiveActions: ['APPROVE']
}));
test('malformed explicit DENY expiry must not fall back to inherited allow', () => result(false, 'MALFORMED_OVERRIDE', {
  personalOverrides: [{ ...denyCrm, expiresAt: 'not-a-date' }]
}));

console.log('personalPermissionPolicy.test.ts: ' + total + '/' + total + ' PASS (pure domain only; NOT Firestore security/UAT)');
