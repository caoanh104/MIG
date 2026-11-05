# MIG P0 — Shared Firebase Auth: read isolation for personnel directory and email index

**Status:** Draft security patch; no main merge, no Firebase/GCP Production changes.  
**Date:** 05/11/2026 (ICT). **Issue:** #49, handoff #48. **PR:** #67, **stacked** #66→#65→#64→#63→#61→#50.  
**Synthetic test project:** `demo-mig-rules` only. No production project credentials.

## Context and impact

Firebase Auth belongs to a project shared with other apps. Global `isAdmin()` accepts a project-wide `admin:true` or `SUPREME_ADMIN` claim when no `erp_users/{uid}` MIG profile exists; legacy `admins/{uid}` membership is also enough. The original `erp_users` GET/LIST went via `mayRead()`/global `isAdmin()`, and `erp_user_by_email` GET/LIST was privileged by global `isAdmin()`. Consequently an admin from an unrelated app could enumerate MIG employee directory and email-to-legacy-profile mappings. This is a Firestore Rules confidentiality finding, **not evidence of production exploitation**.

Previously PR #65 fixed user directory **writes**, not reads; PR #66 handles signing records. This new change exclusively protects directory GET/LIST and index GET/LIST, with independent negative/positive direct-SDK tests.

### RED evidence before changing Rules

[Actions RED #41986615107](https://github.com/caoanh104/MIG/actions/runs/41986615107) at test-only commit `1fa5dde247ef8e509568bb41ffadae84a67c40fd`:
- **37 direct SDK GET/LIST probes: 18 PASS, 19 FAIL, 0 ERROR.**
- All 19 failures were **wrong ALLOW** (not permissions-denied) on foreign admin/legacy admins, mismatched UID email, CUSTOMER with old admin metadata, or unverified stale admin; foreign token-only GET/LIST and cross-entity enumerate were reproducible.
- 18 control cases passed (including canonical MIG admin, department-scoped staff, linked legacy staff, own email index and locked/demoted controls).
- Logs and JSON stored by the scoped CI job; `ERROR` would be separately counted rather than mistaken for DENY.

### Narrow new enforcement

`erp_users`: an `isOwnStaffProfile` verified owner still can GET their own profile, including LOCKED account status. All non-own GET and all LIST require `subsystemActor()` resolving one **active STAFF** persisted UID or verified email-linked legacy profile whose profile email matches current verified Auth email. The UID record always takes precedence: a LOCKED UID does not fall back to linked legacy. Entity visibility stays own entity or `ALL`, with broad scope only for persisted `SUPREME_ADMIN`, Ban TGĐ or `entity:ALL` identities. Do not use global `isAdmin()`, `mayRead()` or token department for this collection's non-own reads.

`erp_user_by_email`: privileged GET/LIST use `subsystemCanonicalAdmin()` (current verified ACTIVE STAFF UID, persisted SUPREME_ADMIN, exact email binding). Self GET on **exact matching verified email index** is retained as existing behavior, including onboarding/legacy staff; it does **not** permit LIST or access other emails. No client write guards change.

All existing CREATE/UPDATE/DELETE semantics remain unchanged, including self-profile field lock and separate password-reset acknowledgement.

### Firestore Rules lookup budget — worst case without assuming cache

| Path | UID profile | email index | linked profile | total maximum |
|---|---:|---:|---:|---:|
| Self GET `erp_users/{uid or matching-email-profile}` | 0 | 0 | 0 | **0** |
| Other staff GET, directory LIST — canonical UID | 1 exists + 1 get | 0 | 0 | **2** |
| Other staff GET, directory LIST — legacy no UID | 1 exists miss | 1 exists + 1 get + 1 get | 1 get | **5** |
| Foreign app token admin, no profile/email index | 1 exists miss | 1 exists miss | 0 | **2** |
| Other employee email index GET/LIST — canonical MIG admin | 1 exists + 1 get | 0 | 0 | **2** |
| Self verified-email index GET | 0 | 0 | 0 | **0** |
| Foreign admin index LIST/GET other email | 1 exists miss | 0 | 0 | **1** |

**Upper bound 5 ≤7.** This is an uncached static call graph estimate, not a measurement of Production reads and not an assurance about every unrelated collection. Calls through `subsystemActor()` are conservative and do not depend on caching. When the client query for `erp_users` is a LIST for a non-broad staff actor, it must filter by their entity (or `in: [entity, ALL]`); rules are not a substitute for query filters.

## Verification / release gate

- TDD RED: see above; GREEN at patched commit must complete the same **37/37** probes with zero ERROR, not just a generic build.
- Full existing compatibility: frontend TypeScript and Vite, Cloud Functions build, complete Firestore+Storage emulator `bun run test:rules`, and Auth+named-Firestore+callable `bun run test:grant`; inspect logs rather than infer from other PRs.
- Check canonical MIG admins and legacy email-indexed employee records in staging. Customers who have an `erp_users` record should not see non-own staff directories, even with stale role claims. Existing website user pickers should be QA'd in staging for same/cross legal entities.
- Integration owner gate: reconcile stacked security PR chain with independent #52/#56/#57/#58/#59/#62; avoid merging one security patch standalone against `main`.

## Deployment and rollback notes (NOT executed)

1. **Requires owner explicit approval** for merge, rules release and deployment. First snapshot the currently live Rules release ID from the **named MIG Firestore database** in shared project `leafy-summer-428518-c1`; have an operator confirm the exact named database and ownership. The default database is forbidden.
2. Apply the owner-approved final integrated rules using the **operator's Rules API script** constrained to named MIG DB. **Never** run `firebase deploy --only firestore:rules` or `firebase deploy` (those can overwrite another application). No IAM changes are required by this patch.
3. Rules API may report 503 after applying. Query actual release before deciding whether to retry. Wait the prescribed propagation window (~4 minutes) before smoke tests. Staging checks first, then exact same-entity and cross-entity direct SDK access cases in Production only with operator/owner-approved non-destructive smoke approach.
4. **Rollback:** operator switches the named MIG DB back to the snapshotted previous Rules release ID using Rules API; verifies actual release and waits propagation before smoke tests. Do not roll back global Firebase Auth, unrelated DBs/buckets, IAM or other products. If this patch is integrated with dependencies, rollback must treat the whole approved deployment bundle consistently.
5. No production seed or profile modifications. No Functions, Storage, token claims, IAM or client UI modifications as part of #67.

## Remaining risks

Other collections still rely on global `isAdmin()` or stale department claims and need separate collection-scoped security review. Preserving exact-own-email index GET is an intentional compatibility decision for existing legacy onboarding; it must not be conflated with unrestricted directory reads. This PR is not full RBAC or 125-case UAT, and test evidence alone does not authorize deployment.
