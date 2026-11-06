# MIG P0 — foreign shared-Auth administrator can create MIG superadmin profile

**Ngày:** 05/11/2026. **Draft PR #65** (depends on #64 → #63 → #61 → #50). **Main snapshot** `497eb9fc`.  
**Phạm vi:** Firestore security Rules của `erp_users` và `erp_user_by_email`, đường client CREATE/UPDATE/DELETE. Không điều chỉnh Firebase Auth/Functions/IAM; không đụng PR #59 Auth-callables và #52 self-cash lock. Chưa merge/deploy/seed/Production.

## 1. Why this is P0 — verified chain, not just speculative

Firebase Auth dự án GCP **dùng chung nhiều ứng dụng**. Global `isAdmin()` trong `firestore.rules` tin token admin app khác nếu chưa có `erp_users/{auth.uid}` MIG; cũng có fallback `admins/{uid}` (legacy).

PR #63 và #64 đã chặn tài khoản không có canonical UID trên Finance/Kho/Payments và cấu hình `erp_departments`/`erp_roles`, nhưng hai nguồn tạo/ánh xạ nhân viên vẫn dùng `isAdmin()` trên WRITE. Nếu một foreign-app admin tạo được hồ sơ `erp_users/{auth.uid}` có role `SUPREME_ADMIN` và email khớp token, token đó từ chỗ không có canonical MIG UID có thể ngay lập tức vượt guard `subsystemCanonicalAdmin()`.

**Bằng chứng 2 bước trên Firestore Emulator:** 
- [RED CI #41971252535](https://github.com/caoanh104/MIG/actions/runs/41971252535), test-only HEAD `71a95c3e`: `UD-001` foreign Auth admin CREATE chính profile MIG superadmin — **ALLOW sai**;
- `UD-002` cùng identity vừa tạo profile UPDATE quyền `erp_departments` đã được PR #64 bảo vệ — **ALLOW sai**.
- Bộ 34 probe: **15 PASS, 19 FAIL (đều wrong-ALLOW), 0 ERROR**. Lỗi trải rộng foreign shared claims, legacy `admins`, CUSTOMER, email mismatch, email unverified, index WRITE. 6 hành động của canonical admin và hành vi chỉnh hồ sơ cá nhân an toàn là positive controls.
- Đây là bằng chứng mã nguồn/Emulator với identities nhân tạo, **không phải bằng chứng có tấn công hoặc tài khoản giả trên Production**.

## 2. Narrow patch and reasoning

Thay đúng **6 điều kiện WRITE** trong 2 collection bằng guard `subsystemCanonicalAdmin()` sẵn có từ #63:

| Collection | Client methods | Before | After |
| --- | --- | --- | --- |
| `erp_users` | CREATE, UPDATE (admin branch), DELETE | `isAdmin()` | `subsystemCanonicalAdmin()` |
| `erp_user_by_email` | CREATE/UPDATE, DELETE | `isAdmin()` | `subsystemCanonicalAdmin()` |

`erp_users` UPDATE giữ `isSelfUserProfileUpdate(docId)` với locked privileged fields; đường `clearsOwnMustChangePassword` cũng giữ nguyên. Email index validation vẫn phải tồn tại target profile và email đúng. Không thay rule nào khác hoặc global `isAdmin()`, tránh va chạm GĐ1/Payroll/Auth workstreams. Admin SDK callables vẫn bypass Firestore security Rules như trước, do đó **cần kiểm soát server độc lập** (PR #59).

**Giới hạn:** Có thể tồn tại hồ sơ MIG admin đã được tạo sai từ trước; guard mới không phân biệt lịch sử tạo nếu canonical profile nhìn như admin hợp lệ. Bắt buộc audit list UID/creator/source của canonical SUPREME_ADMIN profiles bằng operator được owner duyệt trước release, tuyệt đối không tự xóa/sửa data. Các đường READ như `erp_users` GET/LIST và `erp_user_by_email` GET/LIST vẫn có nhánh global admin — **không được tuyên bố đã cách ly hoàn toàn shared Auth**. Lát READ cần issue/PR riêng với query/UI compatibility.

## 3. Firestore Rules get()/exists() upper budget — count uncached

| Access path | Canonical UID admin auth | Target email index validation | Total upper bound |
| --- | ---: | ---: | ---: |
| `erp_users` privileged CREATE/UPDATE/DELETE, canonical MIG admin | 1 exists + 1 get = 2 | 0 | **2** |
| `erp_users` non-admin self-safe UPDATE | 0 (tokenAdmin short-circuit) | 0 | **0** |
| `erp_users` foreign token with no UID profile | 1 exists = 1 | 0 | **1** |
| `erp_users` demoted / CUSTOMER / bad email | 1 exists + 1 get = 2 | 0 | **2** |
| `erp_user_by_email` CREATE/UPDATE, canonical admin and valid target | 1 exists + 1 get = 2 | 1 exists + 2 get = 3 | **5** |
| `erp_user_by_email` DELETE, canonical admin | 2 | 0 | **2** |
| `erp_user_by_email` foreign/legacy unqualified admin | ≤2 | target checks not reached | **≤2** |

Never assume the two target-profile GETs are cached; each counted as a lookup. **Maximum newly affected path: 5 ≤7** (hard Firestore Rules limit 10). UI self-update checks use existing fields; no new fetch. READ paths outside this slice **not included** in this budget claim.

## 4. Verification plan and gates

- `docs/qa/tests/mig-user-directory-shared-auth.test.ts`: **34 synthetic direct SDK Emulator probes**; separate JSON and log artifact in GitHub Actions.
- Dedicated workflow `mig-user-directory-shared-auth.yml`: Bun frozen packages, TypeScript check, Firestore Emulator. RED must be preserved with run SHA and 19 wrong-ALLOW results. GREEN must report exactly per-HEAD pass/fail/error — do not transform permission error into PASS unless expected DENY.
- Full Continuous QA: frontend/Functions builds, other Firestore/Storage Emulator Rules + named DB grant regressions; compatibility specifically with #64 (30), #63 (23), #61 (14), #50 (80), #52 and #59 after stack reconciliation.
- Staging UAT: canonical MIG admin create/update/delete user, email-linked legacy profile index, self-update allowed nonprivileged fields, self cash grant blocked, locked/deleted token revoked and user logged out, cross-entity, CUSTOMER portal separation. Need test existing real account mappings without copying private data to GitHub.
- Owner gate: no merge until all dependent Draft PRs reconciled and approved; no claim that isolated CI alone proves full system security.

## 5. Deploy and rollback — ONLY PROPOSED

1. Owner approves PR stack and effects of requiring canonical MIG UID for admin mutation; verifies admin roster, legacy email-linked profiles, existing Auth callable grants, and stale token handling. Confirm named MIG DB and ruleset snapshot/release ID using authorized operator, **not** the shared `(default)`.
2. When and only when owner explicitly authorizes, operator exports current release/ruleset (for rollback); applies MIG Firestore Rules to **named MIG database only** via controlled Rules API operator script documented in Issue #48. Never run `firebase deploy --only firestore:rules` / blanket deploy; do not touch shared project IAM.
3. Check Rules API release currently live (503 may mean applied), wait ~4 minutes after a permitted deployment, validate canonical admin/foreign-Auth negative probes and end-user CRUD in staging before publishing any app.
4. If legitimate MIG admin becomes blocked, restore exactly the snapshotted **named MIG DB release** through operator rollback, record evidence and review missing canonical profile mappings; **do not** grant global token privileges to patch through an incident. No Production writes or rollbacks were performed in this PR.

**Release safety:** reject any test that unexpectedly ALLOWs a foreign token; stop if lookup >7, CI has ERROR, or active canonical MIG admin profile mapping cannot be verified.
