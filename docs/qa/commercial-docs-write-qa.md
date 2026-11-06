# MIG P0 — Commercial docs CREATE/UPDATE/DELETE shared-Firebase-Auth isolation (05/11/2026)

**Tracking:** Issue #49; claim [Issue #48 comment 6658666026](https://github.com/caoanh104/MIG/issues/48#issuecomment-6658666026); Draft PR #75 stacked on Draft #74 (itself stacked on #50–#73). **DO NOT merge this branch directly into main**; it is not a standalone change.

## Actual RED evidence before code fix

- [GitHub Actions RED #42032709183](https://github.com/caoanh104/MIG/actions/runs/42032709183) at test-only head `631f55f93c69a2697dc8536e8568b86dff619af4`.
- 146 direct Firebase Firestore SDK operations on synthetic `demo-mig-rules` Emulator: **74 expected outcomes, 72 unexpected ALLOW, 0 test/runtime ERROR**. No access to Production.
- Invalid actors included another app's project-wide Firebase Auth `admin`/`SUPREME_ADMIN` token, legacy `admins/{uid}`, UID-profile vs verified email mismatch, stale `CUSTOMER`, unverified/locked users, and cross-legal-entity staff.
- Test-first new workflow: `.github/workflows/mig-commercial-docs-write-qa.yml`; JSON evidence `qa-test-results/mig-commercial-docs-write-qa.json`.

## Narrow scope and compatibility

Only `erp_annexes`, `erp_acceptances`, `erp_liquidations`, CREATE/UPDATE/DELETE (9 rules). Reads remain owned by #74. New `commercialDocumentWrite(data, updating)` resolves the persisted MIG profile with `subsystemActor`, insists on `ACTIVE` internal `STAFF`, verified Auth email matching the persisted profile, and enforces `MIG/MVN/MSG` legal-entity scope. Broad cross-entity staff role is read from the persisted profile, not a shared-project token. Transfer between legal entities is limited to current canonical MIG UID `SUPREME_ADMIN`. DELETE is canonical MIG admin only; no global `isAdmin()` fallback. Existing bounded field/id validations stay unchanged.

**Party A exception:** `erp_acceptances` unauthenticated signing still requires an ACTIVE secret and exact matching stored Party A proof. This path uses an acceptance-only 4-lookup implementation, avoiding the 8 syntactic lookup occurrences of the earlier shared proof helper; the latter is unchanged for signing in other collections. Added negative tests for missing proof and attempted unauthenticated amount manipulation. No general unauthenticated write permission is introduced.

**Out of scope / residual:** quote/contract CREATE/UPDATE still need separate authorization review. Business immutability after approval, whether annex entity must equal parent contract entity, and which staff roles may alter financial totals require owner business policy; this patch preserves existing rules apart from identity, entity and delete boundary. No new indexes, schema migration, triggers, functions or seed.

## Conservative, uncached get()/exists() budget (limit <=7)

| Route | Persists MIG UID profile | Email-indexed legacy profile | Upper bound / details |
|---|---:|---:|---|
| CREATE (three collections) | 2 | 5 | UID exists/get; legacy UID exists + email-index exists/get/get + profile get |
| UPDATE without entity transfer | 2 | 5 | Existing-record scoped to actor's entity, same identity path |
| UPDATE with entity transfer | 4 if canonical admin | 6 for any legacy token with stale admin flag | Actor resolve + canonical UID admin check; transfer denied for non-admin |
| DELETE (all three) | 2 | denied | Canonical MIG UID admin check, no legacy email-only admin |
| Anonymous Party A acceptance update | not applicable | not applicable | 4 (secret exists/get + proof exists/get); other validation checks 0 |

These are **static worst-case syntactic counts without assuming Firestore cache** for the new/changed paths. Keep named database runtime limits checked during PR review. Existing unrelated routes require separate budget audit.

## Test and review gates

Run only against synthetic Firebase Emulator and GitHub Actions:

```bash
bun install --frozen-lockfile
npm --prefix functions ci
bun run lint
bun run build
npm --prefix functions run build
bunx firebase emulators:exec --only firestore --project demo-mig-rules "bunx tsx docs/qa/tests/mig-commercial-docs-write-qa.test.ts"
bun run test:rules
bun run test:grant
```

The dedicated test reports **ALLOW / DENY / ERROR separately**; a permission denial cannot be conflated with an intentional successful authorization. Test frontend queries and actual staff/portal flows in **isolated staging** before any release; Emulator PASS is *not* Production/UAT approval.

## Owner-gated rollout (PLAN ONLY; NOT EXECUTED)

1. First complete stacked PR independent review, resolve outstanding blockers/merge conflicts and get explicit **owner approval** for merge and a separate permission to deploy. Never merge PR #75 directly because base is PR #74. Confirm baseline `main`, current named MIG DB release, authenticated MIG staff UID/email bindings and legacy mapping before proposing staging.
2. Use the designated MIG operator's dedicated **Rules API release script** for named DB `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`, never the shared `(default)` DB and NEVER `firebase deploy --only firestore:rules` or unscoped `firebase deploy`. Capture actual prior release ID/ruleset SHA and reviewed target SHA; do not reuse outdated IDs from 04/11 as though still live.
3. Make an operator-reviewed **rollback plan to the immediately preceding captured MIG rules release** before apply. If Rules API returns 503, first query the live release before any retry (it may already have applied); after apply wait about four minutes before smoke tests. Verify authorization deny/allow with genuine staging actors across MIG/MVN/MSG and Party A proof; do not write any Production data.
4. For rollback, the operator restores only the captured previous **MIG named-DB** rules release through the reviewed MIG-specific Rules API rollback procedure, checks live release propagation and re-tests. Escalate to owner if unexpectedly valid staff access breaks; do not touch shared Firebase project IAM, other DBs or buckets.

**This Draft performs no merge, deploy, publish, IAM changes, seeding, writes to Production or secret disclosure.**
