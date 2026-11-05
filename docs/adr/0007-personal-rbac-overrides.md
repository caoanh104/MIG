# ADR 0007 — Phân quyền theo chức danh, chuyên môn và ngoại lệ từng nhân viên (DRAFT)

**Ngày:** 05/11/2026 · **Liên quan:** #48, #49, #50, #61, #58, #59 · **Trạng thái:** THIẾT KẾ / KHÔNG CÓ HIỆU LỰC RUNTIME.

## 1. Vấn đề được owner nêu

MIG cần ma trận quyền theo **pháp nhân → phòng ban → vai trò/chức danh chuyên môn → cá nhân**. Hai người cùng chức danh có thể khác quyền: một người được xem thêm tiến độ MES, một người khác bị cấm xuất danh sách khách hàng.

Đối chiếu mã tại main@497eb9fc (05/11/2026):
- `src/types/erp.ts`: `ERPDepartmentPermission` chỉ có `allowedSubsystems` và 5 action flags toàn phòng; `ERPUserAccount` có `customSubsystems?: string[]`, không có personal DENY và không có action-level override.
- `src/context/ERPContext.tsx`: `allowedSubsystems = department.allowedSubsystems ∪ user.customSubsystems`; đây là quyền **hiển thị UI**, không thể tước quyền được kế thừa.
- `src/components/erp/RBACAccessManager.tsx`: chỉ có ma trận phòng ban + hồ sơ nhân viên; không có giao diện 3 trạng thái theo người.
- `firestore.rules` trong Draft #50/#61 đã kiểm tra một số grant theo persisted profile cho Finance/Kho/Payments, nhưng đó **không phải** cơ chế phân quyền từng hành động/nhân viên thống nhất cho mọi collection. Không được đồng nhất ẩn nút với ngăn SDK trực tiếp.

## 2. Quy tắc nghiệp vụ đề xuất (RBAC + ABAC + person-level exceptions)

1. Quyền gốc: **chức danh/vai trò công việc + phòng ban + action** trong một phân hệ. Không suy quyền nghiệp vụ chỉ từ `title` là chuỗi văn bản tự do; cần mã chức danh chuẩn `jobRoleCode` và bộ template có phiên bản, do quản trị viên gán.
2. Quyền theo người: `INHERIT` (kế thừa), `ALLOW` (cấp thêm), `DENY` (hạn chế). `DENY` ưu tiên mọi `ALLOW` hoặc quyền kế thừa. Cấp thêm phải có người duyệt khác người nhận, mã phiếu yêu cầu, lý do và thời hạn.
3. Cấm vượt rào cứng: tài khoản khóa/chưa kích hoạt, CUSTOMER, pháp nhân khác, tài nguyên/record không được cấp, trạng thái chứng từ, nguyên tắc không tự duyệt và phân tách nhiệm vụ (SoD). Quyền nhân viên không tự chuyển thành quyền quản trị.
4. Các thao tác **duyệt, ký/đóng dấu, xác nhận thu tiền, xóa, quản lý phân quyền** KHÔNG được cấp bằng một checkbox ALLOW thông thường. Chỉ có thể hạn chế các quyền này bằng DENY; cấp mới phải theo quy trình nghiệp vụ độc lập được owner phê duyệt và có server checks. Xem, tạo, sửa, xuất/in là các action dự kiến có thể ủy quyền cá nhân khi an toàn theo từng tài nguyên; export vẫn cần chính sách dữ liệu và hạn chế tải hàng loạt.
5. Hồ sơ ngoại lệ gắn **Firebase Auth UID đã kiểm chứng**, không gắn họ tên/email (chỉ dùng để tìm kiếm hiển thị). Tài khoản legacy `usr-*` hoặc email-linked cần ánh xạ UID tin cậy; không fallback sang profile khác nếu UID đã tồn tại và LOCKED.
6. Quyền hiệu lực phải kiểm tra **server (Firestore Rules/Functions) và backend của từng collection**, không tin JWT claims cũ, nút giao diện, `customSubsystems` riêng, hay quyền trong localStorage.
7. Mỗi cập nhật phải ghi audit bất biến: who/subjectUid, quyền trước/sau, pháp nhân, lý do/ticket, người duyệt, thời điểm, hiệu lực/hết hạn; có khả năng thu hồi tức thời và rà soát định kỳ. Không đưa dữ liệu nhạy cảm vào log công khai.
8. Quyền cấp tạm hết hạn sẽ **quay về quyền gốc**, không mặc nhiên phủ nhận quyền gốc. Nếu cần cấm tuyệt đối, tạo DENY có thời hạn tương ứng.

**Tính toán:** hard boundary → deny cá nhân hợp lệ → allow cá nhân đã duyệt (chỉ action được phép ủy quyền) → base job role + department → deny mặc định.

Ví dụ: Trưởng phòng KD có `CRM.VIEW` mặc định; nhân viên A `CRM.EXPORT_PRINT=DENY` thì vẫn có thể xem CRM nhưng không xuất dữ liệu. Nhân viên B của QA được cấp `MES.VIEW=ALLOW` chỉ cho MVN đến ngày xác định, không có quyền sửa scan hoặc duyệt QC.

## 3. Mẫu schema DỰ THẢO và UI

### UI — Phân hệ 20 / Phân quyền & nhân sự

Màn hình có ba bước: **(a) Chọn pháp nhân và nhân viên theo tên → (b) chọn chức danh + ma trận quyền → (c) xem trước và gửi duyệt/lưu**.

| Phân hệ | Quyền | Mặc định từ vai trò/phòng | Cá nhân | Hiệu lực cuối | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| CRM | Xem | Có | Kế thừa | Có | Cùng quyền phòng |
| CRM | Xuất dữ liệu | Có | **Từ chối** | **Không** | Ngoại lệ nhân viên A |
| MES | Xem tiến độ | Không | **Cho phép** | Có (hạn 30 ngày) | Chỉ đúng pháp nhân |
| Thanh toán | Xác nhận thu | Không | Cho phép (bị khóa) | **Không** | Cần workflow tài chính riêng |

Lọc theo tên/UID, phòng ban, chức danh, pháp nhân, trạng thái quyền ngoại lệ. Giao diện phải hiển thị **nguồn cấp quyền**, người phê duyệt, lý do, hạn và preview tác động đến thao tác; ẩn control edit khi người đăng nhập không có thẩm quyền. Hai bước xác nhận cho quyền nhạy cảm.

### Server-side profile (chưa triển khai)

Khuyến nghị **tận dụng persisted `erp_users` profile đã được Rules đọc**, tránh lookup mới. Không hardcode tên người. Ví dụ cấu trúc nhỏ có giới hạn kích thước:

```json
{
  "uid": "firebase-auth-uid",
  "jobRoleCode": "SALES_SPECIALIST",
  "permissionOverrides": [
    {
      "subjectUid": "firebase-auth-uid",
      "entity": "MIG",
      "subsystemCode": "04_CRM",
      "action": "EXPORT_PRINT",
      "decision": "DENY",
      "reason": "Hạn chế dữ liệu khách",
      "validFrom": "2026-11-05T00:00:00.000Z"
    }
  ],
  "permissionRevision": 3
}
```

**Không dùng trực tiếp JSON này để ghi Production.** Một API quản trị đáng tin cậy phải xác minh current Auth app=mig, role quản trị còn hiệu lực, UID subject, người duyệt độc lập, legal entity, schema và request id; ghi profile + audit idempotent. Chặn client direct write `jobRoleCode`/`permissionOverrides`/`permissionRevision` kể cả self-update và các đường upsert khác. Xác minh kích thước record, index/list, phân tách dữ liệu thuộc pháp nhân và cách migratation email-linked trước khi chốt schema. Token claims không phải nguồn quyết định cuối cùng.

### Lookup budget và độ phức tạp

Dự thảo đặt overrides trong **cùng hồ sơ persisted** mà Gap3 đã lấy, để mô hình action resolver không phát sinh thêm `get()/exists()`; mục tiêu delta **0**, bảo toàn budget **≤7/request** theo #48. Đây là **dự kiến kiến trúc**, CHƯA kiểm chứng trên Firestore Rules/CI. Cần kiểm thử cả limit 1000 rules expressions, query LIST proof, multi-entity và 7 lookup không dùng giả định caching. Không thay rules đang được review tại #50/#61.

## 4. Lát nhỏ đã làm trong PR này

- `src/utils/personalPermissionOverrides.ts`: pure resolver **không import Firebase, không đụng runtime**, source of truth demo cho hành vi INHERIT/ALLOW/DENY + hard boundaries + non-delegable actions.
- `src/utils/personalPermissionOverrides.test.ts`: các ca positive/negative UID, khóa tài khoản, CUSTOMER, entity, deny wins, thời hạn, self-approval, privileged actions.
- `.github/workflows/mig-personal-rbac-qa.yml`: tự chạy unit suite + typecheck trên PR/main; không kết nối Firebase thật hoặc deploy.

**Không sửa** `ERPContext`, `RBACAccessManager`, `ERPUserAccount`, `firestore.rules`, `functions`, IAM, seed và Production. PASS pure unit tests **không tương đương** quyền đã được áp dụng hoặc Firestore Emulator đã PASS.

## 5. Phần tiếp theo trước khi dùng thật

1. Owner duyệt **thẩm quyền phê duyệt ngoại lệ** (ví dụ Trưởng bộ phận đề xuất, quản trị ANTT duyệt; ngoại lệ liên pháp nhân qua Ban TGĐ); giới hạn tối đa/định kỳ, người giữ SoD và trường hợp break-glass.
2. Tạo danh mục mã quyền theo **phân hệ × tài nguyên × hành động** và mapping ra toàn bộ collection, bao gồm modules KD01–KD11 và các collection chưa có Gap3. Kiểm tra role templates theo chức danh; không suy từ `title`.
3. Rà schema + profile UID (tài khoản cũ email-linked, CUSTOMER vs STAFF, trạng thái LOCKED) và nhật ký audit, rà quyền UPDATE bypass.
4. PR UI **read-only preview** để owner duyệt giao diện; PR API quản trị draft; cuối cùng PR enforcement server **từng collection**, có RED→GREEN Emulator cho deny + allow + expiry + legal entity + revoke trong cùng session. Tránh quyền UI/server lệch.
5. Regression trên tích hợp #50/#61/#56/#57/#58/#59 và UAT với dữ liệu giả; test field-level, query LIST, tài khoản nhiều công ty, SoD, thông tin nhạy cảm.

## 6. Release, rollback và ranh giới

**PR hiện tại:** chỉ tài liệu + hàm thuần + tests + workflow, nên rollback = revert PR (chưa có thay đổi runtime).

**Nếu triển khai giai đoạn sau:** chuẩn bị snapshot an toàn, feature flag mặc định tắt, rollout thử nghiệm trên Emulator/staging, xin owner phê duyệt từng PR trước merge và rule/function deployment. Rollback phải phục hồi đúng named DB ruleset/bucket release của MIG qua **operator script chuyên dụng** theo #48; tuyệt đối **không** dùng `firebase deploy` chung. Đọc ruleset đang live trước apply; chờ ổn định ~4 phút rồi smoke test; không ghi production. Thay đổi IAM, seed và triển khai vẫn cần owner phê duyệt cụ thể.
