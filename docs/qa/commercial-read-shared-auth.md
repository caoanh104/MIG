# MIG P0 — quote/contract READ isolation from project-wide Firebase Auth

**Status:** Draft-only, stacked PR #71 → #70 → #68 → #67 → #66 → #65 → #64 → #63 → #61 → #50. Created 05/11/2026 (ICT). **No Production changes.**

## Why (verified by direct Firestore SDK in Emulator)

Firebase Auth project is shared across apps. Old GET/LIST paths for `erp_quotes` and `erp_contracts` depend on `mayRead()` / `isCrossEntityReader()` / `staffCanReadDoc()`, which indirectly allow `isAdmin()` based on an auth claim from unrelated applications or legacy `admins/{uid}`, without a canonical MIG employee profile. This permits broad READ access to commercial records.

**Test-first RED:** [Actions run #42009819203](https://github.com/caoanh104/MIG/actions/runs/42009819203), test-only HEAD `e4cc9b9c`, 55 direct SDK GET/LIST probes → **27 PASS, 28 wrong-ALLOW, 0 ERROR**. Existing CANONICAL MIG admin, staff same-entity, genuine legacy email-linked employee, and portal-own contract GET positive probes remain PASS.

Specific attack-surface proof:
- `erp_quotes` GET and LIST: foreign token admin / `role: SUPREME_ADMIN` without MIG UID, project `admins/{uid}`, unverified email, `CUSTOMER` carrying admin fields, UID email mismatch, and a foreign-project admin linked to MVN staff can read MIG quote.
- `erp_contracts` same issues for GET and LIST.
- No evidence of real-world Production exploitation; all fixtures are synthetic in `demo-mig-rules`.

The old PR #70 focuses on **DELETE** for four collections; this PR covers only **GET/LIST**, with no duplication of the DELETE test matrix.

## Narrow patch and compatibility

In `firestore.rules` add `commercialVerifiedStaffSees(data)` for GET and `commercialVerifiedStaffLists(data)` for LIST using the existing `subsystemActor()`, `subsystemActiveStaff()`, `profileSees()` to bind GET/LIST to a persisted, ACTIVE, non-CUSTOMER staff profile whose email matches a **verified** Auth email, and apply existing legal-entity scope. No project-wide `isAdmin()` fallback.

- Quotes GET and LIST: require a verified profile; GET accepts the existing record entity semantics, LIST requires a query scoped to the employee's legal entity unless the persisted role is broadly authorized.
- Contracts GET/LIST: same verified profile check with stricter list-query semantics. Preserve separate `portalOwns(resource.data)` for customer/party access. No public quote GET is added.
- GET missing resource: evaluate an empty data map; no authorization bypass.
- Existing quote/contract CREATE/UPDATE/DELETE rules are **untouched**. No changes to Finance/Kho/Payments, Auth, IAM, Storage or Functions.
- Existing permitted staff may continue to use entity-scoped queries and legacy indexed staff, without requiring a newly assigned module grant. Adding a role/module grant policy is intentionally **out of scope**.

**Important caveat:** `subsystemActor()` treats an indexed legacy staff record as eligible if that verified Auth email matches the indexed persisted staff profile. This preserves old MIG staff semantics; it is not proof that every historical account is correctly migrated. A dedicated access-audit before rollout is required. `portalOwns` remains the pre-existing customer sharing policy, not an RBAC grant.

## Uncached Firestore Rules lookup budget

Count **each** syntactic GET/EXISTS on the evaluated path, **never count on Firestore caching**.

| Path | UID exists | UID profile get | Email index exists/get | Indexed profile index/profile get | Maximum |
|---|---:|---:|---:|---:|---:|
| Canonical UID staff/admin GET or LIST | 1 | 1 | 0 | 0 | **2** |
| Missing UID + email index **not found** | 1 | 0 | 1 | 0 | **2** |
| Missing UID + indexed legacy staff | 1 | 0 | 2 | 2 | **5** |
| Verified portal customer contract GET, no MIG profile | 1 | 0 | 1 | 0 | **2** |
| Incorrect email, unverified, inactive canonical UID | ≤1 | ≤1 | 0 | 0 | **≤2** |

`commercialVerifiedStaffSees`, `profileSees`, `subsystemActiveStaff` do no extra Firestore lookups. The `portalOwns` branch is a pure field check. The dedicated list helper uses the same persisted profile lookup once, and ordinary staff must constrain queries with `where('entity','==', <employee entity>)`. An unfiltered LIST is only for broad persisted roles. In this PR the **maximum ≤5**, within the handoff budget **≤7**. This is source-level call-path upper-bound and not proof for future integrations that add new helpers.

## Tests and evidence

- `docs/qa/tests/mig-commercial-read-shared-auth.test.ts`: **59** direct SDK probes (GET/LIST) against real Firestore Emulator Rules; separate `ALLOW`, `DENY`, `ERROR`, and synthetic fixtures independent of project Production.
- `.github/workflows/mig-commercial-read-shared-auth.yml`: dedicated RED/GREEN, preserved JSON/log artifacts, then frozen TypeScript/frontend/Functions/build/unit/Firestore/Storage/Auth/named Firestore/callable grant regression.
- **First patched candidate CI [#42010276292](https://github.com/caoanh104/MIG/actions/runs/42010276292): dedicated 55/55 PASS, but full `test:rules` FAIL** at `firestore.rules.test.ts:632`: an ordinary staff account could LIST every legal entity. This is a genuine **regression and must not be dismissed**. Separate follow-up tests were added for ordinary and legacy staff unfiltered LIST (4 more), and the LIST guard was narrowed from the GET predicate to require `data.entity == profile.entity` for non-broad roles. All tests must rerun at the final HEAD. This finding did not affect the earlier 28 wrong-ALLOW RED evidence.
- **Second candidate #42011017591:** strengthened direct SDK **59/59 PASS**, but 125-case Firestore audit **41/42 PASS**. Failed `MIG-TC-007` expecting foreign-token-only `qa-admin` to GET an MVN contract: its old synthetic test fixture had Auth `admin:true` but **no persisted MIG `erp_users/{uid}` profile**. That expectation is no longer valid under the P0 security boundary. Test fixture only was corrected to include a synthetic, verified-email-matched, ACTIVE canonical MIG UID admin; **no Rules bypass or production data were changed**. Must verify updated fixture with full CI.
- **GREEN at final HEAD and full regression:** pending CI results — never infer from earlier commits or from other PRs.
- This is not staging/UAT and is not a production authorization audit.

## Owner-only release steps (NOT executed)

1. Reconcile the stacked dependency graph (#50/#61/#63–#70) with #52/#56/#57/#58/#59, and review every changed collection/rule plus identity-migration effects. PR #71 is **not independently mergeable into main** while its dependencies remain Draft.
2. Obtain explicit owner approval for integration and any deployment. CI GREEN alone is not approval.
3. Before release, identify the exact MIG named Firestore DB `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`; snapshot current MIG Rules API release ID/ruleset and current deployed app/function versions. Confirm release target **does not include the shared (default) database** or other app buckets/rules.
4. Have authorized release operator apply approved named-DB Rules via the established **MIG-specific Rules API operator script**, NOT `firebase deploy`, `firebase deploy --only firestore:rules` or any unscoped Firebase CLI rule deploy. No IAM/SA policy changes in this PR.
5. Respect propagation wait (~4 minutes); compare **live Rules API release** even if API returned 503, to avoid a mistaken repeat. Smoke GET/LIST on synthetic/approved staging accounts with cross-entity, locked and customer denial, same-entity employee and portal-owned contract positives.
6. Deploy separate app/functions changes only if explicitly approved and necessary; this PR makes no deployment requests.

## Owner-only rollback (NOT executed)

- For an approved Rules-only rollout, roll back **only the named MIG Firestore DB release** using the operator script's `--rollback` / recorded prior ruleset release ID; verify the actual live release before retrying. Do not touch shared `(default)`, other apps, Storage or IAM.
- Rollback to a prior policy can **re-open this P0 READ vulnerability**. Treat an attempted rollback as a security decision: prefer a corrected forward patch whenever feasible; never silently restore an unsafe open policy.
- Validate previously legitimate staff and portal access after rollback, and keep JSON/Actions evidence/audit trail. Never seed/delete Production data while testing.

## Blockers to merging or Production

Owner approval; reconciliation with other security PRs; no validated stage UAT on active MIG accounts; legacy staff email/profile inventory; proof no query-mode UI regressions; dedicated and full CI green for final HEAD. No production exploit claim.
