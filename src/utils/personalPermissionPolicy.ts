/**
 * MIG personnel-specific access decision contract — PROPOSAL / pure domain only.
 *
 * This is an explanatory and testable policy model, NOT a Firebase security gate.
 * Callers may supply only server-verified identity, source rules, approval
 * records, business controls and resource attributes. Never trust UI/token
 * claims for mutable business roles or override provenance.
 */

export const PERSONAL_PERMISSION_ACTIONS = [
  'VIEW', 'CREATE', 'EDIT', 'DELETE',
  'APPROVE', 'SIGN', 'EXPORT', 'CONFIRM_CASH', 'VIEW_PAYROLL'
] as const;

export type PersonalPermissionAction = typeof PERSONAL_PERMISSION_ACTIONS[number];
export type PersonalPermissionState = 'INHERIT' | 'ALLOW' | 'DENY';
export type PersonalEntity = 'MIG' | 'MVN' | 'MSG';
export type PersonalDecisionSource =
  | 'HARD_DENY'
  | 'PERSONAL_DENY'
  | 'PERSONAL_ALLOW'
  | 'INHERITED'
  | 'DEFAULT_DENY';

export interface VerifiedPersonnel {
  /** Stable Firebase Auth UID, verified against canonical persisted MIG profile. */
  uid: string;
  status: 'ACTIVE' | 'PENDING' | 'LOCKED' | 'DELETED';
  accountKind: 'STAFF' | 'CUSTOMER';
  emailVerified: boolean;
  entity: PersonalEntity | 'ALL';
  role: 'SUPREME_ADMIN' | 'DEPT_HEAD' | 'STAFF';
}

export interface PersonalPermissionOverride {
  /** Must bind to exact canonical UID, never free-text name or email. */
  targetUid: string;
  moduleCode: string;
  action: PersonalPermissionAction;
  state: PersonalPermissionState;
  reason: string;
  /** Human owner/approver, independently validated by the server on write. */
  approvedByUid?: string;
  approvedAt?: string;
  /** Mandatory for exceptional ALLOW; INHERIT is represented by no override. */
  expiresAt?: string;
}

export interface PersonalPermissionCheck {
  actor: VerifiedPersonnel;
  moduleCode: string;
  action: PersonalPermissionAction;
  resourceEntity: PersonalEntity;
  /** The record initiator, for maker/checker controls. */
  resourceCreatedByUid?: string;
  at: string; // Trusted server UTC time in any production adapter.
  /** Canonical module codes from trusted catalogue. */
  knownModules: readonly string[];
  /** Role and department baselines are independent constraints, not union. */
  departmentModules: readonly string[];
  roleAllowedActions: readonly PersonalPermissionAction[];
  /** Current persisted override list loaded with staff profile (zero extra lookups). */
  personalOverrides: readonly PersonalPermissionOverride[];
  /**
   * Trusted server-validated business eligibility (e.g. Finance duty + approval
   * limits, signing identity); not a client-supplied bypass flag.
   */
  validatedSensitiveActions: readonly PersonalPermissionAction[];
}

export interface PersonalPermissionDecision {
  allowed: boolean;
  source: PersonalDecisionSource;
  reason: string;
}

const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const SENSITIVE: readonly PersonalPermissionAction[] = [
  'APPROVE', 'SIGN', 'CONFIRM_CASH', 'VIEW_PAYROLL', 'DELETE'
];
const MAKER_CHECKER: readonly PersonalPermissionAction[] = ['APPROVE', 'CONFIRM_CASH'];
const DENY = (reason: string, source: PersonalDecisionSource): PersonalPermissionDecision =>
  ({ allowed: false, source, reason });
const ALLOW = (reason: string, source: PersonalDecisionSource): PersonalPermissionDecision =>
  ({ allowed: true, source, reason });

function utc(iso: string | undefined): number | null {
  if (typeof iso !== 'string' || !UTC.test(iso)) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  if (new Date(at).toISOString().slice(0, 19) !== iso.slice(0, 19)) return null;
  return at;
}

function activeAt(override: PersonalPermissionOverride, at: number): boolean {
  if (override.expiresAt === undefined) return true;
  const exp = utc(override.expiresAt);
  return exp !== null && at < exp;
}

function authorizedAllow(
  override: PersonalPermissionOverride,
  actor: VerifiedPersonnel,
  at: number
): boolean {
  // The server MUST separately enforce that approvedByUid was a real,
  // authorized approver; this pure gate only rejects bad provenance shape.
  const approved = utc(override.approvedAt);
  const expires = utc(override.expiresAt);
  return override.state === 'ALLOW' &&
    typeof override.reason === 'string' &&
    override.reason.trim().length >= 5 &&
    typeof override.approvedByUid === 'string' &&
    override.approvedByUid.length > 0 &&
    override.approvedByUid !== actor.uid &&
    approved !== null && approved <= at &&
    expires !== null && expires > approved && at < expires;
}

/**
 * Returns *one* effective decision for an action on one module/resource.
 * No Firestore get/exists — entirely in memory.
 */
export function resolvePersonalPermission(input: PersonalPermissionCheck): PersonalPermissionDecision {
  const { actor, action, moduleCode } = input;
  const at = utc(input.at);
  if (at === null) return DENY('INVALID_TIME', 'HARD_DENY');
  if (!actor.uid || !actor.emailVerified || actor.status !== 'ACTIVE' ||
      actor.accountKind !== 'STAFF') {
    return DENY('INACTIVE_OR_UNVERIFIED_STAFF', 'HARD_DENY');
  }
  if (!input.knownModules.includes(moduleCode) ||
      !PERSONAL_PERMISSION_ACTIONS.includes(action)) {
    return DENY('UNKNOWN_PERMISSION', 'HARD_DENY');
  }
  if (!(actor.entity === input.resourceEntity ||
        (actor.entity === 'ALL' && actor.role === 'SUPREME_ADMIN'))) {
    return DENY('LEGAL_ENTITY_SCOPE', 'HARD_DENY');
  }

  if (SENSITIVE.includes(action) && !input.validatedSensitiveActions.includes(action)) {
    return DENY('SENSITIVE_BUSINESS_CONTROL', 'HARD_DENY');
  }
  if (MAKER_CHECKER.includes(action) &&
      (!input.resourceCreatedByUid || actor.uid === input.resourceCreatedByUid)) {
    // Missing initiator provenance must never mean "safe to self-approve".
    return DENY('MAKER_CHECKER_CONFLICT', 'HARD_DENY');
  }

  const matching = input.personalOverrides.filter(rule =>
    rule.targetUid === actor.uid &&
    rule.moduleCode === moduleCode &&
    rule.action === action &&
    rule.state !== 'INHERIT'
  );
  // Do not silently ignore a malformed deny/expiry and fall back to a grant.
  if (matching.some(rule => rule.expiresAt !== undefined && utc(rule.expiresAt) === null)) {
    return DENY('MALFORMED_OVERRIDE', 'HARD_DENY');
  }
  const applicable = matching.filter(rule => activeAt(rule, at));

  // An explicit DENY takes precedence over inherited and personal ALLOW.
  if (applicable.some(rule => rule.state === 'DENY')) {
    return DENY('PERSONAL_EXPLICIT_DENY', 'PERSONAL_DENY');
  }
  if (applicable.some(rule => authorizedAllow(rule, actor, at))) {
    return ALLOW('APPROVED_PERSONAL_GRANT', 'PERSONAL_ALLOW');
  }

  // Baseline requires both the module through department and the action
  // through role, not a union that accidentally grants privileged actions.
  if (input.departmentModules.includes(moduleCode) &&
      input.roleAllowedActions.includes(action)) {
    return ALLOW('ROLE_AND_DEPARTMENT', 'INHERITED');
  }
  return DENY('NO_EFFECTIVE_GRANT', 'DEFAULT_DENY');
}
