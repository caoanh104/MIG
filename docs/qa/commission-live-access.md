# Commission live-profile ACL — PR #57

Scope: only erp_commissions GET/LIST/CREATE/UPDATE from main 7bf96720.
No shared helpers, UI/schema, Functions, Storage, IAM, Auth mutations or seed change.
Coordination: #48/#49. No remote merge/deploy or Production data access.

## Policy

| Actor | Read | Write |
| --- | --- | --- |
| ACTIVE staff beneficiary | Own rows, by Auth UID or validated linked profile ID | None from beneficiary status alone |
| ACTIVE Finance | Existing profileSees legal-entity scope | CREATE; UPDATE code/metadata with amount and entity unchanged |
| ACTIVE Sales DEPT_HEAD | Existing legal-entity scope | None |
| ACTIVE Ban TGĐ | Cross-entity scope from persisted profile | Same non-admin amount/entity restrictions |
| Existing authorized admin | Existing admin scope | Existing admin exceptions |
| Stale Finance/head claims on a demoted profile | No manager privileges; legitimate self-read remains | No privileged write |
| LOCKED/DELETED/CUSTOMER/unverified/broken mapping | No staff privilege from live profile | None |

Resolve UID first. A present LOCKED UID never falls through to email. Without UID,
only verified Auth email -> admin-managed erp_user_by_email -> existing profile is
accepted. Caller-supplied form email and department claims are not identity proof.

Preserve beneficiary self-read even if its row entity differs: this exception exists
on main; this PR does not invent a cross-entity management grant. LIST uses explicit
beneficiaryUid/entity fields, not get(default), so query constraints must prove access.
Non-admin UPDATE locks entity by affectedKeys and commissionAmount by value.
Beneficiary reassignment and other current metadata semantics are not expanded or
restricted by this slice. DELETE keeps the existing admin guard.

Persisted Finance legacy profiles and Ban TGĐ must be checked in UAT. The live-profile
policy removes token-only access and consistently supports authorized GET and LIST.
No automatic production backfill is performed. Shared-project admin trust is an
existing limitation outside this collection-scoped fix (#15).

## get/exists upper bound (without caching)

Each path computes isAdmin once and resolves the actor at most once.

| Path | Admin guard | Actor resolution | Total |
| --- | ---: | ---: | ---: |
| Normal UID | 1 admins exists | 2 UID exists/get | 3 |
| Normal email-linked | 1 admins exists | UID miss 1 + index exists/get 2 + profile exists/get 2 | 6 |
| Stale admin token, UID mismatch, no admins row | 3 | 2 | 5 |
| Valid token admin | 2 | skipped | 2 |
| Admin via admins row | 3–5 | skipped | 3–5 |
| Stale admin token + admins row + LOCKED UID, DENY | 5 | 2 | **7** |

Identity wrapper contains the resolved profileId, so beneficiary checks add no index
lookup. Scope, role, amount and entity checks add zero lookup. Worst-branch fixtures
exercise this call graph. This is a static bound plus Emulator evidence, not a
billing counter or a claim that Firebase separately measured a custom seven-call cap.

## Evidence and acceptance

RED at 83b092fc: run 41941068208, 38/62 passed; 24 failed including 10 expression-limit ERROR, 10 unauthorized ALLOW and four valid DENY. See exact GREEN SHA/run links in PR #57 and Issue #49. Commission workflow records
JSON and logs; expression/lookup limit failures are ERROR, never accepted as DENY.
Continuous QA validates frozen deps, TypeScript, app/functions build, Rules/Storage,
and Auth/named Firestore/callable integration.

Compatibility workflow, if present, uses exact pinned #50/#56 sources and #52 guard
and tests only in a disposable CI working tree; never pushes/updates remote refs.
New source SHAs require new evidence. None of these probes is 125-case UAT sign-off.

UAT still needed: staff views only own commission; finance and Sales head by legal
entity; Finance legacy email profile; Board; unfiltered listeners; commission creation,
metadata edits, amount lock, entity lock; revoke/lock on a live session.

## Owner-gated rollout and rollback — not executed

1. Owner reviews policy and UAT, then separately approves merge and Rules release.
2. If #50/#52/#56 merge first, merge current main into this branch and rerun CI.
   Never deploy from a stale branch that loses other guards; no rebase/force-push.
3. Operator snapshots release name, ruleset ID and source. Use only Rules API operator
   script for named MIG DB ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156
   in shared project leafy-summer-428518-c1. Never shared-project Firebase CLI deploy,
   never target (default) or another app bucket.
4. Wait about four minutes before authorized smoke; if Rules API returns 503,
   inspect the effective release before retrying. No production fixtures without approval.
5. On regression, operator restores only the named MIG release to the saved ruleset,
   checks propagation and approved smoke. Do not alter roles/data to bypass a denial.

No Functions/Storage/IAM/seed required. All rollout steps remain unexecuted.
