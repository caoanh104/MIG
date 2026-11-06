# MIG GĐ1 document Storage grants — accessSync revocation QA (06/11/2026)

## Scope / finding
`grantDocFile` (PR #47 → #58 → #69, still Draft) issues four short-lived Firebase Auth custom claims:
`migDocUp`, `migDocUpExp`, `migDocRd`, and `migDocRdExp`. Current `main@497eb9fc` `syncErpUserAccess` strips legacy support/order claims but does not include these new keys in `GRANT_CLAIM_KEYS`. In a profile demotion, entity/department reduction, or lock, the new document grant could therefore survive a claim synchronization until its short TTL expires, even when privileged claims are removed. This is a code/dataflow finding; no proof of a Production incident.

## Minimal change
Only `functions/src/accessSync.ts` claim-key list and regression assertions in `functions/src/accessSync.test.ts`. The four keys are stripped using the already-existing `syncClaims` and `alignClaims` logic; no new roles/allowances/Firestore Rules expressions, Firebase IAM settings or Functions deployment. The existing MIG-specific `migStaff` and `passwordResetRequired` claims remain untouched. The positive case proves an unchanged active profile does not lose an unrelated document grant.

## Test plan and evidence
- Test-first code audit at `main-derived accessSync.ts blob 51249cb7`: four expected document-claim keys absent (static RED). The new unit assertions were committed before the patch.
- Added deterministic test cases: lock/DELETED, demote, role-profile mismatch all remove each of the four claims; no-role-change keeps the grant.
- Requested gates: `bun install --frozen-lockfile`, `bunx tsx functions/src/accessSync.test.ts`, `bun run lint`, `bun run test:rules`, `bun run test:grant`, and named Firebase Emulator integration against the GĐ1 document flow when #69 is integrated.
- **Execution status:** GitHub Actions is not assigning runners at the time of this change (runs #42113475722/#42113902571 had job step lists empty). No unit/Emulator/build success is claimed without fresh execution evidence. Static diff/array validation is not equivalent to Emulator tests.

## Risk / limitations
This closes only **claim cleanup on profile reconciliation**. It does **not** solve concurrent `getUser → setCustomUserClaims` read-modify-write races between grant callables and `syncErpUserAccess`. See QA comment on PR #69; schedule a deterministic Auth+Firestore Emulator interleaving before release. Previously-issued ID tokens retain their old claims until they expire; this patch cannot revoke an already-issued ID token, but accessSync still revokes refresh tokens.

## Lookup budget, rollout and rollback
Firestore Rules source unchanged: **lookup delta 0**, new paths 0; the preexisting ≤7 policy remains a separate release requirement.
No merge/deploy/publish/Production/IAM/shared Firebase operations performed. Before any approved MIG-only release, reconcile this PR with #47/#58/#69, rerun full CI and staging UAT, inspect named Firestore rules/Storage, and obtain owner approval. App code and Functions codebase remain isolated. Rollback is a normal source revert of the two changed files; **do not deploy or roll back Auth claims manually** without an approved migration/incident response. Since the patch only removes stale document grants, rollback would reintroduce stale-grant retention and should not be used as a silent security mitigation.
