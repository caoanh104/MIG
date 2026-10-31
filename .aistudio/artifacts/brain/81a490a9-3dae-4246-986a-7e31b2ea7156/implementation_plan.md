# Kế Hoạch Khắc Phục Toàn Diện 26 Mục Báo Cáo Rà Soát MIG Enterprise Platform

Kế hoạch này giải quyết triệt để toàn bộ 26 phát hiện (Nghiêm trọng, Cao, Trung bình, Thấp) trong Báo cáo rà soát bảo mật và nghiệp vụ ngày 31/10/2026 cho nền tảng **MIG Enterprise Platform**, đảm bảo hệ thống đạt chuẩn an toàn dữ liệu Zero-Trust, xác thực thực tế qua Firebase Auth và vận hành chuẩn xác trên dữ liệu Firestore thời gian thực.

---

## Quyết Định Đã Thống Nhất Với Người Dùng

> [!IMPORTANT]
> Các quyết định kiến trúc cốt lõi dưới đây đã được xác nhận và sẽ được áp dụng xuyên suốt toàn bộ hệ thống:

- **Quyết định 1 — Cơ chế Xác thực & Quản lý Phiên (Mục 1, 2, 13, 24, 25, 26)**: Chuyển hoàn toàn sang **Firebase Authentication (Đăng nhập qua Google & Email/Link xác thực)**. Loại bỏ hoàn toàn mật khẩu mặc định (`password`) khỏi mã nguồn, bộ nhớ trình duyệt, bundle biên dịch và các bản ghi Firestore. Phiên đăng nhập do Firebase Auth quản lý trực tiếp thay vì chữ ký giả lập trong `localStorage`.
- **Quyết định 2 — Bảo mật Cổng Ký Số Trực Tuyến & Quét QR Tài Sản (Mục 1, 3, 5, 6, 19)**: Các đường dẫn ký số và xác thực QR bên ngoài bắt buộc đi kèm **mã Token bảo mật (`signToken` / `verifyToken`)** chỉ truy vấn đúng 1 tài liệu (`getDoc`), tuyệt đối không `list` toàn bộ danh sách. Khách hàng mở link ngoài chỉ được ký ở tư cách **Bên A** (bắt buộc vẽ/tải chữ ký thật, cấm tự sinh chữ ký khi canvas trống); chữ ký và con dấu đỏ **Bên B (MIG)** chỉ thực hiện được bởi tài khoản nội bộ đã xác thực và có quyền `canSignSeal`. Cổng QR chỉ hiển thị thông tin công khai (mã, tên thiết bị, trạng thái bảo hành), ẩn thông tin nhân sự giữ tài sản và báo lỗi rõ ràng nếu mã không tồn tại.
- **Quyết định 3 — Phạm vi Khắc phục Toàn diện 26 Hạng mục (Mục 4, 7–23)**: Sửa đồng bộ toàn bộ 26 mục bao gồm: khóa chặt `firestore.rules` (thống nhất với `DRAFT_firestore.rules` và bộ kiểm thử), chặn tự nâng quyền RBAC, chống cộng trùng công nợ kế toán, loại bỏ lỗ hổng XSS và thư viện `xlsx`, nối dữ liệu Firestore thật cho Phê duyệt đa cấp (Phân hệ 19), CMS (Phân hệ 02), Bảo hành (Phân hệ 14), Cổng Khách hàng/Đối tác, Form Yêu cầu Báo giá và Truy xuất Serial.

---

## 1. Tổng Quan & Mục Tiêu Cốt Lõi

- **Mục tiêu Hệ thống**: Chuyển đổi MIG Enterprise Platform từ mô hình kiểm soát quyền trên giao diện (Client-side UI gating) sang mô hình **Bảo mật Đa tầng Thực thi từ Máy chủ & Cơ sở dữ liệu (Database-Enforced RBAC & Token Gate)**, đồng thời hoàn thiện luồng dữ liệu thật xuyên suốt 20 phân hệ.
- **Đối tượng Sử dụng**:
  - **Ban Giám Đốc & Quản trị viên Hệ thống**: Điều hành 3 pháp nhân (`MIG`, `MVN`, `MSG`), phê duyệt đa cấp theo đúng trình tự, phân quyền phòng ban và ký đóng dấu đỏ Bên B.
  - **Khối Kinh doanh, Kế toán, Sản xuất & Kỹ thuật**: Quản lý khách hàng, báo giá, hợp đồng, đối soát thực thu kế toán không trùng lặp, truy xuất nguồn gốc Serial thiết bị.
  - **Khách hàng & Đối tác bên ngoài**: Gửi yêu cầu báo giá trực tiếp vào CRM, ký xác nhận Bên A qua đường dẫn có Token bảo mật, tra cứu bảo hành thiết bị qua QR và theo dõi hợp đồng theo đúng mã đối tác.
- **Giá trị Đạt được**: Chặn đứng truy cập/xóa dữ liệu trái phép từ bên ngoài; xóa bỏ hoàn toàn mật khẩu cứng trong bundle; đảm bảo tính chính xác tuyệt đối của sổ quỹ kế toán và tính pháp lý của văn bản ký kết.

---

## 2. Thiết Kế Trải Nghiệm Người Dùng & Giao Diện

- **Luồng Trải nghiệm Chính**:
  1. **Đăng nhập Quản trị (Firebase Auth)**: Người dùng nội bộ mở cổng **Đăng nhập**, xác thực qua Google hoặc Email được cấp phép trong danh sách `erp_users`. Hệ thống đối chiếu UID/Email từ token xác thực của Firebase Auth, ghi nhật ký đăng nhập (`erp_login_logs`) cho mọi tài khoản (kể cả Admin) và mở khóa đúng các phân hệ được phân quyền.
  2. **Điều hướng Pháp nhân & Phân hệ**: Thanh Header cung cấp bộ chọn pháp nhân (`Tất cả Pháp nhân`, `MIG`, `MVN`, `MSG`) cho lãnh đạo có quyền `canSelectAllEntities`. Khi người dùng chuyển sang phân hệ chưa được cấp quyền, hệ thống chặn hiển thị dữ liệu bên dưới thay vì chỉ hiện cảnh báo nhưng vẫn dựng bảng dữ liệu.
  3. **Luồng Ký số 2 Bên Có Token Bảo Mật**:
     - Bước 1: Nhân sự có quyền `canSignSeal` phát hành đường dẫn ký cho khách hàng kèm `signToken` duy nhất được lưu trên tài liệu.
     - Bước 2: Khách hàng mở link chỉ tải đúng văn bản đó, giao diện khóa cố định ở vai trò **Khách hàng (Bên A)**, yêu cầu vẽ chữ ký trên khung Canvas chuẩn tỷ lệ hoặc tải ảnh đã nén chuẩn kích thước (< 150 KB).
     - Bước 3: Chỉ khi cả Bên A và Bên B (do người có quyền `canSignSeal` nội bộ ký) hoàn tất, trạng thái hợp đồng/báo giá mới chuyển sang hiệu lực hoàn tất.
- **Định hướng Thẩm mỹ & Bố cục**:
  - Giữ vững phong cách **Enterprise SaaS Dashboard** sáng rõ, tương phản cao (`#0F172A` Slate, `#2563EB` Primary Blue, `#059669` Nominal Emerald, `#D97706` Warning Amber, `#DC2626` Alert Crimson).
  - Toàn bộ số liệu tài chính, công nợ, mã hợp đồng và chỉ số sản xuất áp dụng định dạng chữ số thẳng hàng (`tabular-nums` / `font-mono`).
  - Mọi bảng dữ liệu đều có đủ 4 trạng thái: Đang tải (Loading Skeleton), Đầy đủ dữ liệu (Populated), Trống (Empty State kèm nút tạo mới) và Lỗi truy vấn (Error Banner thân thiện, không làm sập ứng dụng).

---

## 3. Quyết Định Kỹ Thuật & Đánh Đổi Chiến Lược

- **Quyết định 1: Khóa chặt Firestore Security Rules & Đồng bộ hóa Bản nháp (Mục 1, 14, 26)**
  - *Giải pháp lựa chọn*: Thiết lập Default-Deny (`allow read, write: if false;`), yêu cầu `isSignedIn()` và kiểm tra vai trò từ bản ghi định danh cho mọi thao tác `list`, `create`, `update`, `delete` trên 23 collections ERP (bổ sung thêm `erp_approvals` và `erp_cms_posts`). Chỉ cho phép `get` công khai trên `erp_quotes`, `erp_contracts` và `erp_assets` khi truy vấn đơn lẻ (`getDoc`) phục vụ cổng ký/QR, và chỉ cho phép cập nhật đúng trường chữ ký Bên A (`partyASignature`) khi khớp `signToken`. Cấm tuyệt đối trường `password` trong `isValidUserAccount` và loại bỏ email cá nhân cứng trong rules.
  - *Lý do*: Ngăn chặn hoàn toàn việc đọc trộm danh sách hợp đồng, công nợ, lương nhân sự hoặc xóa dữ liệu qua REST API.

- **Quyết định 2: Giao dịch Kế toán Bất biến & Kiểm soát Thực tế trước khi Cập nhật Giao diện (Mục 7, 15, 20, 21)**
  - *Giải pháp lựa chọn*:
    - Sử dụng `runTransaction` của Firestore khi xác nhận phiếu thu kế toán (`confirmPaymentByAccounting`) để kiểm tra trạng thái `CONFIRMED_BY_ACCOUNTING` và mã phiếu duy nhất trước khi cộng `paidAmount` vào hợp đồng; chỉ hiển thị thông báo thành công khi hàm trả về `true`.
    - Chờ `saveErpDocument` hoàn tất thành công rồi mới cập nhật trạng thái giao diện (hoặc hoàn tác ngay trong khối `catch` nếu ghi lỗi), đồng thời từ chối giá trị `NaN` thay vì tự đổi thành `0`.
    - Khi chuyển Báo giá sang Hợp đồng, bắt buộc kiểm tra đầy đủ Mã số thuế, Người đại diện, Số điện thoại và danh mục hàng hóa (không tự điền MST giả `0108889999` và không tự đóng dấu đỏ Bên B trước khi ký).
    - Nâng cấp hàm đọc số tiền bằng chữ (`readMoneyInVietnamese`) hỗ trợ số âm, số thập phân và các bậc đơn vị lớn.

- **Quyết định 3: Triệt tiêu Lỗ hổng XSS & Thay thế Thư viện `xlsx` (Mục 8, 9, 17, 23)**
  - *Giải pháp lựa chọn*:
    - Loại bỏ gói `xlsx` (có lỗ hổng Prototype Pollution & ReDoS) cùng các gói không sử dụng (`@google/genai`, `express`, `dotenv`) khỏi `package.json`, thay thế bằng bộ đọc/xuất CSV & bảng chuẩn UTF-8 BOM an toàn, đồng thời cấu hình `manualChunks` trong `vite.config.ts` để chia nhỏ bundle.
    - Viết hàm `escapeHtmlStrict` mã hóa toàn bộ ký tự đặc biệt (`&`, `<`, `>`, `"`, `'`, `/`) cho mọi trường dữ liệu khách hàng trước khi đưa vào biểu mẫu in/xuất Word và áp dụng thuộc tính `sandbox` cho khung in.

---

## 4. Kiến Trúc Kỹ Thuật & Luồng Dữ Liệu

### Sơ đồ Kiến trúc Bảo mật & Luồng Nghiệp vụ

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                        MIG ENTERPRISE PLATFORM CLIENT                        │
├───────────────────────────────┬──────────────────────────────────────────────┤
│   CỔNG CÔNG KHAI (PUBLIC)     │       TRUNG TÂM QUẢN TRỊ (INTERNAL ERP)      │
│ ┌───────────────────────────┐ │ ┌──────────────────────────────────────────┐ │
│ │ Website & Yêu cầu Báo giá │ │ │ Xác thực Firebase Auth (Google / Email)  │ │
│ │  └─> Ghi mới vào erp_leads│ │ │  └─> Đối chiếu UID/Email trong erp_users │ │
│ ├───────────────────────────┤ │ ├──────────────────────────────────────────┤ │
│ │ Cổng Ký Số (?token=...)   │ │ │ 20 Phân hệ Nghiệp vụ (Gắn RBAC Thật)     │ │
│ │  └─> getDoc đơn lẻ        │ │ │  ├─> KD01–KD11: CRM, Báo giá, Hợp đồng   │ │
│ │  └─> Chỉ ký Bên A (Khách) │ │ │  ├─> Kế toán: Transaction cộng paidAmount│ │
│ ├───────────────────────────┤ │ │  ├─> Phê duyệt (19): Lưu từng cấp duyệt  │ │
│ │ Cổng QR (?assetVerify=...)│ │ │  ├─> CMS (02) & Bảo hành (14): Firestore │ │
│ │  └─> Chỉ hiện TT bảo hành │ │ │  └─> Ký Bên B: Kiểm tra cờ canSignSeal   │ │
│ └─────────────┬─────────────┘ │ └────────────────────┬─────────────────────┘ │
└───────────────┼──────────────────────────────────────┼───────────────────────┘
                │                                      │
                ▼                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                 FIRESTORE SECURITY RULES (ZERO-TRUST GATE)                   │
│  • Default-Deny toàn cục; cấm trường 'password' trong mọi bản ghi            │
│  • Chặn ẩn danh list/delete; kiểm tra vai trò từ bản ghi người dùng xác thực │
│  • Kiểm tra khớp request.resource.data.id == docId & giới hạn kích thước     │
│  • Cho phép cập nhật có điều kiện chữ ký Bên A khi khớp signToken hợp lệ     │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Ánh xạ Xử lý Chi tiết cho 26 Hạng mục Rà soát

1. **Khóa chặt `firestore.rules` & `DRAFT_firestore.rules` (Mục 1, 14, 26)**:
   - Đồng bộ hóa một chuẩn rules duy nhất cho toàn bộ collections (`erp_customers`, `erp_leads`, `erp_quotes`, `erp_contracts`, `erp_payments`, `erp_expenses`, `erp_tasks`, `erp_employees`, `erp_assets`, `erp_users`, `erp_department_permissions`, `erp_login_logs`, `erp_sales_activities`, `erp_price_policies`, `erp_surveys`, `erp_deployment_handovers`, `erp_customer_care`, `erp_sales_targets`, `erp_commissions`, `erp_warranty_tickets`, `erp_maintenance_schedules`, `erp_audit_logs`, `erp_approvals`, `erp_cms_posts`).
   - Bắt buộc `isSignedIn()` cho `list`, `create`, `update`, `delete`. Riêng `delete` trên các bảng trọng yếu yêu cầu quyền quản trị (`isAdmin()`).
   - Bắt buộc `incoming().id == docId` và cấm tuyệt đối khóa `password` trong `erp_users`.

2. **Xác thực Firebase Auth & Quản trị Phân quyền RBAC (Mục 2, 4, 5, 13, 24, 25)**:
   - Xóa toàn bộ trường `password` khỏi dữ liệu khởi tạo, giao diện Phân hệ 20 và bộ chuẩn hóa dữ liệu.
   - Sử dụng `onAuthStateChanged` của Firebase Auth làm nguồn xác thực duy nhất; ghi nhận `erp_login_logs` cho mọi lần đăng nhập thành công.
   - Chặn người dùng tự sửa trường `role` hoặc `departmentCode` của chính mình trong `upsertUserAccount`; kiểm tra quyền `isSupremeAdmin` trước khi cho phép xóa tài khoản hoặc sửa ma trận phân quyền.
   - Không tự động cộng quyền `KD01–KD11` theo tên phòng nếu ma trận phân quyền đã gỡ; không mở mặc định Phân hệ 20 cho tài khoản thường; ẩn hoàn toàn nội dung phân hệ khi tài khoản không có quyền truy cập.
   - Không chạy tiến trình khởi tạo dữ liệu mẫu (`seed`) khi người dùng chưa đăng nhập.

3. **Cổng Ký Số 2 Bên, Chữ ký Canvas & Quét QR Tài sản (Mục 3, 6, 19)**:
   - Gắn `signToken` ngẫu nhiên bảo mật khi phát hành link ký; cổng công khai chỉ gọi `getDoc` cho đúng 1 văn bản và khóa vai trò ở **Bên A**.
   - Bắt buộc người ký vẽ chữ ký thực tế (tối thiểu số điểm nét vẽ) hoặc tải ảnh hợp lệ; khóa kích thước thật của Canvas trùng khớp khung hiển thị để không lệch nét và nén ảnh chữ ký dưới 100 KB.
   - Ký đóng dấu đỏ **Bên B** chỉ thực hiện được khi nhân sự nội bộ đã đăng nhập và có quyền `canSignSeal`.
   - Cổng QR chỉ tải đúng 1 thiết bị theo mã; nếu không tìm thấy sẽ hiển thị trạng thái **Mã thiết bị không tồn tại / không hợp lệ** (không lấy `assets[0]` làm mặc định) và ẩn thông tin người giữ nội bộ.

4. **Nghiệp vụ Kế toán, Phê duyệt Đa cấp, Điều hướng & Chất lượng Mã nguồn (Mục 7, 8, 9, 10, 11, 12, 15, 16, 17, 18, 20, 21, 22)**:
   - **Kế toán (Mục 7, 15, 20, 21)**: Chống cộng trùng `paidAmount` bằng kiểm tra idempotency theo mã phiếu và hợp đồng; hiển thị thông báo đúng theo kết quả trả về; chặn lập phiếu thu khi danh sách hợp đồng trống; kiểm tra đủ MST/SĐT/Người đại diện trước khi chuyển Báo giá sang Hợp đồng.
   - **Phê duyệt Đa cấp & Phân hệ Dữ liệu thật (Mục 10, 11, 12, 18)**: Lưu danh sách phê duyệt vào Firestore (`erp_approvals`), mỗi lần bấm duyệt chỉ duyệt đúng cấp hiện hành kèm thời gian thực `new Date()`; nối nút Yêu cầu Báo giá trên Website vào `QuoteRequestModal` và lưu thẳng vào `erp_leads`; đồng bộ `initialSerial` trong `SerialTraceModal` và tra cứu từ dữ liệu thiết bị thật; nối Phân hệ 02 (CMS), Phân hệ 14 (Bảo hành) và Cổng Khách hàng/Đối tác vào dữ liệu Firestore thật.
   - **Hiệu năng & Kiểm tra Kiểu (Mục 16, 17, 22)**: Bổ sung sắp xếp và chỉ mở listener khi đã xác thực; bật kiểm tra kiểu chặt chẽ trong `tsconfig.json` và dọn sạch các biến/props dư thừa.
