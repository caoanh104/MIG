# MIG P0 — Shared-Firebase Auth READ for annexes, acceptances, liquidations

**Date:** 05/11/2026, **PR:** [#74](https://github.com/caoanh104/MIG/pull/74) Draft, based on **stacked Draft #73**. **No merge, Production rules, deploy, publish, IAM or data writes.**

## 1. Coordination and precise scope

- Sources: [MIG handoff #48](https://github.com/caoanh104/MIG/issues/48), [six-day workboard #49](https://github.com/caoanh104/MIG/issues/49), `main@497eb9fc737ccc5e0f3263dbb6e865478bab9897` at claim time, and completed GREEN [PR #73](https://github.com/caoanh104/MIG/pull/73).
- [Claim before editing](https://github.com/caoanh104/MIG/issues/48#issuecomment-6657268967). Prior PR #71 protects quotes/contracts GET/LIST, #73 payment requests GET/LIST, #70 commerce DELETE; nobody had claimed the GET/LIST of **`erp_annexes`, `erp_acceptances`, `erp_liquidations`** when claimed.
- This changes **only six read operations in three Firestore Rules matches**. No changes to CREATE/UPDATE/DELETE, approval/signature logic, Functions, Storage, Auth, frontend or global `isAdmin/isInternalStaff/mayRead`.
- Acceptance customer-portal GET/LIST by a verified email explicitly present in `viewerEmails` remains supported; **there is no portal exception for annex/liquidation**. A viewer is not authorized merely by knowing a document ID.

## 2. Test-first RED — actual direct Firestore SDK

**[RED CI #42022558720](https://github.com/caoanh104/MIG/actions/runs/42022558720)** at *test-only HEAD* `bd313d5c4054a6278cb82b9dad576616a5d8a39b`.

- Direct SDK GET/LIST probes in **synthetic** `demo-mig-rules` Firestore Emulator, not project `leafy-summer-428518-c1`.
- **101 total: 38 PASS, 63 FAIL caused by actual WRONG ALLOW, 0 runtime ERROR**; test fails intentionally.
- Reproduced foreign application's project-global Auth `admin:true` and `role:SUPREME_ADMIN`, stale legacy `admins/{uid}`, mismatched canonical UID/email, token `email_verified:false`, CUSTOMER carrying prior role metadata and cross-entity MIG/MVN disclosure.
- Positive controls in RED included current canonical MIG admin, same-entity employee, email-linked legacy employee and customer-portal acceptance viewer; no user identity, password, token, private data or customer fixture is published.

**Important:** This establishes an authorization vulnerability in the tested **branch/Emulator**. It does not prove abuse in Production or that Production uses the vulnerable branch.

## 3. Minimal patch

```text
collection         GET                                       LIST
erp_annexes        commercialVerifiedStaffSees              commercialVerifiedStaffLists
erp_acceptances    verifiedStaffSees OR portalOwns           verifiedStaffLists OR portalOwns
erp_liquidations   commercialVerifiedStaffSees              commercialVerifiedStaffLists
```

- `commercialVerifiedStaffSees/Lists` were already defined and tested in Draft #71. They use `subsystemActor` persisted profile lookup, ACTIVE non-CUSTOMER, verified Auth email **matching** the persisted profile, and legal-entity scope. Canonical UID admin/broad roles are drawn from persisted current profile, not shared Firebase token claims.
- Firestore LIST **must be scoped by `entity` for ordinary/legacy staff**; GET accepts old records missing `entity` with the current default-to-MIG behavior. A LIST with no where-clause for ordinary staff must DENY, rather than silently filter records.
- Acceptance retains its **existing** portal `viewerEmails` contract: verified viewer email may GET; for LIST use a query with `array-contains` on `viewerEmails`. The rule doesn't add public access. Portal accounts may not enumerate all acceptance documents.

### Lookup budget — worst-case *uncached*, per read request

| Route | `exists` | `get` | Total |
| --- | ---: | ---: | ---: |
| Canonical UID ACTIVE staff with exact email | 1 (UID) | 1 (profile) | **2** |
| Missing UID + email-indexed legacy ACTIVE staff | 1 (UID) + 1 (index) | 1 (index) + 1 (index in linkedProfile) + 1 (profile) | **5** |
| Foreign token-only admin without MIG UID/index | 1 (UID) + 1 (index) | 0 | **2** |
| Canonical UID mismatched email, LOCKED or CUSTOMER | 1 (UID) | 1 (profile) | **2** |
| Acceptance portal via `portalOwns` | 0 | 0 | **0** |
| Acceptance staff false + portal fallback | up to 2 | up to 3 | **5** |

All three patches call **no new** Firestore `get/exists` helpers. Reused email-linked chain max **5 <=7**. Does **not** claim a bound for WRITE/other collections or cross-PR staging joins. Firestore may short circuit/cachereuse in practice, but this budget does **not** count cache saving.

## 4. Verification and regression gates

- Dedicated workflow `.github/workflows/mig-commercial-docs-read-qa.yml`: run `bun install --frozen-lockfile`, Java 21 and `bunx firebase emulators:exec --only firestore --project demo-mig-rules "bunx tsx docs/qa/tests/mig-commercial-docs-read-qa.test.ts"`.
- Negative: foreign project token/role/legacy admins; UID email mismatch; CUSTOMER metadata; LOCKED; unverified; MVN→MIG; ordinary unscoped LIST; portal read annexes/liquidations; portal unfiltered acceptance LIST.
- Positive: exact UID MIG administrator; MIG and MVN employees correct entity; verified legacy account and proper entity-scoped LIST; verified portal own acceptance GET/LIST. All allowed LIST probes must actually return a seeded fixture, not an empty query.
- Check **JSON artifact + log**. `DENY` is counted only for `permission-denied`; runtime/Rules-expression errors must be reported as **ERROR**, never a security PASS.
- GREEN is not established until dedicated **101/101 PASS with zero errors** at exact commit. Full regression separate: TypeScript build, frontend, Functions, `bun run test:rules` (including Firestore+Storage Emulator), `bun run test:grant` (Auth/named Firestore/Functions). An isolated rule PASS is not production rollout or staging E2E.

## 5. Controlled rollout and rollback — NOT performed

1. **Do not merge stacked PR #74 alone.** Reconcile parent Draft #73 → #72 → #71 → #70 → #68 → #67 → #66 → #65 → #64 → #63 → #61 → #50; separately account for #47/#58/#69 document and #15/#59 account-auth patches, #52/#56/#57 and #62. Check overlapping `firestore.rules` and test fixtures.
2. Owner approves actual RBAC/entity semantics, the acceptance portal rule, older records without explicit `entity`, and the effect of stricter LIST filters on live UI queries. Add/verify entity index as needed without modifying Production in this PR.
3. Owner-approved operator captures the **currently live MIG Firestore named DB ruleset release ID** and tested intended release. Never use `firebase deploy` nor `firebase deploy --only firestore:rules` in shared project. Apply **Rules API to the MIG named database only** via reviewed operator script; do not touch `(default)`, shared app rules or Storage buckets. A 503 response might apply nonetheless; check live release before retry. Wait approximately 4 minutes after change before smoke.
4. If smoke or staging regression fails, operator reapply captured **previous MIG DB release ID** using the script's approved rollback mode; verify release ID first, wait for propagation, retest MIG/MVN/MSG GET/LIST, portal acceptance, locked and legacy accounts. Do not revert by weakening a token check on client.
5. Never change IAM, deploy Functions, publish frontend, seed/migrate/delete Production or invoke destructive Firebase commands without a separate explicit owner approval.

## 6. Residual risks / owner gates

- WRITE for `erp_annexes`, `erp_acceptances`, `erp_liquidations` still uses shared Auth `isInternalStaff()` / `isAdmin()`; **not fixed or tested by #74**. Review separately with independent RED/green and maker/checker where relevant.
- Likewise some quotes/contracts WRITE and other ERP modules retain global `isAdmin()` fallbacks. This PR is not a claim of a full shared-auth fix.
- Read scope remains at legal entity level, not assigned-client row level; decision required before enforcing row-level ACL or financial amount thresholds.
- Existing acceptance portal relies on `viewerEmails`, not on independently verified ownership of the document; treat it as existing compatibility only. Review privacy requirements and criteria before adding broader customer access.
- Staging E2E, 125 UAT case signoff, production audit and owner release approval are **blocked pending real environments/authorization**.
