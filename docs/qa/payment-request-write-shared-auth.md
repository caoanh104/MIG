# MIG P0 — Payment-request WRITE isolation from shared Firebase Auth

**Date:** 05/11/2026 (ICT). **Scope:** only `erp_payment_requests` CREATE/UPDATE. **Draft stacked** on #71 → #70 → #68 → #67 → #66 → #65 → #64 → #63 → #61 → #50. Production and main unchanged. [Claim #48](https://github.com/caoanh104/MIG/issues/48#issuecomment-6656001853); track #49 and PR #72.

## Demonstrated defect — Emulator, not Production

`isInternalStaff()` in the parent rules trusts project-wide Auth admin/role claims or legacy `admins/{uid}` from other apps sharing Firebase Auth without requiring an ACTIVE, verified MIG UID staff profile. The old rule also let UID profiles with mismatched Auth emails or CUSTOMER metadata write payment requests, and did not enforce legal-entity limits.

**Test-first RED at commit `3e6eae10`: [Actions #42013712049](https://github.com/caoanh104/MIG/actions/runs/42013712049)**, **35 direct Firestore Emulator probes = 16 PASS, 19 FAIL for unexpected ALLOW, 0 runtime ERROR**. Wrong ALLOW covered foreign admin token/role, unrelated legacy admins, UID/email mismatch, CUSTOMER, unverified admin, MVN writing MIG, and employee changing entity MIG→MVN. Positive canonical MIG admin, same-entity staff, and valid indexed legacy employee were retained. No evidence of actual Production exploitation.

All test data are synthetic in `demo-mig-rules` Firebase Emulator.

## Narrow change

`firestore.rules` adds `paymentRequestStaffWrite(data, updating)` to just the CREATE and UPDATE conditions:
1. Use persisted `subsystemActor()` (UID first, verified legacy email index if no UID).
2. Require current ACTIVE non-CUSTOMER STAFF profile and exact verified Auth email match.
3. Restrict target entity to MIG/MVN/MSG. Ordinary staff must match own entity; only persisted SUPREME_ADMIN or BAN_TONG_GIAM_DOC may work cross-entity. `entity:ALL` alone does not confer WRITE.
4. Lock entity on UPDATE except for current canonical MIG UID-bound admin via `subsystemCanonicalAdmin()`.
5. Preserve old status, code and amount validations. No global `isAdmin()` changes. **GET/LIST and DELETE are not modified** (DELETE handled in PR #70).

## Firestore Rules get/exists budget (uncached)

| Evaluated branch | UID exists+get | Email-index path | Additional canonical UID admin check on transfer | Maximum |
|---|---:|---:|---:|---:|
| Canonical staff CREATE / UPDATE same entity | 2 | 0 | 0 | **2** |
| Legacy indexed staff CREATE / UPDATE same entity | 1 | 4 | 0 | **5** |
| Canonical admin changing entity | 2 | 0 | 2 | **4** |
| Legacy token admin attempting entity transfer | 1 | 4 | 1 | **6** |
| Foreign admin missing profile | 1 | 0–1 | 0–1 | **≤3** |

Count calls without caching. Maximum predicted call path **≤6**, under required **≤7**. This is code-path calculation for this PR, not a claim about an as-yet unmerged combined release.

## Testing

`docs/qa/tests/mig-payment-request-write-shared-auth.test.ts`: 35 real SDK CREATE/UPDATE probes with separately classified ALLOW, DENY and runtime ERROR, positive/negative, per-actor fixtures. Dedicated workflow `.github/workflows/mig-payment-request-write-shared-auth.yml` preserves JSON/log, runs frozen install and then TypeScript, app/Functions build, Firestore/Storage Rules, named Firebase Auth/callable grant regression. **GREEN at final HEAD must be verified independently; do not infer from RED.**

## Operator plan (requires owner approval; not executed)

1. Reconcile stacked dependencies #50/#61/#63–#71 with #52/#56/#57/#58/#59/#69. PR #72 is **not independently mergeable into main**. Verify current role/entity scopes especially `entity:ALL`, cross-company BTGD and canonical UID migration.
2. Demand exact HEAD CI PASS and staging E2E for MIG/MVN/MSG staff and admin plus UI compatibility. Identify outstanding READ policy and terminal-status edit issues.
3. Owner approves any merge and separately a named MIG DB rules release. Operator snapshots exact live Rules API release/ruleset in MIG named DB `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`; never touch `(default)` or other app's rules/buckets.
4. Apply only through approved **named MIG Firestore DB Rules API operator script**, **never** `firebase deploy` or `firebase deploy --only firestore:rules` on shared Firebase project. Check actual live release after ~4 minutes; if API 503, confirm effective release before retry. No IAM/SA/deploy/Production writes or seed in this PR.

## Rollback (owner/operator only, not executed)

Restore **only** the snapshotted MIG named DB Rules release via operator `--rollback` after checking actual live release. Avoid affecting shared `(default)`, Storage or functions. **Rollback to old policy can reopen the 19 proved unauthorized-write cases**; prefer forward-fix if feasible. Preserve logs and release evidence.

## Separate policy risks / blockers

- `erp_payment_requests` GET/LIST still uses broad `mayRead()`; independent audit required and no READ security assertion in PR #72.
- Authorized staff may currently alter amount/status after an approval/PAID workflow stage; changing that needs business-policy approval plus separate test matrix.
- Real account migration and UI/staging UAT, all stacked PR integration, explicit owner approval remain mandatory before release.
