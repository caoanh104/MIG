# MIG P0 — Quote/contract privileged-write + guest proof audit (05/11/2026)

Tracking: [Issue #49](https://github.com/caoanh104/MIG/issues/49), [claim #48](https://github.com/caoanh104/MIG/issues/48#issuecomment-6660668176), Draft [PR #77](https://github.com/caoanh104/MIG/pull/77) stacked **on #76, not on main**. No production operation or release authorization.

## Independent RED evidence

The prior commercialDocumentWrite check verifies persisted MIG staff/entity, but the additional privileged branches for signed partyBSignature and contract paidAmount still call global canUserSignSeal() and isAccountingOrAdmin(), which accept claims from shared Firebase Auth. An active Sales employee with stale canSignSeal / canConfirmAccountingCash token could write privileged values after passing outer persisted-staff guard. The anonymous Party A signing function repeated proof/secret reads.

On **test-only** HEAD 9b4648bd, [Actions RED #42046764393](https://github.com/caoanh104/MIG/actions/runs/42046764393) executed **60 direct Firestore SDK synthetic Emulator probes**: **46 expected decisions, 12 wrong ALLOW, 2 wrong DENY, 0 client-side ERROR**. Importantly, Firestore Emulator logs also showed Rules *evaluation errors/1000 expression limit* for some denied cases: these are not considered clean policy denials and must be resolved or separated from test counting. The two wrong DENYs were persisted cash-delegate positives, compatible with the existing finance confirmation policy. No evidence of real Production exploitation.

Negative/positive actors include canonical MIG admin, active signer, finance KTT, persisted cash delegate, ordinary/stale Sales, verified legacy email-link, foreign shared-project admin, locked employee and anonymous customer Party A proof. Fixtures use demo-mig-rules and .invalid domains, no production data or secrets.

## Narrow proposed Draft patch

- Only quote/contract CREATE/UPDATE internal paths are redirected to a single live, email/UID-bound persisted MIG staff resolver for entity, signed Party B and accounting amounts. Authorization requires persisted canSignSeal / canConfirmAccountingCash, sealProfile or cashProfile; JWT token-only privileges never suffice.
- Anonymous Party A proof check reuses one secret GET and one proof GET plus respective exists (4 lookups), with identical status/token/docId/signature requirements.
- Existing signed-contract value lock remains in place; no change to GET/LIST/DELETE, annex, acceptance, liquidation, unrelated modules, Functions, UI, schema or shared Firebase resources.
- Hard-delete and post-approval immutability remain owner policy decisions.

## Conservative uncached Rules lookup budget

| Scoped path | UID-backed staff | Legacy email-index staff | Rationale |
| --- | ---: | ---: | --- |
| Quote/contract CREATE signed Party B or nonzero paidAmount | 2 | 5 | UID exists/get; legacy UID absent (1), email index exists/get (2), index+profile get (2), privilege uses same actor |
| UPDATE signed Party B / paidAmount / executed remainingAmount | 2 | 5 | Single resolved staff, pure value-lock check |
| UPDATE entity transfer plus privileged field | up to 4 | up to 7 | Optional canonical admin UID exists/get adds <=2 |
| Anonymous Party A quote/contract signature | 4 | N/A | 1 exists and 1 get for secret; 1 exists and 1 get for proof |
| Quote/contract GET/LIST | Not changed | Not changed | Handled in #71 |

These are **syntactic maximum counts without relying on caching** for this patch scope. Full stack and staging remain out of scope. No claim of E2E or Production readiness.

## Required evidence before signoff

New workflow mig-commercial-privileged-write-qa.yml captures direct SDK results JSON and logs; it should show full GREEN and no expression errors. Full regression at the SAME FINAL HEAD must pass frozen Bun, TypeScript, frontend/Functions builds, rules and grant tests. Staging checks must verify MIG/MVN/MSG, canonical/legacy signer, finance delegation, old token revocation, and Party A proof. Cross-stack conflict review required before merge.

## Owner-only deployment and rollback plan (NOT EXECUTED)

Owner separately authorizes merge, business policy and deployment. Operator snapshots current **MIG named Firestore DB** Rules API release and ruleset before applying ONLY to MIG named DB by reviewed MIG-specific operator script. Never use unscoped firebase deploy, never write to shared (default) DB, IAM, Storage, other apps, Production data or seeds. Check live release before retry after Rules API 503; allow around four minutes for propagation. If staging smoke testing shows bad deny/allow, roll back ONLY MIG named DB to exact recorded previous release using approved operator script; verify live ID and propagation. No release action from this PR.

**Status: Draft only; no main merge, deployment, publish or Production data writes.**
