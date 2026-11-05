# P0 — Signing credentials and proof records vs shared Firebase Auth admins (Draft PR #66)

**05/11/2026.** Stack: `#50 → #61 → #63 → #64 → #65 → #66`; main baseline `497eb9fc`. Claim [handoff #48](https://github.com/caoanh104/MIG/issues/48#issuecomment-6650688888). **No main merge, Production/Rules API, Firebase IAM, seed or publish.**

## 1. Concrete vulnerability and scope

Firebase Auth belongs to several applications. Previous Rules `isAdmin()` accepted a globally issued `admin:true` or `role:SUPREME_ADMIN` token without requiring a canonical MIG UID profile; a legacy `admins/{uid}` row also conferred admin. `isInternalStaff()/mayRead()` contained related token-only paths.

The following 3 MIG signing collections had **direct SDK** access despite the caller being a foreign application account:

| Record | Previous insecure operations | Data risk |
|---|---|---|
| `erp_signing_secrets` | GET, LIST, CREATE and DELETE; arbitrary UPDATE with mismatched creator was already denied | Private verification token, signing workflow integrity |
| `erp_party_a_proofs` | GET, LIST, DELETE; guest proof CREATE/UPDATE deliberately uses matching token | Signed proof information disclosure/deletion |
| `erp_signing_tokens` | LIST, CREATE, UPDATE and DELETE; GET of ACTIVE by known ID deliberately public | Signing token inventory and status manipulation |

**RED direct Emulator [#41975733015](https://github.com/caoanh104/MIG/actions/runs/41975733015)** on test-only head `2c585a1d`: **26/54 PASS, 28 FAIL (all wrong ALLOW), 0 ERROR**. Includes global external-app admin claim, foreign legacy admin registry, CUSTOMER with stale admin, mismatched UID email, unverified email. Canonical MIG admin, legitimate staff, verified legacy linked seal signer and guest active token were positive controls. **This is a reproducible code/Emulator defect, not evidence of Production compromise.**

## 2. Narrow fail-closed Rules patch

- New `signingActiveStaff()`: uses **live persisted** `subsystemActor()` and `subsystemActiveStaff()` (ACTIVE/non-CUSTOMER) plus **case-normalized verified Auth email ↔ profile email**. Supports verified legacy email-indexed MIG accounts with matching profile; UID LOCKED cannot fall back to email.
- New `signingCanGetSecret()`: canonical MIG admin with verified UID/email can GET any; otherwise verified active staff can get their own-created secret or one explicitly authorized by persisted `DEPT_HEAD`, `BAN_TONG_GIAM_DOC`, `SUPREME_ADMIN` or `canSignSeal`. Missing-document GET remains allowed for legitimate staff (legacy app sentinel).
- Secret LIST/DELETE and proof GET/LIST/DELETE now require `subsystemCanonicalAdmin()`.
- Secret CREATE/UPDATE and token CREATE now require `signingActiveStaff()` (existing validation, `createdByUid == auth.uid` for secrets remain).
- Token LIST/UPDATE/DELETE require canonical MIG admin. Token GET remains open for a known ACTIVE token id or verified active MIG staff; guest cannot GET revoked tokens.
- Guest `erp_party_a_proofs` CREATE/UPDATE existing token verification is **unchanged**.
- Only these three collection rules and two local helper functions changed. **No global `isAdmin()` or other collection permission changed**, preserving separate #58/#59 workstreams.

**GREEN signing run [#41975948395](https://github.com/caoanh104/MIG/actions/runs/41975948395)**, commit `22c8b364`: **54/54 PASS, 0 FAIL/ERROR** confirmed by the direct job log. Full regression job status must be checked before asserting compatibility PASS.

## 3. Firestore Rules lookup budget — upper bounds, no cache assumptions

| Guard path | Calls counted on evaluated path | Max |
|---|---|---:|
| Canonical admin LIST/DELETE/proof/UPDATE token | `subsystemCanonicalAdmin()`: `erp_users/{uid}` exists+get | **2** |
| Foreign admin token with missing UID denied LIST | UID exists, no profile | **1** |
| Canonical admin GET signing secret | Canonical UID exists+get, short-circuit | **2** |
| Ordinary canonical UID active staff GET/CREATE | `subsystemActor()` UID exists+get, no admin token | **2** |
| Legacy verified linked employee GET/CREATE | UID exists (1), email index exists+get (2), linked index get+profile get (2) | **5** |
| Token-bearing foreign admin GET with matching legacy email index | Failed canonical admin UID exists (1); `subsystemActor()` UID exists (1), email index exists+get (2), linked index get+profile get (2) | **6** |
| Valid guest CREATE/UPDATE party-A proof (unchanged) | secret exists (1) + token get (1) + status get (1) | **3** |
| Public GET of ACTIVE token by known ID | No `get()/exists()` | **0** |

**Worst uncached new-path budget = 6 ≤7** (Firestore Rules hard cap 10); independent from possible Firestore expression limits. The tests establish authorization results, while these lookup counts are static worst-path counts; **not a measured Production read count**.

## 4. QA and remaining risk

- Dedicated job: `docs/qa/tests/mig-signing-shared-auth.test.ts`, strict 3-way outcome ALLOW/DENY/ERROR; log + JSON uploaded for RED/GREEN.
- Positive controls: verified canonical staff/admin, personal createdBy, legacy email-linked sealer, intentional guest token GET.
- Negative controls: foreign shared Auth token, legacy admins record, demoted, LOCKED, CUSTOMER, wrong-email UID profile, unverified admin, staff token mutation, forged creator UID.
- Full CI step: `bun run lint`, frontend/functions build, `bun run test:rules`, `bun run test:grant` (Auth + named Firestore + callable grant Emulators). Do not claim these checks cover external legacy mobile clients/UAT.
- **Important unresolved**: global `isAdmin()` remains in other unrelated collections; `erp_users` and `erp_user_by_email` READ paths still need review, as do cross-entity signing data scope and guest proof knowledge semantics. Token ID knowledge is an intentional app condition, not authentication. Review already-issued token exposure, token revocation and any callers relying on unverified/stale admin before release.
- PR #66 is **stacked** on #65; do not cherry-pick only this file without dependency checks. #52/#56/#57/#58/#59 cross-stack compatibility requires pinned integration QA and staging UAT before release.

## 5. Proposed (not executed) operator deployment and rollback

1. Owner/security lead explicitly approves behavior (particularly legacy MIG signers with `usr-*` and missing/incorrect email profiles), signs off consolidated dependency stack and named MIG DB `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`.
2. Operator inspects effective live Rules API release and **exports the current MIG named-DB release/ruleset identifier and rules source** to an authorized rollback location. Do not expose secrets/profile contents in PR/issue. Do not touch `(default)` or other app buckets.
3. Only after explicit owner permission, operator applies **named MIG Firestore DB Rules API release** with existing MIG-specific operator script, not project-wide Firebase CLI (forbidden `firebase deploy` / `--only firestore:rules`).
4. Verify actual Rules API release (503 may have applied despite error); wait ~4 minutes before scoped smoke tests. Test real role mappings on staging; keep all auth/Firestore and guest signing flows within approved environment. Do not publish without owner approval.
5. On legitimate MIG signer outage, restore the exact snapshotted **named MIG DB rules release** using the documented operator rollback, verify live release and smoke results; do not reinstate project-wide admin privilege as a shortcut. Any IAM/Functions rollout separately requires owner permission.

**Blocking sign-off**: No confirmation of legacy signing account mappings, integrated dependency merge/QA, Stage UAT or approved release. **PR is Draft and remains unmerged.**
