# MIG Gap3 — QA độc lập: tách quyền admin Firebase Auth dùng chung khỏi quyền MIG

**Ngày:** 05/11/2026, Draft #63 stacked trên #61 → #50.  
**Tác động:** chỉ `erp_finance_entries`, `erp_inventory`, `erp_payments`.  
**Trạng thái:** bản vá/chứng cứ Firebase Emulator; **chưa merge, deploy, seed, IAM hoặc ghi Production**.

## 1. Sự cố được tái hiện (RED)

Firebase project `leafy-summer-428518-c1` chia sẻ Auth giữa nhiều ứng dụng. `isAdmin()` trong `firestore.rules` có thể công nhận Auth `admin=true` / `role=SUPREME_ADMIN` khi **không có** `erp_users/{uid}` trong named MIG database, vì `adminClaimMatchesProfile()` trả true với `!hit`. Ngoài ra nhánh `admins/{uid}` mở quyền admin với account không có persisted MIG staff profile.

Trong [Run RED #41958058660](https://github.com/caoanh104/MIG/actions/runs/41958058660) của Draft #63 @`98f3618f`:
- **23 synthetic direct-SDK tests:** **7 PASS, 16 FAIL, 0 ERROR**.
- Cả **16/16 negative probes** cho foreign-app admin UID hoặc entry trong legacy `admins` được **ALLOW trái mong muốn**: GET/LIST/CREATE/UPDATE/DELETE trên Finance, Inventory, Payments.
- **7/7 controls** đúng trước bản vá: demoted staff denied, canonical MIG UID admin, Finance, Kho, HR hợp lệ.
- Bộ hồi quy **80/80 Gap3 + 14/14 CUSTOMER** vẫn PASS trong same RED run — do trước đây không có adversarial case này.

Đây là **lỗi authorization trên Rules nguồn nhánh #50/#61** được tái hiện bằng Firebase Emulator với Auth test contexts và fixtures giả, **không có bằng chứng đã xảy ra ở Production**.

## 2. Sửa hẹp (không đổi quyền toàn hệ thống)

Thêm `subsystemCanonicalAdmin()`:
- Chỉ nhận admin khi token có admin/role privileged, email verified, **tồn tại `erp_users/{auth.uid}`** canonical, đang ACTIVE và không phải CUSTOMER.
- Hồ sơ phải có role **SUPREME_ADMIN** hiện hành và email trùng email xác minh từ Auth.
- Không có UID profile → không được coi là MIG admin dù token project-wide admin hoặc `admins/{uid}` có entry.
- Người không đạt điều kiện có thể dùng quyền STAFF thông thường nếu có hồ sơ hợp lệ và grant tương ứng; không tự được nâng thành admin.
- Thay `isAdmin()` bằng helper riêng tại 7 path read/write và 3 `allow delete` của **3 collection Gap3**, không thay helper `isAdmin()` toàn cục, không sửa các collection/Functions/Storage khác.
- Sửa **duy nhất** positive fixture admin trong bộ Gap3 cũ để mô tả đúng một admin MIG có profile UID. Không nới expected để hợp thức hóa sự cố.

**Giới hạn chính sách:** Quản trị viên cũ chỉ có `admins/{uid}` hoặc token admin mà **chưa có** hồ sơ UID verified sẽ mất admin access ở ba collection này. Đây là hành vi **fail closed có chủ ý**, phải đối soát legacy MIG admin với owner tại Staging trước khi phát hành; không auto-migrate theo email. Admin token app khác có thể vẫn vượt được những collection **ngoài ba collection này** vì global helper không đổi; audit toàn cục cần một PR riêng.

## 3. Lookup budget — đếm `get()/exists()` không trông cache

| Nhánh và thao tác | Canonical admin UID | Actor UID | Email index + linked profile | Department ACL | Tổng tối đa |
| --- | ---: | ---: | ---: | ---: | ---: |
| Canonical MIG admin GET/LIST/CREATE/UPDATE/DELETE | exists+get=2 | 0 | 0 | 0 | **2** |
| STAFF thường, GET/LIST có grant theo phòng | 0 | exists+get=2 | 0 | get=1 | **3** |
| STAFF thường, WRITE Finance/Kho/Payment | 0 | exists+get=2 | 0 | 0 | **2** |
| Legacy email-linked **không** có admin token, GET/LIST | 0 | exists UID=1 | exists+get email index=2; get index+profile=2 | get=1 | **6** |
| Legacy email-linked **có token admin ngoại lai**, GET/LIST (deny/bình thường) | exists UID admin=1 | exists UID actor=1 | 4 | get=1 | **7** |
| Legacy email-linked có token admin ngoại lai, WRITE | 1 | 1 | 4 | 0 | **6** |
| Token admin của UID đã hạ xuống STAFF, GET/LIST | exists+get UID admin=2 | exists+get UID actor=2 | 0 | get=1 | **5** |
| Token admin thiếu UID profile và email index | exists UID admin=1 | exists UID actor=1 | exists email index=1 | 0 | **3** |
| Foreign app có `admins/{uid}` nhưng không token admin | 0 | exists UID=1 | exists email index=1 | 0 | **2** |

Các kiểm tra `status`, `accountKind`, `role`, `email` là biểu thức trên profile đã nạp, tăng **0** get/exists. Mỗi request chỉ đi qua **một** trong các helper của collection tương ứng. Trần theo thiết kế **7 ≤7/10**, song phải chạy emulator + xem expression ceiling; không suy từ test qua Production.

## 4. Kịch bản và chứng cứ

- [23 probes SA-001..023](../qa/tests/mig-gap3-shared-auth-admin.test.ts): 17 DENY + 6 ALLOW trên SDK thật với Auth Emulator context; bắt distinct `ERROR` thay vì coi ERROR là DENY.
- [CI workflow riêng](../../.github/workflows/mig-gap3-shared-auth-qa.yml): chạy 23 probes và phát lại **80** Gap3 + **14** CUSTOMER; lưu JSON/log artifact.
- [Draft #63](https://github.com/caoanh104/MIG/pull/63), phụ thuộc [#61](https://github.com/caoanh104/MIG/pull/61) và [#50](https://github.com/caoanh104/MIG/pull/50).

Sau khi GREEN đúng HEAD: ghi link run, xác nhận **23/23, 80/80, 14/14** và Continuous QA (nếu chạy). Không dùng số liệu RED làm PASS.

## 5. Deploy/release/rollback CHỈ KHI OWNER PHÊ DUYỆT

1. Xác minh semantic admin và các hồ sơ hiện có trên MIG **named database**: UID, trạng thái, email verified, vai trò, accountKind, kiểm danh sách `admins/{uid}` legacy và 9 `erp_departments/dept-perm-*` bằng quy trình được owner duyệt. **Không** truy cập Production trong PR này.
2. Ghép #50 + #61 + #63 với PR #52/#56/#57/#58/#59 theo thứ tự đã review, chạy Firestore/Storage/Functions Emulator regression và positive/negative migration scenarios; chưa coi CI stacked là tích hợp hệ thống.
3. Owner phê duyệt độc lập **merge**, **rules release**, **IAM/deploy** nếu cần. Rules chỉ qua operator Rules API riêng MIG **named DB** `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`; snapshot ID rules release hiện tại và trước đó.
4. **Cấm** `firebase deploy --only firestore:rules`, `firebase deploy` trần, ghi `(default)` hoặc rules của app khác trên project chung. Không sửa IAM tự động.
5. Sau release được duyệt, chờ ~4 phút kiểm live release ID rồi smoke ở account chuyên dụng MIG admin / linked legacy / customer / other-app admin, thực hiện UAT riêng từng pháp nhân.
6. Rollback có kiểm soát: operator phải có release cũ được snapshot và thao tác trên **named MIG DB** bằng Rules API, **không** deploy Rules CLI chung. Sau rollback audit risk tái mở; không rollback bằng cách nới IAM/seed đặc quyền.

## 6. Blocker owner

- Xác nhận **chỉ canonical erp_users/{auth.uid}** với vai trò hiện hành được phép quản trị ba collection này (đề xuất YES). Tài khoản legacy chỉ có `admins/{uid}` cần danh sách đối soát/migration có phê duyệt.
- Quyền admin ở các collection khác vẫn có thể nhận project-wide Auth claim; cần lập kế hoạch audit toàn bộ (không sửa lan rộng trong PR này).
- Kiểm tra trên Staging và nghiệm thu ít nhất một tài khoản quyền thật mỗi vai trò/pháp nhân trước khi hợp nhất và đưa live.
