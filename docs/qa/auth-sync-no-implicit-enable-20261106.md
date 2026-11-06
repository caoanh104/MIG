# P0 QA — `syncErpUserAccess` không tự bật lại Firebase Auth (06/11/2026)

## Nguy cơ và bằng chứng

MIG sử dụng Firebase Auth **chung** với ứng dụng khác. Trong `main@497eb9fc`, `applyAccessPlan()` đặt `shouldEnable = sync || unlock || demote`; vì vậy khi `erp_users/{uid}` vẫn `ACTIVE`, một chỉnh sửa vô hại (ghi chú/hồ sơ) có thể ghi `updateUser(uid, {disabled: false})`, bật lại người dùng đã bị khóa thủ công trên Auth. Đây là **lỗi luồng mã**, không phải bằng chứng đã xảy ra trên Production. Claude đã mô tả nguy cơ tương tự tại PR #85; QA này làm riêng trên main, không chỉnh nhánh Claude.

## Chính sách được thử nghiệm

| Trạng thái hồ sơ MIG | Auth trước sự kiện | Kỳ vọng sau | Cấp lại claim đặc quyền? |
| --- | --- | --- | --- |
| ACTIVE → ACTIVE (ghi chú) | disabled=true | **vẫn disabled=true** | Không |
| ACTIVE → ACTIVE (hạ quyền) | disabled=true | **vẫn disabled=true** | Không; quyền bị hạ |
| Tạo hồ sơ ACTIVE, không có previous | disabled=true | **vẫn disabled=true** | Không |
| LOCKED / DELETED / PENDING → ACTIVE | disabled=true | **disabled=false** (mở khóa có chủ ý) | Không tự cấp `admin` |
| ACTIVE → LOCKED hoặc xóa hồ sơ | disabled=false | **disabled=true** | Không |
| LOCKED → PENDING | disabled=true | **vẫn disabled=true** | Không |

`desiredAuthDisabled(plan, priorDisabled)` bảo toàn cờ Auth hiện tại trừ hai trường hợp chủ động: `lock` yêu cầu disable hoặc `unlock` xác nhận chuyển từ một trạng thái inactive sang ACTIVE. `planForLiveProfile()` nhận ra chuyển trạng thái LOCKED/PENDING/DELETED → ACTIVE; `applyAccessPlan()` chỉ cập nhật Auth khi mục tiêu khác cờ hiện tại. Giữ logic gỡ claims/revoke tokens cho các lần hạ quyền/khóa.

## Bằng chứng và cổng nghiệm thu

- Test âm/dương trên **synthetic Firebase Auth + Firestore named DB + Functions Emulator** (`GCLOUD_PROJECT=demo-mig-rules`): `functions/src/authSyncNoImplicitEnable.emulator.test.ts` — khóa Auth trực tiếp, chỉnh note/hạ role, khẳng định Auth không bật lại; sau đó LOCKED→ACTIVE được phép bật. Chờ xử lý trigger và kiểm tra trạng thái thực tế, không dựa vào mock. Không kết nối Production.
- Test pure policy: `functions/src/authSyncEnablePlan.test.ts` — đường `sync`, `demote`, `unlock`, `lock` và trạng thái không có hồ sơ.
- CI: `.github/workflows/mig-auth-sync-enable-guard.yml` — frozen install, TypeScript, Functions build, unit, Auth/Firestore/Functions Emulator, regression `test:grant` và upload log. **Chỉ nhận PASS khi job thực thi thực sự trên đúng SHA và không timeout.** Nếu thất bại trước runner hoặc Emulator không xử lý, giữ Draft.
- Test tích hợp trên staging (sau khi chủ dự án duyệt) phải rà trực tiếp `syncErpUserAccess`, `manageStaffAccount`, `clearPasswordReset` và các luồng cấp grant; không kiểm thử bằng tài khoản Production.

## Lookup budget

Không thay `firestore.rules` hoặc `storage.rules` / Firestore Rules `get()/exists()`. **Delta = 0** cho tất cả đường đọc/ghi. Các trần ≤7 từ #48 và các PR riêng **chưa được đo lại trong PR này**. Function trigger vẫn đọc `erp_users/{userId}` một lần để quyết định trạng thái; đây là server SDK, không tính vào lookup budget của Firestore Rules.

## Deploy / rollback (CHƯA CHẠY)

**Cần owner chấp thuận trước bất cứ merge/deploy/IAM nào.** Không thay rules trên project dùng chung.

1. QA trên Emulator và staging riêng, đối soát quyền mở khóa Auth với điều phối nhân sự. Lưu SHA trước phát hành.
2. Sau khi merge hợp lệ: operator chuyên trách chỉ deploy đúng function MIG `functions:mig:syncErpUserAccess` bằng cơ chế triển khai riêng, không deploy trần; xác nhận tài khoản dịch vụ/pháp nhân và quyền trước deploy. Không thay IAM trong PR.
3. Smoke có kiểm soát trên staging: chỉnh ghi chú/hạ quyền không mở Auth bị vô hiệu hóa; LOCKED→ACTIVE có thể mở; khóa và xóa tiếp tục disable.
4. Rollback: operator redeploy **phiên bản function trước đó** được lưu theo SHA/artefact, hoặc revert commit qua PR có phê duyệt, không khôi phục bừa quyền Auth của người dùng. Theo dõi audit, thu hồi phiên nếu có bất thường.

## Các giới hạn còn lại

- Không xử lý tranh chấp đa writer `setCustomUserClaims` (một writer có thể overwrite claims mới); việc đó cần thiết kế khóa/điều phối riêng.
- Một sự kiện mở khóa LOCKED→ACTIVE được phát lại muộn vẫn có thể re-enable nếu trạng thái Auth đã đổi trực tiếp sau đó. Kiểm soát này chỉ loại bỏ **đường re-enable từ sự kiện ACTIVE thường nhật**, không phải giải pháp CAS/transaction toàn cục.
- Không xử lý lỗi `evaluation error` / 1000 expressions của các PR #78/#84/#85. Không coi PR này là đủ điều kiện merge tích hợp.
- Khoản MIG profile ACTIVE nhưng Auth bị vô hiệu hóa vì yêu cầu tuân thủ: cần thao tác nhân sự minh thị để khôi phục, không tự phục hồi qua update ghi chú.
