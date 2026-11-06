# MIG P0 — Order file grant / shared Firebase Auth isolation (Draft, 06/11/2026)

Tracking: [Issue #49](https://github.com/caoanh104/MIG/issues/49), [claim on #48](https://github.com/caoanh104/MIG/issues/48#issuecomment-6671962436). Source: `main@497eb9fc737ccc5e0f3263dbb6e865478bab9897`. This change is **not deployed**.

## Finding and scope

`functions/src/index.ts::grantOrderUpload` uses the shared Auth project. Before this patch, `decideOrderUploadGrant` treated `request.auth.token.admin` and `request.auth.token.role=SUPREME_ADMIN` as MIG Board authority. It accepted a **missing** `erp_users` MIG profile and could grant 10-minute order Storage read/upload authorization to the shared-project Auth user for an existing record ID. It also allowed an ordinary persisted HR employee with a stale Auth admin claim to cross legal entities. Static code path examination and **direct execution of the extracted pure decision code** (synthetic data, not Firebase Emulator) returned unexpected ALLOW for three probes (foreign admin READ, foreign admin UPLOAD, HR user with stale admin on a cross-entity record). **This is not evidence of exploitation in Production.**

Patch scope is **order-file grants only** for `erp_order_acceptance`, `erp_order_lots` and `erp_order_shipments`. Not a general rewrite of Firebase Auth, support grants, Firestore/Storage Rules or the GĐ1 document-control claim race.

## Narrow security changes

1. Board authority for order file grants now comes only from **persisted MIG role/department**, never Auth `admin` or `role` claims. An actual MIG profile with a nonempty role is always required.
2. UID-linked `erp_users/{uid}` has precedence: if it exists but is `CUSTOMER` or its stored email mismatches the verified Auth email, the caller is denied rather than falling back to an email-indexed different profile. For UID-absent legacy accounts, `erp_user_by_email/{email}` must point to an existing **matching, non-CUSTOMER** profile.
3. Before claim writing the callable re-reads the **live Firebase Auth user**, checks disabled/emailVerified/email/locked and re-resolves the MIG profile plus order record; the business decision runs again using the current data.
4. Existing documented legitimate Board, Warehouse, Finance and record-owner behavior is intended to remain unchanged, subject to Emulator regression.

## Test evidence and required release gates

| Probe | Before narrow fix (actual extracted pure decision function) | After patch (same extracted function) |
| --- | --- | --- |
| Foreign shared-Auth admin, no MIG profile, READ | WRONG ALLOW | DENY |
| Same foreign admin, UPLOAD | WRONG ALLOW | DENY |
| HR employee, stale Auth admin cross-entity | WRONG ALLOW | DENY |
| Actual persisted Board positive control | ALLOW | ALLOW |
| Actual persisted Warehouse positive control | ALLOW | ALLOW |

5/5 post-patch extracted-function checks passed. **These checks are not CI, typecheck or Firebase Emulator results**, do not cover live Auth or concurrency, and are not sufficient to approve release.

- `functions/src/uploadGrant.test.ts` — new direct negative/positive cases (plus existing tests).
- `functions/src/orderGrant.security.emulator.test.ts` — new isolated end-to-end Auth + **named** Firestore + Functions Emulator tests: foreign admin, HR stale admin, UID email mismatch, CUSTOMER UID precedence, real Board, warehouse, valid legacy email binding, live email verification change.
- Root `test:grant` runs the new suite between existing grant and accessSync Emulator tests. Main CI workflow already invokes this command for PRs.
- Mandatory before marking ready: frozen dependencies, TypeScript build, frontend build, `bun run test:rules`, `bun run test:grant` **all SUCCESS at one commit**, inspect **job logs**, independent security QA and staging UAT with safe test accounts. No CI SUCCESS should be inferred from these source checks.
- At claim time GitHub Actions workflows #42113475722, #42113902571 and #42118284257 ended **without runner steps** (job `steps=null`), so runtime test is blocked unless runner allocation recovers.

## Rules lookup budget

**No `firestore.rules` / `storage.rules` edits. Added Firebase Rules `get()/exists()` = 0 per request**, therefore there is no change to the documented ≤7 Rules lookup requirement. The Cloud Functions Admin SDK reads the named MIG database directly; Admin SDK reads do **not** count as Firestore Rules `get()/exists()` calls. Backend revalidation adds Admin SDK reads and latency, requiring performance/staging checks.

## Pending risks

- **Concurrent custom-claim writes** (e.g. grant callables vs `syncErpUserAccess`) can still overwrite each other's claims; re-reading prior to `setCustomUserClaims` reduces stale authorization decisions but does **not** serialize the operation. Tracked separately at [PR #69 discussion](https://github.com/caoanh104/MIG/pull/69#issuecomment-6670635209). Do not call the race fixed here.
- `grantSupportUpload` has separate project-wide support/admin authority semantics and is out of scope; review as an independent task.
- Firebase Auth email changes/token invalidation, staff identity mapping, multi-app role semantics and actual signed-in UI flow need staging verification.

## Deployment / rollback — instructions ONLY; do not execute without owner sign-off

1. Have owner approve the exact three-collection order grant policy, staff email binding, role semantics and migration path for older profiles with missing/mismatched email.
2. Ensure the stacked security PRs and related code are compatible; independently review release diff. Record a deployment snapshot of the current MIG Cloud Function revision. Verify service account and codebase remain restricted to MIG; do **not** change IAM.
3. Only the authorized operator may publish the **specific** `mig:grantOrderUpload` Cloud Function after owner approves, using a separated MIG deploy configuration. **Do not** run shared Firebase default deploy or apply shared rules. This PR requires **no Rules/Storage/IAM/seed changes**.
4. Check new and existing staff order upload/read flow in isolated staging, including locked, re-role, cross-entity and email-linked legacy; verify old ID tokens are rejected appropriately.
5. If regression occurs, operator restores previous known-good `grantOrderUpload` revision from pre-change artifact/snapshot and independently verifies the prior build & grants. Revert this PR in source, then re-run CI/Emulator and staging. Do not downgrade the protected Rules on the shared project, and do not seed/write Production as part of rollback.

**Draft only. No merge, deploy, publish, IAM, Production reads/writes or secrets.**
