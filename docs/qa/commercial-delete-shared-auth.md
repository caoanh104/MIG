# MIG P0 — Shared Firebase Auth admin: DELETE trái quyền với hồ sơ thương mại

**Ngày:** 05/11/2026. **Trạng thái:** DRAFT, chưa merge, chưa deploy; synthetic Firebase Emulator.
**Điều phối:** #48 (claim 6654071017), #49, PR #70. **Base:** #68 → #67 → #66 → #65 → #64 → #63 → #61 → #50 (không thể merge vào main riêng).
**Phạm vi chính xác:** chỉ thao tác **DELETE** trên `erp_quotes`, `erp_contracts`, `erp_payment_requests`, `erp_approvals`. Không đổi GET/LIST/CREATE/UPDATE, Functions, Storage, Auth, UI, IAM. Không thay global `isAdmin()`.

## 1. Tái hiện RED có bằng chứng

Baseline commit thử nghiệm **chưa vá** `dba8ba233c8b8a28fcf760ce3e965a22aa652712`; GitHub Actions [RED #42000051819](https://github.com/caoanh104/MIG/actions/runs/42000051819) đã được đọc log: **44 direct SDK probes = 16 PASS / 28 FAIL wrong-ALLOW / 0 ERROR**.

Đã tái hiện sai quyền trên **cả bốn** collection: token `admin:true` hoặc `role:SUPREME_ADMIN` từ ứng dụng khác trong Firebase Auth chung **không có hồ sơ `erp_users/{uid}` MIG**; UID có registry `admins/{uid}` ngoài MIG; token admin kèm hồ sơ cũ *email-linked* không phải UID canonical; email trong hồ sơ không trùng email đã xác minh; `accountKind=CUSTOMER` còn role admin; token email chưa verified. Đặc biệt, `isAdmin()` không yêu cầu canonical MIG UID hoặc email match khi thiếu hồ sơ UID.

Bốn positive controls cho admin MIG canonical UID, ACTIVE STAFF, email verified/matching được ALLOW; LOCKED/demoted/ordinary staff DELETE bị chặn như mong đợi. Thất bại `FAIL` là SDK trả **ALLOW sai**, không phải Firebase Rules evaluation ERROR.

Điều này xác nhận lỗ hổng **trong mã Rules đang xem xét / Emulator**; **không xác minh Production rules có bản này hoặc từng có khai thác thật**.

## 2. Bản vá tối thiểu

Thay **chính xác bốn guard DELETE**:
- `erp_quotes/{docId}`: `isAdmin()` → `subsystemCanonicalAdmin()`
- `erp_contracts/{docId}`: như trên
- `erp_payment_requests/{docId}`: như trên
- `erp_approvals/{docId}`: như trên

`subsystemCanonicalAdmin()` đã được kiểm thử từ #63: require verified Auth email, admin/role token; persisted UID `erp_users/{auth.uid}` **ACTIVE STAFF**, `role=SUPREME_ADMIN`, email persisted đúng email token. Legacy `admins/{uid}` không phải quyền MIG. Không có quyền tự cấp qua hồ sơ EMAIL-only.

**Ghi chú nghiệp vụ:** Điều này giữ nguyên quyền **admin MIG hợp lệ có thể DELETE** các hồ sơ, kể cả khi đã ký/phê duyệt, đúng policy cũ. Rủi ro dữ liệu/hủy chứng từ chưa được giải quyết: owner cần quyết định có cấm xóa cứng sau ký/ban hành, thay bằng hủy mềm + lưu audit/retention hay không. Không tự đổi semantic trong hotfix shared-auth.

## 3. Đếm lookup budget không dựa cache

Bốn DELETE rules mới chỉ gọi `subsystemCanonicalAdmin()`:

| Nhánh kiểm quyền | `exists` UID | `get` UID | Tổng tối đa |
|---|---:|---:|---:|
| Không có admin/role token | 0 | 0 | 0 |
| Claim admin giả, thiếu MIG UID | 1 | 0 | 1 |
| UID tồn tại, LOCKED/CUSTOMER/email mismatch/unverified | 0–1 | 0–1 | 0–2 |
| UID MIG admin đúng quyền | 1 | 1 | **2** |

**Worst-case 2 `get()/exists()` mỗi DELETE ≤7** theo cú pháp trên nhánh thay; không dựa bộ nhớ cache. Firebase Admin SDK không tham gia. Các GET/LIST/CREATE/UPDATE hoặc các collection khác **không nằm trong nhận xét**.

## 4. Bộ kiểm thử tự động

`docs/qa/tests/mig-commercial-delete-shared-auth.test.ts`: **11 actor scenarios × 4 collections = 44 direct Firestore SDK DELETE**. Mỗi probe có một document đã được tạo riêng qua `withSecurityRulesDisabled` trong Emulator. `ALLOW`, `DENY`, `ERROR` được phân biệt; `ERROR` **không được coi là DENY**.

Dedicated workflow `.github/workflows/mig-commercial-delete-shared-auth.yml`:
1. Bun frozen deps, Java 21, Node 24.
2. Firebase Firestore Emulator **project `demo-mig-rules`**, lưu logs và JSON artifact.
3. Khi dedicated PASS mới chạy full regression: `bun run lint`, `bun run build`, `npm --prefix functions run build`, `bun run test:rules` (Firestore + Storage), `bun run test:grant` (Auth/named Firestore/Functions).
4. CI PASS chỉ được báo khi logs đúng **HEAD cuối**.

**RED trước sửa:** CI #42000051819, 28 wrong-ALLOW / 0 ERROR.
**GREEN cuối:** Chờ xác minh HEAD và CI thực tế; không ghi số PASS dự kiến thành số thực.

## 5. Điều kiện release / rollback (chưa thực hiện)

- Cần owner duyệt **merge và deploy riêng**, đối soát canonical MIG SUPREME_ADMIN UID/email verified và tài khoản legacy (không tự nhận dạng admin bằng email hay seed Production).
- Rà đồng thời #52/#56/#57/#58/#59/#62/#69 và chuỗi Gap3 #50–#68; chạy integrated Firestore/Storage/Auth/Functions Emulators với tất cả HEAD đã pin, kiểm lookup <=7 khi ghép rules. Nhánh #70 stacked **không thể merge trực tiếp main**.
- Kiểm thử staging với admin MIG thật và vai trò Sales/Kho/Finance, đa pháp nhân MIG/MVN/MSG; test soft-delete/retention nếu owner duyệt chính sách mới. Bộ 44 probe **không tương đương UAT 125 case**.
- Trước phát hành, operator được ủy quyền lưu snapshot Ruleset đang live của **named MIG Firestore DB**, xác thực DB ID và version, thay đổi bằng Rules API scoped đến đúng MIG DB, không dùng `firebase deploy` trần / `--only firestore:rules` vì project Firebase dùng chung. Không động `(default)` DB hoặc bucket của ứng dụng khác.
- Smoke tests sau Rules API deploy theo hướng dẫn #48; nếu API trả 503 cần đọc lại release hiện hành **trước khi retry**. Không chạy deploy trong PR/CI.
- Rollback khi lỗi: theo operator script đã phê duyệt, dùng Rules API gắn **bản release snapshot cũ chỉ vào MIG named DB**; ghi nhận release ID, kiểm trước/sau, không vô hiệu hóa guard bằng cách sửa main hoặc dùng shared Firebase CLI. Kiểm lại truy cập khi Rules propagation hoàn tất.
- Không đưa secret, tài khoản thực, chứng từ thật, IAM binding hoặc lệnh seed Production vào log/PR.

**Chưa claim:** tất cả global `isAdmin()` DELETE khác trong CRM/MES, danh mục khách, hợp đồng phụ lục, NCR, ECN; còn cần chia lát QA không trùng. Đặc biệt phê duyệt đã ký cần rà quy trình nghiệp vụ, không chỉ shared Auth.
