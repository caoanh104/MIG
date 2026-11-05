# GĐ1 takeover security (#58 over #47)
Owner reassigned stalled Cursor work on 05/11/2026. Original #47 branch preserved.
RED 41945210471 at 21a83780: Rules 2/8, callables 3/11; 14 wrong ALLOW total.
Fix binds approval id/source/kind/module/entity/target/group to the revision's server
ticket, checks current lifecycle/register/configured approver, prevents client writes
to controlled tickets, invalidates pending approval on recall, and uses persisted
profile roles for document decisions/file grants. UID CUSTOMER/LOCKED never falls
through email. Transactional writes reread the actor in the transaction. File grant
reauthorizes the refreshed profile before issuing short claims.

Rules protections add 0 get/exists (only local maps/namespace checks). Existing #47
document blocks remain <=5 per PR47 call graph, below seven; approval rules retain
their existing read path. This does not certify unrelated legacy rule paths.
Functions Admin SDK reads are not Firestore Security Rules lookup calls.

UAT still required: author/controller/approver per MIG/MVN/MSG, canonical approve/
reject, recall pending trial, future activation, file grant/read, stale role, bad
routing and full UI. Existing domain/rules/Functions regression runs in CI.
The new security workflow runs on a stacked PR, so it does not rely on main-only CI.

Rollout NOT executed. Owner approves #58 into #47 then feature merge separately,
and separately approves Functions, named MIG Rules, IAM/SA and seed/publish.
Reconcile current main and other open patches before release and rerun integration.
Use codebase mig and named function list only; Rules API operator release only named
DB ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156 and bucket
mig-enterprise-support. Never shared Firebase CLI rules deploy or (default) DB.
Snapshot function artifacts and Rules release/ruleset/source before approved change;
operator restores the previous MIG-only artifacts/releases on regression. Wait about
four minutes before approved smoke, inspect release on 503 before retry.
No Production data access, seed, IAM, merge or deployment occurred in this work.
