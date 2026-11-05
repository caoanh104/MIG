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

## 06/11: ruleCoverage và đối chiếu theo ca (diagnostic-only)

Đã bổ sung `scripts/qa/cpw-rule-coverage.mjs` cho workflow của Draft #78. Runner chỉ chạy trong `firebase emulators:exec --only firestore --project demo-mig-rules`; script từ chối `GCLOUD_PROJECT` không phải demo và `FIRESTORE_EMULATOR_HOST` khác loopback:8080. Nó gọi 70 ca SDK hiện hữu và, **trước khi Emulator dừng**, tải hai báo cáo `ruleCoverage` (JSON/HTML) qua endpoint localhost chính thức của Emulator. Sau đó CI đối chiếu dòng `evaluation error` / `maximum of 1000 expressions` với **ca SDK tiếp theo gần nhất**, ghi `qa-cpw-evaluator-summary.json`, và lưu `firestore-debug.log` nếu tồn tại.

**Lưu ý:** liên hệ ca theo thứ tự ghi log chỉ là gợi ý chẩn đoán (SDK/Emulator có thể buffer bất đồng bộ), không phải bằng chứng tuyệt đối. Dùng raw log và RuleCoverage expression trace làm nguồn chính. Nếu API coverage không trả dữ liệu, CI nêu `MIG_CPW_COVERAGE_UNAVAILABLE`; không được suy ra Rules đã đạt. Strict gate trước đây vẫn FAIL nếu có bất kỳ Rules evaluator error nào, bất kể SDK trả DENY như kỳ vọng. Không đổi `firestore.rules`, thiết kế quyền, seed/fixture hay ngân sách lookup (delta = **0**).

**Bước tiếp theo khi CI có artifact:** (1) kiểm báo cáo coverage ở expression path có lỗi cho từng lớp actors; (2) phân biệt dereference/null/missing document và trần 1.000 biểu thức; (3) chỉ thử sửa cực nhỏ sau khi cô lập predicate; (4) chạy lại đúng 70 ca và full regression khi strict gate thật sự GREEN. Chưa xem đây là bản vá bảo mật và chưa có điều kiện phát hành. Rollback phần chẩn đoán là revert workflow + script trên branch riêng sau review; tuyệt đối không tác động MIG Production rules.

## 06/11 ~01:15 ICT — isolated denied/allowed probes: evaluator failure reproduced deterministically

Root-cause investigation **NOT a Rules fix**. After inspecting the full 70-case CI artifact from [run #42074262633](https://github.com/caoanh104/MIG/actions/runs/42074262633), tried auth/resource preflight split on isolated #78 branch only. At [RED CI #42083229598](https://github.com/caoanh104/MIG/actions/runs/42083229598), the attempt still yielded **41 evaluator error lines / 23 expression-limit lines**, despite 70/70 expected SDK results; it was **reverted** (commit `64379cd292fdc4db2190cb9b909055ebbcc65cec`) to identical #77 Rules blob `98642c0e...`. Do not describe that experiment as a repair.

Added optional **`MIG_CPW_ONLY_CASE=cpw-NNN`** to `docs/qa/tests/mig-commercial-privileged-write.test.ts` (default still all 70 unchanged) and an independent `isolate-denied-allow` GitHub Actions job that starts a **fresh `demo-mig-rules` Firestore Emulator for each request**. This avoids heuristic association between stderr lines and buffered SDK output. Evidence: [RED CI #42084026433](https://github.com/caoanh104/MIG/actions/runs/42084026433), [individual logs artifact](https://github.com/caoanh104/MIG/actions/runs/42084026433/artifacts/13441822994).

| Synthetic individual case | Expected / SDK outcome | Evaluator stderr in isolated fresh Emulator | Interpretation |
|---|---|---|---|
| `cpw-001` stale Sales, quote CREATE with Party B seal | DENY / DENY | **YES**: Rules evaluation error at quote CREATE and UPDATE guards | SDK denial **not** a clean authorization decision |
| `cpw-003` persisted authorized signer, quote CREATE | ALLOW / ALLOW | **0** | Positive control clean |
| `cpw-030` stale Sales, contract UPDATE with Party B seal | DENY / DENY | **YES**: maximum 1,000 expressions at contract UPDATE | Deterministic expression-budget blocker |
| `cpw-032` persisted authorized signer, contract UPDATE | ALLOW / ALLOW | **0** | Positive control clean |

The original **70/70** SDK decisions continue to pass, but the strict evaluator gate reports **41 error lines, including 20 expression-ceiling lines** at exactly this tested Rules blob; subsequent regression was skipped. Individual probes establish two concrete failing requests (not simply a count of log lines). An evaluator failure resulting in `permission-denied` cannot certify an intended deny. The isolated QA job is deliberately RED: `problemSignals=2`. These results concern **synthetic Emulator data only**.

**Next action / acceptance:** optimize the negative-authorization predicate(s) without authorizing stale token holders. Establish **0 evaluator errors and 0 expression ceiling** on both isolated negative cases AND all 70 cases at one Rules SHA; preserve every positive result, run the frozen full regression at the same final HEAD, and manually account for uncached `get()/exists() <=7`. A green SDK summary by itself does not unblock release. This diagnostic delta makes **0 additional Rules lookups**; rollback is to drop the new optional test filter and isolated CI job. No main/Production/IAM/rules release touched.



## 06/11 ~01:4x ICT — three separate minimal optimizations rejected by strict Emulator evidence

**Outcome: still blocked; NO Rules fix retained.** Independently downloaded [run #42084026433 diagnostic artifact](https://github.com/caoanh104/MIG/actions/runs/42084026433/artifacts/13441947729) and inspected its raw Emulator stderr, JSON RuleCoverage and `firestore-debug.log`. RuleCoverage reports ambiguous `undefined` values for both unevaluated/failed expressions: these aggregated counts alone cannot prove an authorization predicate's root cause. The isolated request logs remain the trustworthy reproduction.

New, strictly scoped Rule changes on **our own Draft #78** (not on other agents' branches), each tested with the existing 70 direct-SDK probes, RuleCoverage and strict stderr gate:

| Experimental commit | Hypothesis | GitHub Actions evidence | Decision |
|---|---|---|---|
| [`9f6f86d`](https://github.com/caoanh104/MIG/commit/9f6f86da8d8175e83bb1b72f259f6adea7b23dcb) | Evaluate `signatureOk/paymentOk` before costly entity/contract checks in `commercialQuoteContractWrite` | [#42086313362](https://github.com/caoanh104/MIG/actions/runs/42086313362): 70/70 SDK but **41 evaluator-error lines, 20 expression-limit lines**, strict FAIL | Rejected |
| [`b5db50b`](https://github.com/caoanh104/MIG/commit/b5db50bf344f0b1c4de9e2260ec37b40a56dd4c3) | Drop logically redundant old-seal equality fallback after `diff().affectedKeys()` detects changed `partyBSignature` | [#42086626985](https://github.com/caoanh104/MIG/actions/runs/42086626985): 70/70 SDK but **41 evaluator-error lines, 20 expression-limit lines**, strict FAIL | Rejected |
| [`a79f1bb`](https://github.com/caoanh104/MIG/commit/a79f1bbe8ee1d39c36da0b60e535d1f2ef5f7e19) | Evaluate quote/contract UPDATE authorization before pure schema validators | [#42087064334](https://github.com/caoanh104/MIG/actions/runs/42087064334): 70/70 SDK but **41 evaluator-error lines, 20 expression-limit lines**, strict FAIL | Rejected |

All three experiments yielded the **same** aggregate strict error counts as the untouched baseline. These are **log-line counts**, not independent failing request counts. None is demonstrated to fix `cpw-001` or `cpw-030`. Do not report tests GREEN just because SDK decisions still match expectations. Full regression remains **SKIPPED** by the failed strict gate. The entire `firestore.rules` file was explicitly restored in [commit `2090dff`](https://github.com/caoanh104/MIG/commit/2090dff2eb020caf9610f9d0ee9a44517de622cd), with blob SHA exactly **`98642c0ec7bdf59315ad7a634cf6d48ceb7af8f4`** matching the #77 base.

**Next root-cause scope, not a claim of progress yet:** test the `resource == null` vs `resource != null` distinction on synthetic CREATE/UPDATE to see whether the same failed WRITE evaluates both rule actions; separately isolate `subsystemActor`, `sealProfile`, `commercialQuoteContractWrite` and `contractValueLocked` with targeted single-case Rules probes and direct evaluator stderr, retaining the 70-case fail-closed gate. When a minimal patch demonstrably removes both independent errors, rerun all 70 cases, all strict logs and full regression on the **same final commit** before owner review.

**Release gate unchanged:** unresolved P0 Rules evaluation errors including a 1,000-expression ceiling; full stacked compatibility and staging/owner approval outstanding. No production or shared Firebase services accessed. Rollback for the experiments is complete on the Draft branch itself; no production rollback exists or is warranted.

## 06/11 ~03:1x ICT — absent-resource check and lazy privileged scope: both falsified, fully reverted

Two **separate**, new synthetic Rules experiments on this Draft branch were tried against the exact 70-case suite and four fresh isolated emulators. Neither is a security fix; `firestore.rules` has been restored byte-for-byte to #77's blob `98642c0ec7bdf59315ad7a634cf6d48ceb7af8f4` by [revert commit ce95e23](https://github.com/caoanh104/MIG/commit/ce95e232e0127fe385965df75891a9a13fd6f49e).

| Tested hypothesis | Commit / actual GitHub Actions | Result |
|---|---|---|
| Explicit `resource == null` on CREATE and `resource != null` on UPDATE for quotes/contracts would prevent absent-document dereference | [58b03d0](https://github.com/caoanh104/MIG/commit/58b03d0a2522d3d178006a0225bed8d33bbb56c3), [CI #42101665945](https://github.com/caoanh104/MIG/actions/runs/42101665945) | 70/70 SDK decisions, **41 evaluator-error log lines**, **24 expression-cap lines**, strict **FAIL**; cpw-001 and cpw-030 both still fail evaluator, cpw-003/032 clean. Explicit existence guards were not a fix. |
| Split eager bound variables into `commercialQuoteContractWrite` (live signer/cash) and lazy `commercialQuoteContractScope` (entity/contract checks) to avoid evaluating scope on denied privileged writes | [478d851](https://github.com/caoanh104/MIG/commit/478d851556c8ab0684f66fdaa08d5ef7404b0be6), [CI #42102112496](https://github.com/caoanh104/MIG/actions/runs/42102112496) | 70/70 SDK decisions, **41 evaluator-error log lines**, **23 expression-cap lines**, strict **FAIL**; isolated cpw-001 and cpw-030 still evaluator ERROR, cpw-003/032 clean. Split not retained. |

Both tests ran only against `demo-mig-rules`. Dependent regression **SKIPPED** because the strict gate failed. This is a genuine new *negative diagnostic result*, not proof any rules path is safe. The counts are log **lines**, not unique failed requests. No extra `get()/exists()` remains in the final diff; **lookup delta 0**. No merge, production rules/data, IAM or deployment occurred.

**New debugging clue, not a diagnosis:** the emulator error for `cpw-001` (SDK `setDoc` on an absent quote) cites *both* CREATE and UPDATE rules. Firebase CLI has a public [reported emulator issue #6719](https://github.com/firebase/firebase-tools/issues/6719) on this CREATE/UPDATE evaluation behavior. This does **not** excuse the CREATE-path exception or contract UPDATE's independently reproduced 1000-expression exception, and is **not** a license to suppress the strict gate. [Firebase's documented hard limit is 1,000 evaluated expressions/request](https://firebase.google.com/docs/rules/rules-behavior).

**Next non-repetitive work:** avoid another blind reordering of the same predicates. Instrument *single-case ruleCoverage/debug* to distinguish the first failing subexpression and actual request operation, and compare equivalent `setDoc`/explicit update semantics in a **disposable emulator**. Separate CREATE and UPDATE rule-path hypotheses before attempting a policy-preserving change. Pass criteria remain exact-HEAD **zero evaluator errors + 70/70 correct SDK decisions + full regression**, manual uncached lookup budget <=7 and owner/staging gate.


## 06/11 ~04:3x ICT — non-releaseable predicate bisection; GitHub Actions infrastructure BLOCKER

After checking live coordination (#48/#49), Draft #50 Gap3 complete at PR/CI-evidence scope, #58 supersedes #47, and #59 supersedes #15, a **distinct diagnostic (not a repeated blind rule reorder)** was added to this own Draft #78 branch:
- `scripts/qa/cpw-predicate-bisect.mjs` creates **throwaway, deliberately incomplete Rules variants** by substituting **only** `commercialQuoteContractWrite` inside the ephemeral **CI working copy** of `firestore.rules`. The checked-in `firestore.rules` blob remains the exact #77 baseline; no real rules release.
- CI matrix independently isolates `cpw-001` (stale signer quote CREATE) and `cpw-030` (stale signer contract UPDATE), comparing `deny`, `identity`, `scope`, `signature`, `payment`, and `complete` controls. Variants deliberately omit checks and **MUST NEVER** be used for authorization testing, release, or deployment. Their ALLOW/DENY changes are expected; the only research target is presence of Firestore evaluator exceptions and expression-ceiling failures.
- The generator refuses execution unless `CI=true` and `GCLOUD_PROJECT=demo-mig-rules`, writes to disposable `firestore.rules` from `qa-cpw-baseline.rules` only. This is not security remediation. Complete ordinary direct SDK + strict evaluator gate and full regression remain mandatory for any release.

**CI infrastructure blocker actually observed:** [Actions run #42113475722](https://github.com/caoanh104/MIG/actions/runs/42113475722) for commit `417e2444` completed **FAILURE in ~7 seconds**; all 14 runnable jobs (including preexisting CI jobs and new diagnostic matrix) have `steps=[]` / `runner_id=0` / empty runner name. GitHub supplied **no runner and no job logs or artifacts** (verified from workflow jobs and artifacts APIs). Therefore **none of the new variant cases ran**, no evidence for their outcomes exists, and we cannot attribute this failure to Rules or to the probe script. Root cause of runner non-allocation is **not yet verified**; owner/repo administrator should check GitHub Actions billing/spending limit, runner availability and any account-level block. Once runners resume, rerun this HEAD or a subsequent approved diagnostic SHA; examine each actual job artifact before claiming progress.

**Status remains P0 BLOCKED: original synthetic cases still fail clean-evaluator criterion; existing previous HEAD yielded 70/70 SDK but evaluator errors, while this HEAD has NO runnable CI evidence.** No merge, Production, IAM, seed, deployed Rules or publish actions. Change can be rolled back by reverting the diagnostic workflow/script commits on Draft #78; no Production rollback is required.
