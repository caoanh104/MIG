# MIG Gap3 — CUSTOMER accountKind privilege boundary (stacked Draft #61)

**2026-11-05, independent QA of [#50](https://github.com/caoanh104/MIG/pull/50).** This is a proposed server-side Firestore Rules patch on the #50 head, **NOT a Production release**. Repository branch: `chatgpt/gap3-customer-kind-qa-20261105`.

## Repro and risk

MIG user profiles may contain stale `departmentCode`, `customSubsystems`, `financeDuty` after their `accountKind` becomes `CUSTOMER`. The prior #50 local helpers check persisted ACTIVE status and grants but not `accountKind` in Finance/Kho/Payments. A CUSTOMER account with matching metadata was therefore treated as internal staff when calling Firestore directly, irrespective of hidden UI menus. This is an **Emulator-confirmed vulnerability**, not evidence that Production has misclassified customer rows or was attacked.

TDD test-only RED: [Actions #41949472876](https://github.com/caoanh104/MIG/actions/runs/41949472876), SHA `fab9e557`: **5/14 PASS, 9/14 FAIL, 0 ERROR**. All 9 negative cases unexpectedly ALLOW; 5 legitimate staff controls ALLOW as designed.

| Case | Actor | Direct SDK call | Expected |
| --- | --- | --- | --- |
| CUST-001/002 | CUSTOMER, Finance department | Finance GET / entity-scoped LIST | DENY |
| CUST-003 | CUSTOMER, Warehouse department | Warehouse stock GET | DENY |
| CUST-004 | CUSTOMER, Finance+KD08 grant | Payment GET | DENY |
| CUST-005 | CUSTOMER, Finance department | Finance PENDING CREATE | DENY |
| CUST-006 | CUSTOMER, Warehouse department | Inventory quantity UPDATE | DENY |
| CUST-007/008 | CUSTOMER, chief accountant metadata | Confirm UPDATE / paid CREATE | DENY |
| CUST-009 | CUSTOMER, HR with custom Finance grant | Finance GET | DENY |
| CUST-010–014 | Actual STAFF, matching legitimate grants | Finance GET/CREATE, Inventory GET/UPDATE, chief confirm UPDATE | ALLOW |

## Narrow remediation

New pure helper `subsystemActiveStaff(profile)` combines: nonempty persisted profile, ACTIVE status, and `accountKind != 'CUSTOMER'`. Only #50's three collection-local paths change: Finance and Inventory GET/LIST/CREATE/UPDATE, Payment GET/LIST/CREATE/UPDATE. The original admin override remains as before; **this is not a global remediation for cross-app admin token trust**. Unknown profile kinds are not newly blocked to retain backwards compatibility with legacy STAFF rows. All 14 probes use artificial data in `demo-mig-rules`.

## Lookup budget — conservative, no cache assumption

| Path | Existing #50 upper bound | This patch added get/exists | New upper bound |
| --- | ---: | ---: | ---: |
| UID ACTIVE module GET/LIST incl department read | 4 (stale admin claim 6) | 0 | 4 / 6 |
| Email-linked module GET/LIST incl department read | 7 | 0 | 7 |
| Email-linked Finance/Inventory WRITE | 6 | 0 | 6 |
| Email-linked Payment WRITE + old claim validation | 7 | 0 | 7 |
| CUSTOMER direct access, deny by profile field | ≤7 | 0 | ≤7 |

No shared helper `isAdmin()`, `mayRead()`, `profileIsActive()` or unrelated collection is modified. Predicate evaluation may increase marginally, **not** document accesses. Running Firebase Emulator tests is required before claiming GREEN.

## Release gate / rollback (not executed)

This is a **stacked** Draft PR targeting #50, not `main`. Review/accept #50 dependency first and reconcile with #52/#56/#57/#58/#59 before any integration. CI must show independent 14-case set, original #50 80-case suite and existing Firestore/Storage regression GREEN. Test mixed MIG/MVN/MSG staff, legitimately migrated customer accounts, linked-email, locked UID and cross-entity UI queries in staging; inspect actual role/config rows with authorized read-only access before rollout. Require owner approval for merge and separately for any Rules publish.

If approved later, have the MIG operator snapshot old ruleset+release and publish via the **MIG named Firestore DB-specific Rules API only** in shared Firebase project `leafy-summer-428518-c1`. Do not touch `(default)` database, shared Storage, IAM, Functions, or seed data. Do **not** use `firebase deploy` or `firebase deploy --only firestore:rules`. Check the effective release if API returns 503 before retrying; allow ~4 minutes propagation. Roll back by repointing only the named MIG DB release to its previous ruleset, and rerun customer/staff smoke checks. No Production reads/writes, merge, deploy or publish occurred in this PR.
