# Staff Auth takeover (#59 replaces unsafe #15)
Built from current main 7bf96720. Original Cursor branch preserved. Existing support/
order grants, accessSync, named DB and functions codebase mig retained.
RED 41946014980 at c4ac9cb2: 3/12 PASS, 9 FAIL; baseline Continuous QA passed.
New tests prove failures with real Auth/named Firestore/Functions Emulators, including
sign-in with the old and new passwords, not merely toggling a UI flag.

## Boundary
MIG ownership requires BOTH current Auth app=mig and migStaff=true, plus exact
erp_users/{authUid}, id=authUid, matching verified Auth email and non-CUSTOMER profile.
Email match alone never authorizes mutation. Callers use current Auth state and
persisted ACTIVE SUPREME_ADMIN plus current role, not request token admin alone.
Disabled/locked/deleted/pending-reset callers cannot administer accounts. Legacy
email-only profiles need an explicitly approved UID binding migration; never adopt
foreign users automatically. Target enable/reset may address a bound LOCKED UID,
but caller cannot self-enable. Other active admins are validated via exact binding
and current Auth records; fake/foreign/locked/reset-required profiles do not count.
Private Firestore lease serializes account mutations and reset completion so two
admins do not independently pass a last-admin check. No client access to lease/hash.

## Password completion
Create/reset records a salted scrypt digest of the synthetic/temporary credential
in erp_auth_security (default-deny client collection), protects persisted reset flag,
sets Auth claim, and revokes sessions. clearPasswordReset now REQUIRES newPassword,
requires and verifies the current temporary credential against its private digest (an old ID token alone is insufficient), validates strength and difference from temporary password, actually updates Auth
password, revokes old refresh tokens, then clears claim/profile flags and erases
digest. Empty requests cannot bypass it. No password/digest/token in audit or logs.
Client reauthenticates current credential and signs in again with new credential;
it does not clear a protected flag directly. Existing MustChangePasswordScreen is
reused; no second modal. The temporary credential remains one-time admin UI output.

Rules add only local checks (0 lookups) to existing active-profile/claim guards,
lock authPasswordResetRequired, and remove client-only mustChangePassword clearing.
Own-profile GET remains available for the rotation screen. Claim-only password gate
also blocks fresh reset tokens; persisted flag blocks tested stale-token paths.
Main upload callables additionally check current Auth reset flag before new grants.
Existing already-issued Storage grants are bounded by their current short TTL;
this work does not claim instant invalidation of old Storage ID tokens.
profileCanAccount uses one current actor (UID 2 / email-linked 3 existing order
actor reads), avoiding repeated linked lookups; other changed guards add 0 calls.

## Deployment NOT performed
Requires owner review of UID ownership migration, forced-reset policy and UAT.
Do not deploy old #15 firebase.json/index: it loses main grant/accessSync/config.
Use existing codebase mig, named DB only:
ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156.
New dedicated runtime identity mig-staff-auth is CODE ONLY, not created.
Owner must separately approve SA/IAM: Firebase Auth admin and datastore user scoped
to named MIG DB (not (default)); grant function caller roles only as required.
No IAM/API/project setting changes were performed or authorized by this PR.
Deploy only explicit functions:mig:manageStaffAccount and functions:mig:clearPasswordReset
from isolated Functions config after owner approval, plus owner-approved MIG Rules API
release, then publish validated UI. No shared Firebase CLI Rules deploy.
Snapshot function artifacts, named Rules release/ruleset/source and UI bundle.
Rollback restores prior MIG-only artifacts/rules/bundle; keep account reset flags/
private hashes and stop operations for reconciliation, do not mass-unlock or roll back
Auth passwords. Password mutations are not reversed by a code rollback.
Wait about four minutes for Rules propagation, inspect effective release on 503.
No Production read/write/seed/merge/deploy/IAM/publish occurred.

UAT: exact UID admin/staff per entity; foreign verified account refusal; forged email;
disabled/legacy LOCKED old token; self-enable; last admin; create->temporary sign-in->
server rotation->old password denied/new allowed; normal self-service password change;
UI all five admin actions; grants and named DB regression. Legacy mustChangePassword
flags without a server reset record require an authorized reset; no automatic adoption.
