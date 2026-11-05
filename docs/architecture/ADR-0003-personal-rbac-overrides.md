# MIG ADR-0003: Phân quyền doanh nghiệp theo phòng ban, chức danh và ngoại lệ từng nhân viên

**Đề xuất owner ngày 05/11/2026:** tất cả quyền gốc theo phòng ban + chuyên môn/chức danh, nhưng **nhân viên đặc thù có quyền cấp thêm hoặc bị hạn chế** cho dù đang giữ cùng chức danh.  
**Trạng thái:** ĐỀ XUẤT THIẾT KẾ, CHƯA THAY ĐỔI PHÂN QUYỀN THỰC TẾ.  
**Theo dõi:** #48, #49, #50, #52, #56, #57, #58, #59, #61.  
**Nguồn kỹ thuật đã đối chiếu:** `src/types/erp.ts`, `RBACAccessManager.tsx`, `ERPContext.tsx` và `firestore.rules`.

## 1. So sánh mô hình

### Hiện trạng MIG

- `ERPDepartmentPermission` trong `erp_departments` quản lý `allowedSubsystems` và 5 cờ thao tác cấp phòng (xem, tạo/sửa, duyệt, ký dấu, xuất/in).
- `ERPUserAccount` có `role` chỉ 3 mức (`SUPREME_ADMIN`, `DEPT_HEAD`, `STAFF`), `title` là mô tả văn bản, `financeDuty` và `customSubsystems`.
- `ERPContext` hiện tính quyền hiển thị bằng phép **hợp** `dept.allowedSubsystems ∪ user.customSubsystems` rồi mở rộng alias KD. Không có quyền **từ chối riêng theo UID**; cờ hành động chi tiết chưa đi theo từng phân hệ/tên người.
- Draft #50/#61 đang kiểm tra `customSubsystems` có persisted profile ACTIVE trên server cho các collection Finance/Kho/Payments. Nhưng không thể giả định mọi collection đã dùng kiểm tra đó hoặc đã xử lý quyền cá nhân deny.
- Khi hoàn thiện phải bảo toàn các điều kiện mạnh hơn của các PR bảo mật khác: liên-pháp-nhân, UID/email-linked, CUSTOMER, LOCKED, tài chính, dấu/chữ ký, duyệt tài liệu và SoD.

### Mô hình đề nghị — Hybrid RBAC + ABAC + Personal Exceptions

```mermaid
flowchart TD
  A[Phòng ban và chức danh chuyên môn] --> C[Quyền kế thừa theo module và thao tác]
  B[Chính sách tài khoản riêng theo UID] --> D{Ngoại lệ cùng module/action?}
  C --> D
  D -->|DENY rõ ràng| X[CHẶN]
  D -->|ALLOW đã duyệt còn hạn| E[Quyền đề xuất]
  D -->|INHERIT| F[Quyền kế thừa]
  F --> G[Kiểm pháp nhân, trạng thái hồ sơ, quyền nghiệp vụ]
  E --> G
  G -->|Không đủ điều kiện| X
  G -->|Đủ và đúng SoD| H[CHO PHÉP]
```

**Thứ tự quyết định an toàn:**

1. Kiểm tra tài khoản đúng ứng dụng, `ACTIVE`, `STAFF`, email xác minh, canonical UID; không sử dụng JWT quyền cũ để bypass.
2. Kiểm tra tài nguyên cùng pháp nhân/scope, chính sách trường dữ liệu và giới hạn nghiệp vụ, các thủ tục maker/checker (người lập khác người duyệt).
3. Quyền **DENY riêng theo nhân viên** thắng mọi ALLOW thông thường.
4. ALLOW ngoại lệ cá nhân chỉ hợp lệ khi có người duyệt độc lập, lý do và hạn hiệu lực, và **không** vượt hard boundary.
5. Nếu không có ngoại lệ đang hiệu lực, lấy quyền gốc theo **giao** (phòng ban có module **và** vai trò được thao tác đó).
6. Mặc định từ chối khi thiếu thông tin; không nới bằng `ALL` hoặc tự động fallback sang role khác.

> **Lưu ý chuẩn:** NIST RBAC cốt lõi gắn quyền với role, không trực tiếp người dùng. Ngoại lệ từng cá nhân trong MIG là một lớp ACL/attribute policy bên cạnh RBAC, **không phải mô hình RBAC thuần**. Tham chiếu: NIST RBAC https://csrc.nist.gov/projects/role-based-access-control/faqs, NIST ABAC https://csrc.nist.gov/pubs/sp/800/162/upd2/final, NIST AC-5/AC-6, AWS IAM policy evaluation https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html.

## 2. Mô hình dữ liệu đề xuất, không ghi Production

```ts
// Đề xuất; chưa có quyền lực của Firestore/Functions.
interface UserPermissionOverride {
  targetUid: string;           // Không khóa theo tên hay email
  moduleCode: string;          // VD "04_CRM", "15_TAI_CHINH", "09_KHO_TRUY_XUAT"
  action: "VIEW" | "CREATE" | "EDIT" | "DELETE" |
          "APPROVE" | "SIGN" | "EXPORT" | "CONFIRM_CASH" | "VIEW_PAYROLL";
  state: "INHERIT" | "ALLOW" | "DENY";
  reason: string;
  approvedByUid?: string;     // Không phải người được cấp
  approvedAt?: string;
  expiresAt?: string;         // ALLOW ngoại lệ phải có hạn
}
```

**Bố trí dữ liệu:** cân nhắc lưu danh sách tối giản trong **hồ sơ nhân sự canonical đã được rules đọc** `erp_users/{uid}`, thay vì thêm `get()` cho collection quyền cá nhân trên mọi request. Với hồ sơ kiểu `usr-*` cũ dùng index email, phải xác minh UID một cách đáng tin cậy trước khi áp dụng override. Nếu cần workflow phê duyệt và lịch sử chi tiết, lưu ticket/audit riêng nhưng **runtime authorization dùng snapshot chính sách đã duyệt trong profile**.

**Ràng buộc update an toàn bắt buộc:** bổ sung khóa self-update `permissionOverrides` trong `isSelfUserProfileUpdate` và validators, chỉ cho phép ghi bởi một backend có quyền hẹp sau khi phê duyệt và audit. Không dùng UI `upsertUserAccount` với Auth claim admin chưa được kiểm chứng làm đường tự nâng quyền. Hạn chế chỉnh `customSubsystems` tùy tiện và chuyển đổi sang mô hình tương thích có migration có kiểm soát.

**Tham số bổ sung trong tương lai:** danh mục vị trí việc làm chuẩn hóa (không dùng riêng trường `title` tự do), `orgUnitId`, phạm vi được xem (`own/assigned/department/entity`), hạn mức tiền, vị trí trạm/ca, đối tượng khách, ngày hiệu lực của quyền. Quyền export khách hàng/tải firmware/salary cần phạm vi dữ liệu chi tiết hơn chỉ có action.

## 3. Màn hình 20 — "Phân quyền nhân sự"

### Chọn nhân viên
- Tìm bằng **họ tên / mã nhân viên / email / phòng ban**, nhưng mở record theo **UID**.
- Bên trái hiển thị phòng ban, chức danh, pháp nhân, tình trạng ACTIVE/LOCKED và role template.
- Bên phải là ma trận **mỗi hàng một phân hệ, mỗi cột một hành động**. Không gộp quyền Ký dấu với Đọc dữ liệu, không gộp Duyệt với Sửa.

| Phân hệ / quyền | Xem | Tạo | Sửa | Xóa | Duyệt | Ký | Xuất |
|---|---|---|---|---|---|---|---|
| CRM | Kế thừa | Kế thừa | Kế thừa | Từ chối riêng | Không | Không | Từ chối riêng |
| Kho | Cho phép riêng | Không | Không | Không | Không | Không | Không |
| Tài chính | Kế thừa có điều kiện | Theo vai trò kế toán | Theo nghiệp vụ | Không | Kiểm soát riêng | Yêu cầu định danh | Theo dữ liệu |
| Nhân sự/lương | Phạm vi hồ sơ riêng | Theo HR | Theo HR | Không | Theo quy trình | Không | Theo phân cấp |

### Thao tác rõ ràng
- **Kế thừa**: hiện giá trị nguồn (chức danh/phòng ban), kèm lý do có/không có quyền.
- **Cấp thêm**: người có thẩm quyền nhập lý do, thời điểm hết hạn, phạm vi; hành động nhạy cảm phải có phê duyệt bổ sung.
- **Hạn chế riêng**: lập ràng buộc DENY, có lý do và ghi lịch sử; có thể gỡ sau phê duyệt.
- **Xem trước quyền hiệu lực:** tổng hợp module/action/entity và lý do, phân biệt "có quyền trên giao diện" với "server đã cho phép".
- Lọc **"Chỉ xem các quyền ngoại lệ"** và nút **"Khôi phục về quyền phòng ban"**.
- **Không cho người được cấp tự duyệt**, không cho user có quyền nhân sự thông thường tự thay quyền của mình. Quản trị cấp cao cần được ràng buộc qua workflow và kiểm soát đặc quyền.

## 4. Nguyên tắc triển khai doanh nghiệp

| Tiêu chí | Chính sách MIG đề xuất |
|---|---|
| Least privilege | Quyền đủ dùng, không mặc định toàn quyền |
| Deny-overrides | DENY rõ ràng thắng ALLOW |
| ABAC | Scope pháp nhân, chứng từ, giao dịch, người phụ trách, hạn mức |
| SoD | Người tạo phiếu không tự xác nhận/duyệt cùng phiếu |
| Temporary grants | ALLOW đặc thù có hạn hiệu lực và tái duyệt |
| Audit trail | Ai cấp/sửa/thu hồi quyền, vì sao, lúc nào, scope trước/sau |
| Access review | Kiểm kê quyền theo định kỳ và khi chuyển phòng/nghỉ việc |
| Zero stale-token grants | Xác minh persisted ACTIVE profile / Auth khi cấp quyền |
| Policy testability | Mô phỏng quyền hiệu lực + negative/positive Emulator probes |
| Safety on revocation | Thu hồi quyền có hiệu lực ở server, không chỉ ẩn nút |
| Sensitive operations | Confirm cash, approve, sign, payroll không bypass qua "cấp thêm" tùy ý |

## 5. Phạm vi PR đề xuất

- `src/utils/personalPermissionPolicy.ts`: hàm thuần minh họa quyết định quyền module/action và source, không gọi Firebase.
- `src/utils/personalPermissionPolicy.test.ts`: tình huống bình thường và ngoại lệ, expiry, cross-entity, CUSTOMER, LOCKED, maker-checker, field sensitive.
- `.github/workflows/mig-personal-rbac-domain.yml`: chạy test + typecheck + build trong Actions.
- **Số Firestore Rules `get()/exists()` thêm: 0** trong PR này; không thể nói đây là chứng minh lookup budget của bộ rules sau khi tích hợp.

**Chưa triển khai:** kiểu dữ liệu vào `ERPUserAccount`, UI, Firestore Rules, Functions, phê duyệt, migration; chưa cấp/thu hồi quyền thật. Bước tiếp theo phải tạo một PR bảo mật riêng có Rules/Functions Emulator, RED→GREEN, phân quyền theo UID, chống quyền cũ và lookup budget ≤7 cho từng request. Không được lấy unit tests từ hàm thuần thay bằng chứng server-side.

## 6. Hợp đồng kiểm thử và hồi quy bắt buộc

1. Nhân viên cùng phòng/chức danh có quyền kế thừa giống nhau; người đặc thù DENY chỉ mất đúng module/action bị chỉ định.
2. ALLOW theo cá nhân chỉ đúng UID, chưa tới hạn dùng được, hết hạn tự mất, không cấp chéo pháp nhân.
3. Không bypass `CONFIRM_CASH` nếu không có persisted financeDuty/quyền xác nhận thật và maker/checker; không bypass `APPROVE`, `SIGN`, lương, dữ liệu khách, scope.
4. Không bypass với CUSTOMER/LOCKED/DELETED, token stale, email alias không đối chiếu đúng UID, tài khoản ngoài MIG.
5. Sau khi revoke override, truy cập SDK direct GET/LIST/CREATE/UPDATE/DELETE và Functions/Storage phải bị từ chối theo policy mới, ngay cả khi client UI còn cache.
6. Rules không vượt 7 get/exists với mọi đường UID/email-linked, không vượt giới hạn expressions/size; không relying on cache.
7. Sau khi đổi phòng ban: quyền kế thừa cập nhật; override chỉ còn hiệu lực nếu scope nghiệp vụ còn hợp lệ, không tự mở quyền tài chính.
8. UI có bảng "Giải thích quyền": inherited/allow/deny và hard boundary, không rò rỉ thông tin nhạy cảm.

## 7. Rollout/rollback (CHƯA THỰC HIỆN)

1. Owner duyệt ADR, scope và phân quyền cấp/sửa ngoại lệ. Hoàn tất PR #50/#61/#52/#58/#59 security dependencies trước khi hợp nhất thay đổi control-plane.
2. Triển khai Rules/Functions và audit trên Emulator, phát hành code qua PR nhỏ riêng, staging test; không ghi Production trong PR thiết kế.
3. Nếu owner duyệt deploy sau đó, operator script chỉ xử lý named MIG DB và bucket MIG với release snapshot; **không** dùng `firebase deploy` trần hay trỏ `(default)`.
4. Rollback: gỡ enforcement mới/cấp lại baseline chỉ sau khi kiểm tác động và owner OK; không xóa override/audit lịch sử, không mở rộng quyền nhạy cảm để "cho hệ thống chạy".
5. Không merge/deploy/IAM/seed/publish bất kỳ phần nào ở PR này; duy trì Draft cho đến khi có bằng chứng và phê duyệt.

## 8. Owner cần chốt

- Có áp dụng mô hình 3 trạng thái **KẾ THỪA / CẤP THÊM / HẠN CHẾ** cho mỗi ô module+action? (Đề xuất: có)
- Quyền nhạy cảm cần nhóm approver nào? Đề xuất: phân quyền tài chính/ký số/chuyển pháp nhân bắt buộc người duyệt độc lập, không áp personal ALLOW trần.
- Quyền ALLOW ngoại lệ có yêu cầu hạn hiệu lực/tái kiểm định? Đề xuất: luôn có hạn theo workflow, lâu dài thì tạo role template mới.
- Phạm vi dữ liệu: chỉ mình / nhóm / phòng / pháp nhân / các pháp nhân và hạn mức tiền?
