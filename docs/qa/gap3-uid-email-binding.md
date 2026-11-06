# MIG Gap3 — UID profile email binding: independent P0 QA

**Date:** 2026-11-06. **Scope:** proposed security patch stacked onto [PR #63](https://github.com/caoanh104/MIG/pull/63), which itself depends on #61 and #50. Tracking [Issue #48](https://github.com/caoanh104/MIG/issues/48), [Issue #49](https://github.com/caoanh104/MIG/issues/49). **DRAFT / NOT MERGED / NOT DEPLOYED.**

## Static finding and impact

At #63 HEAD `576df315`, `subsystemCanonicalAdmin()` correctly verifies the current Firebase Auth email against `erp_users/{uid}.email` for special admin privileges, but `subsystemActor()` (non-admin resolver for Finance, Warehouse, Payment) accepts any ACTIVE UID profile when Auth `email_verified=true`. It does not compare the persisted profile email to the authenticated user's email. Thus a UID profile linked to a previous/different email can cause the current verified account to inherit `customSubsystems`/department/financeDuty and direct Firestore SDK read/write privileges. The source path is clear, but **no live exploit or Firebase Emulator RED is claimed** until tests run.

Change only `subsystemActor()`: after its already-existing UID `exists()+get()`, return that persisted profile only when its normalized email equals verified current Auth email. A mismatched UID row returns empty profile **without falling back to email-index** (prevent privilege transfer). Existing `erp_user_by_email` fallback works as before only if the UID row is absent. Canonical admin logic is untouched. The patch is compatible with profile rows omitting `status` but requires the UID-linked staff row to contain the actual email; owner must review migrated/legacy records before rollout.

## Test and evidence acceptance

`docs/qa/tests/gap3-uid-email-binding.rules.test.ts` contains **16 planned direct-SDK Firestore Emulator probes** in isolated `demo-mig-rules`: 8 DENY against mismatched UID with Finance GET/LIST/CREATE, warehouse GET/UPDATE, Payment GET/CREATE/UPDATE; 6 ALLOW for correctly bound UID counterparts; 1 ALLOW for a legitimate email-indexed `usr-*` legacy Finance profile; 1 DENY for email not verified.

**CI desired (not assumed PASS):** `.github/workflows/mig-gap3-uid-email-binding.yml` freezes dependencies, runs TypeScript/app/Functions builds, `test:rules`, `test:grant`, 16 targeted Emulator probes and existing 80 Gap3 + 14 CUSTOMER + 23 shared-Auth probes, and fails on Firestore evaluation-error signatures in the captured output. Required final sign-off: exact workflow HEAD SHA with full step logs/artifacts, no evaluator exceptions, valid positive/negative decisions, no regression and owner approval. Do not equate SDK permission-denied from a Rules evaluator error with policy-correct DENY. Actual lookup count must be verified by Emulator instrumentation before production.

**Current blocker:** Recent GitHub Actions runs (e.g. [#42142756658](https://github.com/caoanh104/MIG/actions/runs/42142756658)) failed before runner execution; absence of logs cannot prove tests passed. Check Actions/Billing/runner configuration with owner. Work remains Draft until CI and real staging UAT can run.

## Lookup budget (per request, conservative; no cache assumed)

| Path | Previous #63 ceiling | New Firestore get/exists calls | Proposed ceiling |
|---|---:|---:|---:|
| UID-backed non-admin module GET/LIST with department read | ≤4 | 0 | ≤4 |
| UID stale admin claim, module path | ≤6 | 0 | ≤6 |
| Email-linked legacy GET/LIST with department read | ≤7 | 0 | ≤7 |
| UID-backed non-admin Finance/Inventory WRITE | ≤5 | 0 | ≤5 |
| Email-linked legacy Finance/Inventory WRITE | ≤6 | 0 | ≤6 |
| Email-linked Payment WRITE | ≤7 | 0 | ≤7 |

No new `get()/exists()` expression was added; the already-read UID profile is reused, with a string comparison only. Existing tenant/entity and `accountKind=CUSTOMER` restrictions from #61/#63 remain in place. Never depend on cache to meet the <=7 budget.

## Release plan (not executed, owner must approve separately)

1. Confirm #50 → #61 → #63 dependency order; resolve all stacked PR conflicts/retest combined HEAD before presenting for approval. Do **not** merge this branch directly to `main` without reviewing the stacked changes.
2. With authorized read-only access and no exports/secrets, identify any MIG employee UID records where Firestore `email` does not match current verified Auth email. Fix only with owner-approved account migration in a separate controlled operation (not in this PR). Validate legitimate Finance/Kho/Sales/legacy workflows on **staging**.
3. Obtain explicit owner approval for source merge and **separate** approval for MIG named Firestore Rules release. In the shared GCP project, Rules publishing must use the operator's named-MIG-DB Rules API release procedure from #48. Never `firebase deploy` / `--only firestore:rules` or touch `(default)` DB.
4. Record prior Rules release/ruleset IDs; apply only MIG DB release; wait ~4 minutes; confirm live release even on API 503 before retry; smoke-test UID mismatch DENY and valid staff/legacy ALLOW. No IAM, Functions, Storage, seeding or Production data changed by this PR.

## Rollback (only if release has separately been authorized)

The authorized operator repoints **only the MIG named database release** to the previously recorded ruleset via approved Rules API procedure, then repeats the same scoped smoke checks. No shared-project global Firebase CLI deploy. Rollback requires its own recorded approval, transaction/evidence and stakeholder communication because it restores a weaker UID-email boundary.

## Residual limitations

This is a narrow gap: only `subsystemActor()` and the three Gap3 collections, **not** a global fix for every `isInternalStaff()`/Cloud Functions grant or Auth token race. Stacked PRs #64–#78 cover other boundaries and must be reconciled in dependency order. Lack of runner means code/test PR is not approved for deployment.
