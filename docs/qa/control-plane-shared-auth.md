# MIG P0 — độc lập QA control-plane: chống foreign-app admin sửa cấu hình phân quyền

**Ngày:** 05/11/2026. **PR #64** — Draft, stacked trên **#63 → #61 → #50**.  
**Chỉ kiểm thử trên Firebase Emulator** với project giả `demo-mig-rules`. Không áp dụng Rules API, không merge, không deploy/publish, không thay IAM hoặc đọc/ghi Production.

## 1. Tại sao ưu tiên P0

Ứng dụng MIG dùng Firebase project chung. Trong `firestore.rules` ở HEAD #63, hàm toàn cục `isAdmin()` còn chấp nhận `admin=true` / `role=SUPREME_ADMIN` trên token shared Auth **mà không cần** persisted `erp_users/{auth.uid}` MIG khi UID profile vắng. Nhánh `admins/{uid}` legacy cũng có thể thỏa mãn admin.

**Hai bộ dữ liệu cấu hình quyền chịu tác động trực tiếp:**

- `erp_departments/{id}`: trường `allowedSubsystems` của từng phòng ban là nguồn quyền phân hệ trong Gap3.
- `erp_roles/{id}`: định nghĩa vai trò dùng trong phân quyền/hiển thị ERP.

Ở cả hai, đường client **CREATE/UPDATE/DELETE** chỉ kiểm tra `isAdmin()`; vậy một admin thuộc ứng dụng ngoài MIG (trong cùng Firebase Auth) có thể sửa quyền phòng ban/vai trò. Đây là lỗ hổng đường quản trị (control-plane), không chỉ data-plane Finance/Kho/Thanh toán đã sửa giới hạn trong #63.

Không suy đoán có tài khoản ngoài MIG thực tế đã truy cập vào Production; bằng chứng dưới đây chỉ là mã nguồn + synthetic Firestore Emulator.

## 2. Bằng chứng TDD RED có thể tái tạo

Branch #64 ở commit `63093c312dbc7d5924f96d1c189b15755d627860` có **chỉ** test + CI, chưa vá Rules.  
[Actions RED #41963071852](https://github.com/caoanh104/MIG/actions/runs/41963071852): **12/30 PASS, 18/30 FAIL, 0 ERROR**. Mọi 18 trường hợp FAIL là `expected=DENY, actual=ALLOW`:

| Tình huống | Department | Role | Kết quả trước sửa |
| --- | ---: | ---: | --- |
| Auth admin ngoài MIG: CREATE/UPDATE/DELETE | 3 wrong ALLOW | 3 wrong ALLOW | 6 lỗi |
| UID legacy chỉ có `admins/{uid}`: CREATE/UPDATE/DELETE | 3 wrong ALLOW | 3 wrong ALLOW | 6 lỗi |
| Canonical UID nhưng sai email / CUSTOMER / email chưa xác minh: UPDATE | 3 wrong ALLOW | 3 wrong ALLOW | 6 lỗi |
| Admin MIG hợp lệ CREATE/UPDATE/DELETE | 3 ALLOW đúng | 3 ALLOW đúng | 6 PASS |
| Đã hạ STAFF, LOCKED: UPDATE | 2 DENY đúng | 2 DENY đúng | 4 PASS |
| Nhân viên MIG hợp lệ GET danh mục | 1 ALLOW đúng | 1 ALLOW đúng | 2 PASS |

Đáng chú ý: ngay trong RED run, bộ #63 **23/23 PASS** — lỗi chỉ được phát hiện khi mở rộng scope sang dữ liệu cấu hình quyền. Test lưu JSON và log trong artifact GitHub Actions. Không quy FAIL/ERROR thành DENY hợp lệ.

## 3. Bản vá nhỏ, tránh đụng các workstream đang mở

Trong **đúng hai block** `match /erp_departments/{docId}` và `match /erp_roles/{docId}`, thay sáu điều kiện write/delete `isAdmin()` → `subsystemCanonicalAdmin()` vốn đã có từ #63, kiểm:

1. Auth token có claim admin/role SUPREME_ADMIN; email đã xác minh.
2. **Tồn tại hồ sơ UID chính xác** `erp_users/{request.auth.uid}` trên MIG database.
3. Hồ sơ còn ACTIVE, `accountKind != CUSTOMER`, vai trò persisted là SUPREME_ADMIN.
4. Email trong hồ sơ khớp email trong token đã xác minh (case-insensitive).

**Không chỉnh** hàm global `isAdmin()` vì nhiều collection khác đang sử dụng và có thể gây regression rộng; không chỉnh `erp_users`, `erp_user_by_email` (đang liên quan #59), #62 personal overrides, #47 doc control. `allow read: if mayRead()` của hai catalogue được giữ nguyên, vì PR này chỉ khóa **WRITE**.

## 4. Lookup budget — đếm *uncached*

| Path | exists/get ở erp_users UID | Khác | Tổng đường WRITE |
| --- | ---: | ---: | ---: |
| MIG admin hợp lệ CREATE / UPDATE / DELETE dept/role | 1 exists + 1 get | 0 | **2** |
| Foreign Auth admin token, UID MIG vắng | 1 exists | 0 | **1** |
| UID MIG demoted / locked / CUSTOMER / sai email, token admin còn | 1 exists + 1 get | 0 | **2** |
| Không có token admin | 0 | 0 | **0** |

Thay đổi này không gọi `isAdmin()` lồng nhau; không gọi thêm department index. Vì vậy trần phía WRITE = **2 ≤7**, và không phụ thuộc cache Firestore. Những collection ngoài hai block hoặc các đường `mayRead()` cũ **không được đánh giá là bảo đảm ≤7 trong PR này**; cần audit riêng trước phát hành toàn platform.

## 5. Regression và gates

Test mới: `docs/qa/tests/mig-control-plane-shared-auth.test.ts` (30 direct SDK positive/negative tests).  
CI riêng: `.github/workflows/mig-control-plane-admin-qa.yml`: frozen Bun, TypeScript, Firestore Emulator, replay 23 #63 shared-Auth probes; tự lưu bằng chứng.

Full Continuous QA của repo cần PASS theo **đúng HEAD cuối**, gồm frontend & Functions build, unit/Rules/Storage và grant callable; không thay bằng dấu PASS riêng của 30 probes. Phải đối soát compatibility với #52, #56, #57, #58, #59, #62 và UAT MIG/MVN/MSG trước merge/release.

## 6. Release & rollback — KẾ HOẠCH CHƯA ĐƯỢC DUYỆT

- **Prerequisite owner:** chốt yêu cầu mọi quản trị viên MIG phải có UID profile persisted verified và xem xét thủ công legacy chỉ có `admins/{uid}`/token admin. Không auto-adopt user từ ứng dụng khác bằng email. Phê duyệt riêng từng PR merge và release rules.
- **Vận hành có thẩm quyền:** chụp snapshot Release ID/ruleset và kiểm danh sách 9 cấu hình phòng ban trên **named MIG Firestore database** theo #48. Dùng **Rules API operator script được kiểm soát**, target named MIG database duy nhất; tuyệt đối không `firebase deploy --only firestore:rules` hoặc `firebase deploy` trần.
- **Staging:** smoke test create/update/read/delete danh mục với admin MIG, foreign token, disabled account, staff chính xác. Kiểm trả 403 ở direct SDK; đợi ~4 phút sau khi release mới smoke Production nếu owner cho phép.
- **Rollback:** nếu quyền MIG admin hợp lệ bị lỗi, operator khôi phục ruleset snapshot đã lưu **chỉ** trên named MIG DB qua Rules API, kiểm release live trước khi retry nếu API trả 503. Không xóa audit và không nâng đặc quyền ngoại lai để “mở đường”.
- **Cảnh báo:** các đường write khác vẫn dùng global `isAdmin()` (đặc biệt `erp_users`, `erp_user_by_email`, dấu ký và collection khác); #64 chưa xử lý. Global token-only staff fallback cũng cần security audit độc lập; không coi #64 là complete shared Firebase isolation.
