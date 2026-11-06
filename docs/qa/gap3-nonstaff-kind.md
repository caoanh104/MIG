# MIG Gap3 — explicit STAFF account-kind boundary (P0 independent QA)

**Date:** 2026-11-06. **Status:** Draft; code and tests only. **Not merged, not deployed, not production-tested.**
**Dependency:** this change is stacked on #83 → #63 → #61 → #50; requires reconciliation with the full P0 commercial/approval PR stack before sign-off. Tracking #48/#49.

## Finding and impact

At #83, `firestore.rules::subsystemActiveStaff()` accepts every ACTIVE employee-looking UID/email-linked record **except** `accountKind='CUSTOMER'`. A `PARTNER`, `SUPPLIER` or unknown nonstaff account-kind value with stale `departmentCode`, `customSubsystems` and/or `financeDuty` therefore passes the *staff classification gate* for direct SDK reads/writes of `erp_finance_entries`, `erp_inventory` and `erp_payments`. The helper `migSupportOperatorApproved` reviewed in #82 already requires `STAFF` or a blank legacy account kind; this PR aligns the Gap3 gate with that fail-closed principle.

**Evidence classification:** source review of the boolean expression `profile.get('accountKind', 'STAFF') != 'CUSTOMER'`. It is true for `PARTNER`/`SUPPLIER`, but that alone does **not** demonstrate all composite Firestore permissions were ALLOW in the Emulator or that Production was exploited. No incident assertion.

## Test-first patch and intended checks

The **test-only commit** `a4201a4d` adds `docs/qa/tests/gap3-nonstaff-kind.rules.test.ts` with **16 synthetic direct-SDK probes**:
- **9 DENY:** PARTNER Finance GET/LIST/CREATE, inventory GET/UPDATE, payment GET/CREATE/UPDATE; SUPPLIER inventory GET.
- **7 ALLOW:** legitimate STAFF Finance GET/CREATE, Warehouse GET/UPDATE, Sales receipt GET/CREATE; legacy current MIG staff with absent `accountKind` Finance GET.

Implementation changes only `subsystemActiveStaff(profile)`: accept `profile.get('accountKind','') in ['', 'STAFF']` for ACTIVE nonempty profiles. Unrecognized kinds and explicit CUSTOMER are denied, while missing/empty legacy kinds remain compatible. The canonical admin route in #63 uses the same helper and therefore receives the same guard. Nothing changes the authentication email binding in #83. **Added get()/exists() = 0.**

**Emulator verification required on final HEAD:** the dedicated workflow `.github/workflows/mig-gap3-nonstaff-kind.yml` runs frozen install, app/Functions TS & builds, complete Rules/Storage + grant regression, 16 probes, and prior Gap3 tests (80+14+23+16). It collects artifacts and fails on Firestore evaluator exceptions; a `permission-denied` SDK result resulting from a Rules evaluator error is not acceptable proof of policy DENY. Examine both direct negative and positive outcomes. No GitHub Actions GREEN can be claimed without executed job steps and logs/artifacts.

### Firestore Rules get/exists ceiling (from upstream #83; must still be measured)

| Path | Conservative before | Extra | Proposed |
|---|---:|---:|---:|
| UID module GET/LIST | ≤4 | 0 | ≤4 |
| UID stale admin claim module | ≤6 | 0 | ≤6 |
| Email-index legacy GET/LIST | ≤7 | 0 | ≤7 |
| UID Finance / Warehouse WRITE | ≤5 | 0 | ≤5 |
| Legacy Finance / Warehouse WRITE | ≤6 | 0 | ≤6 |
| Legacy Payment WRITE | ≤7 | 0 | ≤7 |

No reliance on Firestore get/exists caching. A strict request-path lookup/evaluator check is still a release gate.

## Release (owner approval separately required; NOT performed)

1. Verify the real employee schema uses `accountKind=STAFF` or blank for MIG staff; investigate any nonstaff classifications historically used for legitimate workers. Read-only staging audit without exporting private data; owner must authorize remediation of accounts.
2. Reconcile #50 → #61 → #63 → #83 → this PR, along with intersecting PRs, onto a candidate release branch; review semantic conflicts, do not merge stacked PR directly to main. Require green typecheck/build/Rules/grant/negative and positive Emulator CI at **the same commit**. Inspect Rules evaluation logs and measured per-request lookup counts ≤7; stage UAT positive Finance/Kho/Payment and negative PARTNER/SUPPLIER.
3. Record named MIG Firestore database's current Rules release and ruleset IDs. Owner must separately approve merge and scoped Rules release. Only designated operator may publish using the named-database **Rules API** procedure in #48 (NOT `firebase deploy`, NOT `--only firestore:rules`). No shared `(default)` DB/buckets/IAM/other services. Wait ~4 minutes, check exact live release even after a 503, then independently smoke test.

## Rollback (not executed)

For an authorized production release only, obtain owner approval and use the operator's named-MIG-DB Rules API rollback to the **recorded prior release**. Re-run exact positive/negative staging/production smoke probes according to the approved operator plan, and document that rollback restores weaker nonstaff isolation. Never deploy globally with Firebase CLI, seed production or write secret values to Issues.

## Remaining blockers

- GitHub Actions runs around #83 (for example [#42148282567](https://github.com/caoanh104/MIG/actions/runs/42148282567)) previously failed **before runners were allocated**; check runner/Billing/Actions and inspect a fresh final-head run, not an old GREEN from another SHA.
- Full #47/#58/#69 doc security and #78 Firestore evaluator blocker remain independent release gates; this patch does not fix them. Auth customClaims multi-writer race also remains open.
- The intended policy change is a proposed security boundary; account-kind semantics and migration compatibility must be approved by the owner.
