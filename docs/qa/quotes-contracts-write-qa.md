# MIG — independent P0 quote/contract CREATE/UPDATE ACL QA (05/11/2026)

**Tracking:** [Issue #49](https://github.com/caoanh104/MIG/issues/49), [claim #48](https://github.com/caoanh104/MIG/issues/48#issuecomment-6659733084), [Draft PR #76](https://github.com/caoanh104/MIG/pull/76), stacked on #75 and the Gap3 security stack. **NOT independently mergeable into main**; DO NOT deploy without owner approval.

## Scope, test-first evidence

Two collections only: `erp_quotes` and `erp_contracts`; four guards CREATE/UPDATE. GET/LIST remain unchanged (PR #71); DELETE remains unchanged (PR #70). Existing `isValidExternalPartyASignUpdate`, signing restrictions, `contractValueLocked`, total/paid amount validation and input bounds are preserved.

- **True RED, synthetic direct Firestore SDK:** [Actions #42040050672](https://github.com/caoanh104/MIG/actions/runs/42040050672) on test-only HEAD `e5a21e2`: **66 cases, 34 PASS, 32 unexpected ALLOW, 0 unexpected DENY, 0 ERROR**. Specific actors: foreign shared-Auth admin/role, legacy `admins` registry, accountKind CUSTOMER, verified-email mismatch, unverified email and cross-entity staff. No evidence of Production exploitation.
- Patch replaces `isInternalStaff() && staffCanReadDoc(incoming())` in CREATE and `isInternalStaff()` in the internal UPDATE branch with the **persisted, verified MIG staff / entity / transfer** helper `commercialDocumentWrite(data, updating)` inherited from #75. No broad changes to Auth, other CRUD or schema. Customer external signing exception remains the existing separate UPDATE branch.
- Direct synthetic tests are `docs/qa/tests/mig-quotes-contracts-write.test.ts`; machine-readable JSON artifact and CI workflow `.github/workflows/mig-quotes-contracts-write-qa.yml`. This test exercises actual CREATE/UPDATE via Firebase SDK rather than checking only UI buttons or pure helper functions.

## Conservative syntactic lookup budget

| Newly gated internal route | Canonical UID profile | Email-index legacy | Notes |
| --- | --- | --- | --- |
| CREATE baseline, no signed-party-B or paid amount privileged branch | 2 | 5 | `subsystemActor`: UID exists/get; legacy UID exists + email-index exists/get + indexed profile get(s) |
| UPDATE no entity transfer, no extra financial/signing privileged branch | 2 | 5 | same persisted identity lookups |
| UPDATE entity transfer | up to 4 | up to 7 | additional canonical admin UID exists/get, denied to noncanonical admin |

**Release blocker / further audit:** quote/contract external Party A signing executes inherited `hasMatchingPartyAProof` with repeated secret/proof reads; privileged contract `paidAmount`/signed-party-B paths can invoke `isAccountingOrAdmin`/`canUserSignSeal` and add more Rules lookups. This PR does **not** claim those paths meet ≤7 uncached lookups. A separate direct Emulator and syntactic count must prove that before any release. The new baseline paths above are ≤7 without relying on cache.

## Validation and residual policy

CI expected: new direct 66-case Emulator probes PASS and full `bun run lint`, `bun run build`, Functions build, `bun run test:rules` and `bun run test:grant` SUCCESS on the *same final HEAD*. CI green is not staging UAT or Production readiness. Tests intentionally do **not** approve who may change totals/status after a document is approved; business immutability and a persisted canonical finance role for `paidAmount` require separate owner-approved policy. PR #75 is still Draft and stacked; review all parents for integration/rebase conflicts before approval.

## Owner-gated release / rollback (PLAN ONLY)

1. Owner explicitly approves final business permission semantics, all dependency PR reviews, and **separate merge and deploy authorizations**. Keep this PR Draft until legal entity, finance and signing paths have an audited ≤7 lookup budget and staging positive/negative evidence.
2. For MIG only, operator captures current named database Rules API release and ruleset SHA, deploys reviewed release exclusively to the MIG named Firestore DB using existing MIG-specific operator script. Never use unscoped `firebase deploy`, never modify default DB, other Storage buckets, IAM, Production documents, or seed data from this PR. If API returns 503, inspect current live release before retry.
3. Allow about 4 minutes for propagation, then smoke-test with dedicated staging actors for MIG/MVN/MSG, finance, approved/unapproved quote/contract and Party A signing. If an unexpected deny/allow occurs, rollback **only** the MIG named DB to the captured previous release through the operator-reviewed Rules API process; verify current release ID and propagation after rollback. Do not assume historical release IDs are still live.

**Changes in Draft only. No main merge, Production deploy/publish/seed/IAM or secrets.**
