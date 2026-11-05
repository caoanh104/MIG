/**
 * MIG individual permission design — PURE / NOT WIRED TO PRODUCTION.
 *
 * Preview/resolver for an identity-bound override matrix. Firestore Rules and
 * trusted Functions MUST independently enforce authorization; a client-side
 * call to this helper grants no real access. See docs/adr/0007-personal-rbac-overrides.md.
 */
export type PermissionEntity = 'MIG' | 'MVN' | 'MSG';
export type PermissionAction =
  | 'VIEW' | 'CREATE' | 'EDIT' | 'APPROVE'
  | 'SIGN_SEAL' | 'EXPORT_PRINT' | 'CONFIRM_CASH'
  | 'DELETE' | 'MANAGE_ACCESS';
export type PersonalDecision = 'INHERIT' | 'ALLOW' | 'DENY';
export type PermissionSource = 'INHERITED' | 'PERSONAL_ALLOW' | 'PERSONAL_DENY' | 'HARD_DENY';

export interface PermissionSubject {
  /** Canonical Firebase Auth UID, never display name, email or a legacy usr-* ID. */
  uid: string;
  status: 'ACTIVE' | 'PENDING' | 'LOCKED' | 'DELETED';
  accountKind?: 'STAFF' | 'CUSTOMER';
  role: 'SUPREME_ADMIN' | 'DEPT_HEAD' | 'STAFF';
  departmentCode: string;
  entity: PermissionEntity | 'ALL';
}

export interface PersonalPermissionOverride {
  subjectUid: string;
  entity: PermissionEntity;
  subsystemCode: string;
  action: PermissionAction;
  decision: PersonalDecision;
  /** Required for active ALLOW/DENY; stored with immutable audit records by trusted service. */
  reason?: string;
  /** A privileged grant requires a DIFFERENT approver and a traceable ticket. */
  approvedByUid?: string;
  approvalTicketId?: string;
  validFrom?: string;
  expiresAt?: string;
}

export interface PermissionResolutionInput {
  subject: PermissionSubject | null;
  entity: PermissionEntity;
  subsystemCode: string;
  action: PermissionAction;
  /** Permissions from trusted persisted department/role matrix, not a browser-supplied claim. */
  baseAllowed: boolean;
  /** Stored user overrides, fetched by authenticated UID on the server. */
  overrides: readonly PersonalPermissionOverride[];
  /** Trusted server timestamp (ISO 8601), not the user's browser clock. */
  asOf: string;
}

export interface PermissionResolution {
  allowed: boolean;
  source: PermissionSource;
  reason: string;
}

const ACTIONS: readonly PermissionAction[] = [
  'VIEW', 'CREATE', 'EDIT', 'APPROVE', 'SIGN_SEAL',
  'EXPORT_PRINT', 'CONFIRM_CASH', 'DELETE', 'MANAGE_ACCESS'
];

/** Never elevate these via an individual checkbox alone. They require existing workflow authority. */
const NON_DELEGABLE_BY_OVERRIDE: readonly PermissionAction[] = [
  'APPROVE', 'SIGN_SEAL', 'CONFIRM_CASH', 'DELETE', 'MANAGE_ACCESS'
];

function result(allowed: boolean, source: PermissionSource, reason: string): PermissionResolution {
  return { allowed, source, reason };
}

function validTime(value: string): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * DENY wins over ALLOW and inherited base. Mandatory gates win over everything.
 * This is a deterministic design contract ONLY, not an authorizer for Firestore.
 */
export function resolvePersonalPermission(input: PermissionResolutionInput): PermissionResolution {
  const { subject, entity, subsystemCode, action, overrides, baseAllowed } = input;
  const now = validTime(input.asOf);
  if (!subject?.uid?.trim() || subject.status !== 'ACTIVE' ||
      (subject.accountKind !== undefined && subject.accountKind !== 'STAFF')) {
    return result(false, 'HARD_DENY', 'inactive-or-nonstaff');
  }
  if (!['MIG', 'MVN', 'MSG'].includes(entity) || !subsystemCode ||
      !ACTIONS.includes(action) || now === null || !Array.isArray(overrides)) {
    return result(false, 'HARD_DENY', 'invalid-request');
  }
  const isExecutiveAll = subject.entity === 'ALL' &&
    (subject.role === 'SUPREME_ADMIN' || subject.departmentCode === 'BAN_TONG_GIAM_DOC');
  if (subject.entity !== entity && !isExecutiveAll) {
    return result(false, 'HARD_DENY', 'entity-boundary');
  }

  let allowFound = false;
  for (const override of overrides) {
    if (!override || override.subjectUid !== subject.uid || override.entity !== entity ||
        override.subsystemCode !== subsystemCode || override.action !== action) {
      continue;
    }
    if (!['INHERIT', 'ALLOW', 'DENY'].includes(override.decision) ||
        !override.reason?.trim()) {
      return result(false, 'HARD_DENY', 'malformed-override');
    }
    const from = override.validFrom === undefined ? null : validTime(override.validFrom);
    const until = override.expiresAt === undefined ? null : validTime(override.expiresAt);
    if ((override.validFrom !== undefined && from === null) ||
        (override.expiresAt !== undefined && until === null) ||
        (from !== null && until !== null && from >= until)) {
      return result(false, 'HARD_DENY', 'invalid-validity-window');
    }
    if ((from !== null && now < from) || (until !== null && now >= until)) continue;
    if (override.decision === 'DENY') return result(false, 'PERSONAL_DENY', 'explicit-deny');
    if (override.decision === 'ALLOW') {
      // No privilege escalation through stale/unaudited/self-approved personal grants.
      if (!override.approvedByUid?.trim() || override.approvedByUid === subject.uid ||
          !override.approvalTicketId?.trim() || until === null) {
        return result(false, 'HARD_DENY', 'unapproved-or-unbounded-allow');
      }
      allowFound = true;
    }
  }
  if (allowFound && !NON_DELEGABLE_BY_OVERRIDE.includes(action)) {
    return result(true, 'PERSONAL_ALLOW', 'approved-personal-exception');
  }
  return result(Boolean(baseAllowed), 'INHERITED', 'base-matrix-or-protected-action');
}
