# MIG — strict Firestore Rules evaluator QA for commercial privileged writes (05/11/2026)

**Tracking:** Issue [#49](https://github.com/caoanh104/MIG/issues/49); independent claim [#48 comment 6662947364](https://github.com/caoanh104/MIG/issues/48#issuecomment-6662947364); Draft [#78](https://github.com/caoanh104/MIG/pull/78) stacked on Draft [#77](https://github.com/caoanh104/MIG/pull/77). **No merge, deploy, IAM, Production rules/data/seed, or shared Firebase project changes.**

## Evidence: prior PASS was not a clean Rules decision

At [#77 HEAD b95c61297, CI #42047509315](https://github.com/caoanh104/MIG/actions/runs/42047509315), 70/70 *client SDK outcomes* matched expected ALLOW/DENY and full regression was green. Yet the dedicated job log has repeated Firestore Emulator messages:
- `evaluation error at L1713 / L1720` (quote create/update);
- `evaluation error at L1737 / L1746` (contract create/update);
- `Unable to evaluate the expression as the maximum of 1000 expressions to evaluate has been reached` (contract update L1746).

An SDK `permission-denied` after a Rules evaluation exception must **not** be reported as a clean policy DENY: it can mask a legitimate user rejected by expression ceiling or a malformed predicate. This is a *reproducible synthetic Emulator finding*, not proof of Production exploitation.

## Test-first strict gate

The workflow `.github/workflows/mig-commercial-privileged-write-qa.yml` now scans the **actual captured Emulator log** `qa-cpw.log`, fails if either evaluator-error signature appears, and retains line-numbered `qa-cpw-evaluator-errors.txt` as artifact. It keeps the pre-existing direct 70-case positive/negative SDK test and existing regression job unchanged.

- [RED CI #42062328849](https://github.com/caoanh104/MIG/actions/runs/42062328849) on test-only SHA `4a732375`: 70/70 SDK decisions as expected, **strict Rules gate FAIL** on evaluator warnings; dedicated job failed, dependent regression skipped. This is intentional *diagnostic RED*, not a successful security repair.
- A narrow preflight guard attempt `ffaa40f5` ([RED #42062550184](https://github.com/caoanh104/MIG/actions/runs/42062550184)) and a verified-actor/contract-lock refactor attempt `ea8f97fd` ([RED #42062853696](https://github.com/caoanh104/MIG/actions/runs/42062853696)) both retained **70/70 SDK matches but evaluator warnings remained**. Neither attempt constitutes a fix.
- **Both experimental behavior changes were reverted** via commit `cf21148c`; `firestore.rules` returned to the exact #77 blob `98642c0ec7bdf59315ad7a634cf6d48ceb7af8f4`. Draft #78 delivers only the strict CI diagnostic gate and this report; does not claim policy changes.

## Blocker for release / next independent test

1. Correlate each direct-SDK case with evaluation diagnostics in an isolated emulator run and capture detailed `firestore-debug.log` where available. Separate expected policy denial from expression ceiling and invalid resource-field dereference.
2. Isolate create/update semantics for `erp_quotes`/`erp_contracts`: `commercialQuoteContractWrite`, `contractValueLocked`, and guest Party A proof. Minimize pure checks without relaxing boundaries (verified ACTIVE STAFF, canonical UID/email, entity, persisted signing/cash).
3. Re-run the strict gate until **70/70 correct decisions AND zero evaluator errors AND zero 1000-expression failures** at the SAME HEAD; only then run full regression and request independent review.
4. Preserve the uncached `get()/exists() <=7` constraint, including email-linked legacy and entity-transfer paths, and preserve approved customer signing behavior.

**Lookup delta from Draft #78: 0** (no Rules behavior change). This does **not** establish that every existing composite Rules path stays ≤7. No changes to frontend, Functions, Storage, IAM or data.

## Safe rollback

This is diagnostic-only; no Production changes to roll back. Close the Draft PR or revert the CI step after an explicitly approved replacement diagnostic. If a future **separately approved** MIG named Firestore Rules release causes regression, the operator alone must restore the recorded previous **MIG named DB** release using its scoped Rules API rollback script; never run unscoped Firebase CLI deploy, and verify live release ID/propagation before smoke test. No rule deployment performed here.
