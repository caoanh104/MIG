# P0 QA — Support attachment grant boundary on shared Firebase Auth (06/11/2026)

Related: [#48](https://github.com/caoanh104/MIG/issues/48), [#49](https://github.com/caoanh104/MIG/issues/49), [#80](https://github.com/caoanh104/MIG/pull/80) **order**-attachment grant only. This change is independently based on `main@497eb9fc737ccc5e0f3263dbb6e865478bab9897`; it changes **support** attachments and is not stacked on #80.

## Finding / limits of evidence

Before this patch, `decideSupportUploadGrant()` used `request.auth.token.admin/support/role` and two hard-coded operator email addresses to authorize writes to any existing support ticket (including CLOSED). The shared Firebase Auth project hosts other applications. `resolveProfileStatus()` could return null for a user with no MIG staff record, and null was not a denial for token-only operators. Thus a foreign-project account with stale/shared JWT admin/support authority had a code path to a 10-minute `migUploadTicket` claim for another user's support ticket.

**Synthetic source-extracted function execution, not Firebase Emulator or evidence of a Production incident:** before the patch, 7/9 probes violated the new intended boundary (five incorrect ALLOW and two denied legitimate persisted-only controls); after the patch, 9/9 decisions matched expectation. These probes call the actual `isSupportOperator` and `decideSupportUploadGrant` function bodies extracted from both GitHub revisions with benign fixtures. They do **not** execute Cloud Functions, Auth, Storage, or Firestore. They do not establish E2E success.

## Narrow changes

- `isSupportOperator` accepts **only** `migOperatorApproved`, computed on the server from an ACTIVE/missing-legacy-status, non-CUSTOMER, email-bound MIG employee profile. Supported current role/department: `SUPREME_ADMIN`, `SUPPORT`, or `PHONG_CSKH_BAO_HANH`. Auth admin/support/role fields and hard-coded operator email addresses no longer supply privileged MIG authority. **Owner must confirm business role semantics and any legacy operator accounts before approval.**
- Keep normal UID-bound OPEN-ticket access for reporter and assigned staff, including a customer without a MIG employee profile. CLOSED tickets still require an authenticated MIG operator.
- Before claim write, re-check live Firebase Auth `disabled`, `emailVerified`, canonical email match and locked custom claim. Re-read MIG staff operator binding/status and current ticket status, reporter and assignee. Any downgrade/mismatch denies the claim. This does **not** make Auth custom-claim writers atomic or invalidate already-issued tokens.
- No change to client permission toggles, Firestore Rules, Storage Rules, Firebase IAM, or Production configuration.

## Tests and honest state

New source test: `functions/src/supportGrant.security.test.ts` (9 cases) including foreign admin/support, stale HR admin, operator email allowlist, CLOSED ticket, current MIG support and board, reporter and assignee. Updated existing `uploadGrant.test.ts` controls to require a persisted MIG operator rather than a JWT-only flag.

New real Emulator integration test: `functions/src/supportGrant.security.emulator.test.ts`: foreign/shared Auth project token, mismatched UID email, no-profile allowlist, stale claim, legitimate Board and CSKH, reporter/assignee open vs closed, disabled Auth, live email de-verification, and LOCKED profile. Integrated into `package.json` under `test:grant` and pure probes under `test:rules`. Only `demo-mig-rules` with local Auth, **named** Firestore and Functions Emulator is permitted.

Required tests **not yet verified as GREEN** while GitHub Actions cannot allocate a runner: `bun install --frozen-lockfile`, `bun run lint`, `bun run build`, `bun run test:rules`, `bun run test:grant`, `npm --prefix functions run build`, plus Storage grant/expiry regression. Prior runner blocker: [Actions #42128924884](https://github.com/caoanh104/MIG/actions/runs/42128924884) on #80 ended before job steps. No CI, Emulator, staging or Production PASS is asserted here.

## Lookup budget

`firestore.rules` and `storage.rules` are **unchanged**. New Rules `get()/exists()` = **0**; no changed Firestore request paths. Existing ≤7 policy must be rechecked for the **combined** release stack. The callable performs additional **Admin SDK** profile and ticket reads before a grant; these are not Rules lookups. Additional latency/cost should be measured on staging after an authorized merge.

## Rollout requirements (NOT executed)

1. Owner approves **exact MIG operator role/department semantics**, hard-coded legacy-email migration, and reporter/assignee customer access. Confirm support/helpdesk acceptance criteria and existing deployed claim expiry behavior.
2. Resolve GitHub Actions runner outage, run full CI at the **exact PR head**, inspect both negative and positive Auth/Functions Emulator logs, Storage permission regression, and cross-PR compatibility with #79/#80 and accessSync/Auth claim writers. Staging UAT with non-Production test accounts still required.
3. Only after explicit owner merge/deploy approval, release the MIG-only `grantSupportUpload` Function through the existing operator-managed selective Functions workflow (codebase `mig`), not `firebase deploy` unscoped. Do not change shared-project IAM, Firestore Rules or Storage Rules in this PR.
4. Operator verifies that a foreign admin with no MIG profile cannot get `migUploadTicket`; a legitimate current CSKH operator can, reporter can on OPEN ticket, and CLOSED-ticket reporter cannot. Observe authentication errors for unintended client regressions. No production seed or synthetic ticket writes.

## Rollback plan (only after owner approval)

Keep the previously deployed `grantSupportUpload` Function revision/source and last verified CI SHA for selective MIG-only redeploy via operator, not a shared-project rollback. **Security trade-off:** reverting revives JWT-based operator escalation; if active exploitation suspected, choose a temporary MIG-only fail-closed grant switch rather than a blind rollback. Already-issued 10-minute claims may persist until expiration; Auth token rotation/revocation needs separately approved incident response. Never alter shared IAM or unrelated app resources to roll back this PR.

## Residual blockers

- Global `setCustomUserClaims` is read-then-replace across `grantSupportUpload`, `grantOrderUpload`, `grantDocFile`, and `syncErpUserAccess`. Concurrent writers can resurrect stale grants after a lock/demotion; this PR does not implement a cross-instance serialization/CAS design. Tracked in #49 and review of #69.
- Checks are time-of-check/time-of-use, not a transaction across Firebase Auth and named Firestore. Requires deterministic race tests and owner-approved architecture if strict immediate revocation is required.
- This PR cannot be released while GitHub Actions remains without runners; synthetic source checks are only diagnostic.
