# MIG — independent P0 QA for support operator identity (#81), 06/11/2026

## Finding: current MIG staff email binding was not enforced

Source at PR #81 HEAD `2b0930e7`: `functions/src/index.ts::grantSupportUpload` uses
`resolveOrderActor(uid, email)` and `currentMigOperator(profile)`, but
`resolveOrderActor` returned status/role/department/accountKind **without the
persisted email**. `currentMigOperator` checked only those role/status values,
not whether `erp_users/{uid}.email` matched the verified Firebase Auth email.
A UID-bound staff profile with `role=SUPREME_ADMIN` and a mismatched email
therefore passes the operator check for unrelated or CLOSED support tickets.
A UID profile marked `accountKind=CUSTOMER` and given a support role was
also eligible because `currentMigOperator` did not reject CUSTOMER.

**Evidence level:** direct GitHub source/data-flow review. The original #81
Emulator test already contains a mismatched-email negative case but it was
never successfully run in GitHub Actions (jobs were not allocated runners).
No claim of Production exploitation, no claim of Emulator RED/GREEN.

## Changes on this dependent Draft PR (base: #81, not main)

- Include `email` in the existing `resolveOrderActor` profile value; carry the\n  direct UID record's `accountKind` into a legacy email-index resolution so an\n  explicit CUSTOMER UID cannot be elevated by a secondary STAFF index.
- Extract `migSupportOperatorApproved(profile, authEmail)` as an auditable,
  deterministic server policy: verified Auth address (already revalidated by
  the callable) must equal the **persisted** profile address; accountKind must
  be `STAFF` or blank legacy, status `ACTIVE` or blank legacy, and support
  authority must come from MIG role or CSKH department. Reject CUSTOMER,
  nonstaff kinds, a CUSTOMER UID with a conflicting staff email index,\n  missing/mismatched email, LOCKED/DELETED.
- Run the same policy before and after the live Firebase Auth/profile/ticket
  revalidation; keep normal reporter/assignee access on OPEN tickets.
- Add 13 independent positive/negative pure-policy cases and wire them into
  `test:rules`. The original #81 Emulator mismatch case stays; add CUSTOMER
  negative, CUSTOMER-UID-plus-staff-index negative, and verified email-index\n  legacy positive.
- This PR changes no Firestore/Storage Rules, IAM, production config, or
  production data. **Delta to Rules `get()/exists()`: 0.** Existing combined
  rules lookup budget must remain ≤7 under #48.

## Verification and blockers

Required on **the same final SHA**: `bun install --frozen-lockfile`,
`bun run lint`, `bun run build`, `npm --prefix functions run build`,
`bun run test:rules`, `bun run test:grant`. In particular inspect Emulator
DENY for mismatch/CUSTOMER, ALLOW for current CSKH/Board and verified
legacy email-linked staff, and no Rules evaluation errors.

Prior #81 CI [#42138255969](https://github.com/caoanh104/MIG/actions/runs/42138255969)
failed **before** any job step/runner, not evidence of test result.
No test is marked CI GREEN without actual logs. Do not release until runner
allocation is restored and independent regression completes.

## Merge, deployment, rollback (no actions authorized or performed)

This PR is **stacked**: `chatgpt/support-operator-identity-qa-20261106`
→ #81 `chatgpt/support-grant-shared-auth-20261106` → `main`. It cannot
be independently merged into main. Owner must approve operator semantics and
legacy email-index linkage; cross-review #80 and concurrent Auth claim writers.
After full CI, only an authorized operator may selectively deploy the MIG
`grantSupportUpload` Function under the documented MIG codebase. Do not use
unscoped `firebase deploy` or touch shared-project IAM or Rules.

For a rollback, retain the previous validated MIG Function revision/commit
and request owner authorization. Blindly returning to #81 would reintroduce
the email-mismatch/CUSTOMER gap, while reverting to main reintroduces
shared Firebase Auth token-only operator escalation. Prefer a reviewed
fail-closed MIG-only operator-grant toggle if incident containment is needed.
Existing ten-minute Auth grants and multi-writer `setCustomUserClaims` races
are **not** resolved in this patch and require separate architecture/QA.
