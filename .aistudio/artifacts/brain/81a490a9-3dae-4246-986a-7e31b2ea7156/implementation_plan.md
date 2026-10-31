# Kế Hoạch Khắc Phục Toàn Diện Theo Báo Cáo Xác Minh (`xac-minh-sua-loi-mig.md`)

Kế hoạch này giải quyết triệt để **5 nhóm ưu tiên trọng tâm** cùng toàn bộ các điểm còn tồn đọng trong báo cáo xác minh (`N1–N4`, `C1–C6`, `T1–T7`, `H1–H2`), đảm bảo **không thay đổi giao diện hay tính năng hiện có** của hệ thống.

---

## 1. Khóa chặt phân quyền `/admins` và `erp_users` trong `firestore.rules` (Xử lý N1, N2)

- **Chặn hoàn toàn Client tự ghi `/admins/{adminUid}`**:
  - Đổi rule tại `/admins/{adminUid}` thành `allow create, update, delete: if false;` để ngăn mọi hành vi tự nâng quyền từ phía trình duyệt.
  - Hàm `isAdmin()` kết hợp kiểm tra **Firebase Custom Claims** (`request.auth.token.admin == true` hoặc `request.auth.token.role == 'SUPREME_ADMIN'`), sự tồn tại của document `/admins/$(request.auth.uid)` (do Admin SDK/Console cấp), và email quản trị gốc đã xác thực (`request.auth.token.email_verified == true && request.auth.token.email == 'caoanh104@gmail.com'`).
- **Khóa trường nhạy cảm trên `/erp_users/{userId}`**:
  - Chỉ `isAdmin()` mới có quyền `create` hoặc `delete` hồ sơ nhân sự trong `erp_users`, hoặc cập nhật các trường phân quyền (`role`, `departmentCode`, `departmentName`, `entity`, `status`, `customSubsystems`).
  - Nhân sự thông thường khi đăng nhập chỉ được `update` đúng hồ sơ của chính mình (`userId == request.auth.uid` hoặc `resource.data.email == request.auth.token.email`) và **bắt buộc giữ nguyên** `role`, `departmentCode`, `departmentName`, `entity`, `status`, `customSubsystems` (chỉ được cập nhật thông tin cá nhân/trạng thái phiên như `lastLoginAt`, `loginCount`, `avatarUrl`, `notes`, `updatedAt`).

---

## 2. Xác thực Tài khoản Nghiêm ngặt & Loại bỏ Tự tạo User / Alias (Xử lý N3)

- **Bỏ hoàn toàn `createUserWithEmailAndPassword` khi đăng nhập thất bại**:
  - Trong `src/context/ERPContext.tsx`, khi `signInWithEmailAndPassword` trả về lỗi (`auth/user-not-found`, `auth/invalid-credential`, v.v.), hệ thống trả về thông báo lỗi xác thực rõ ràng, tuyệt đối không tự động tạo tài khoản Firebase Auth mới trên client.
  - Tài khoản nhân sự chỉ được khởi tạo bởi Quản trị viên (thông qua phân hệ Quản trị Nhân sự dùng secondary Firebase App instance để không làm gián đoạn phiên của Admin hoặc qua Admin SDK).
- **Loại bỏ alias `startsWith('caoanh104')`**:
  - Trong `resolveAuthorizedErpUser` (`src/context/ERPContext.tsx`), xóa bỏ điều kiện `clean.startsWith('caoanh104')` và chỉ đối khớp chính xác `email.toLowerCase().trim()` với danh sách tài khoản trong `erp_users`.

---

## 3. Cơ chế Token Ký số Ngẫu nhiên (`crypto`), Tách Collection Riêng & Kiểm tra Quyền Ký Đóng Dấu (Xử lý N4, C1, C6, T1)

- **Sinh Token ngẫu nhiên chuẩn mật mã (`crypto.getRandomValues`)**:
  - Thay thế hàm `generateDeterministicSignToken` bằng hàm sinh token ngẫu nhiên 192-bit sử dụng `window.crypto.getRandomValues(new Uint8Array(24))` (mã hóa hex/base64url không thể đoán trước).
- **Tách lưu trữ Token sang Collection riêng (`/erp_signing_tokens/{tokenId}`)**:
  - Không lưu hoặc trả `signToken` trực tiếp trong bản ghi công khai của `erp_quotes`, `erp_contracts`, hay `erp_assets`.
  - Khi phát hành link ký số hoặc mã QR tra cứu tài sản, hệ thống lưu bản ghi phiên ký/tra cứu tại `/erp_signing_tokens/{tokenId}` (với `tokenId` chính là chuỗi token ngẫu nhiên, chứa `docType`, `docId`, dữ liệu hiển thị cho khách/QR và trạng thái hiệu lực) kèm bản đồ quản lý nội bộ `/erp_signing_secrets/{docId}` (chỉ nội bộ được đọc).
  - Trên `/erp_signing_tokens/{tokenId}`: cấm tuyệt đối `allow list: if isSignedIn();` đối với khách vãng lai; khách bên ngoài chỉ có thể `get` khi biết chính xác `tokenId` (Capability URL) và chỉ được cập nhật chữ ký Bên A (`partyASignature`, `signedAt`, `status`).
- **Kiểm soát chặt cập nhật chữ ký Bên A & Quyền đóng dấu Bên B (`canSignSeal`)**:
  - Trên `OnlineSigningPortal.tsx`, khi khách hàng (Bên A) ký, client chỉ gửi đúng các trường được phép (`partyASignature`, `status`, `updatedAt`, `signToken`) thay vì gọi `upsertQuote`/`upsertContract` ghi đè toàn bộ object.
  - Khi cập nhật `erp_quotes` / `erp_contracts` từ luồng ký Bên A, `firestore.rules` xác thực token hợp lệ thông qua `exists(/databases/$(database)/documents/erp_signing_tokens/$(request.resource.data.signToken))` và kiểm tra khớp `docId`.
  - Khi ký đại diện Công ty (Bên B - `partyBSignature`), `firestore.rules` bắt buộc người dùng đã đăng nhập và có quyền ký đóng dấu (`isAdmin()`, custom claim `request.auth.token.canSignSeal == true`, hoặc hồ sơ `/erp_users/$(request.auth.uid)` / phòng ban được cấp `canSignSeal == true`).

---

## 4. Khóa `get` Công khai trên Báo giá/Hợp đồng/Tài sản & Bảo vệ Trường Kế toán (Xử lý C1, C2)

- **Gỡ bỏ `allow get: if true;` trên `erp_quotes`, `erp_contracts`, `erp_assets`**:
  - Toàn bộ thao tác `get` và `list` trên `erp_quotes`, `erp_contracts`, `erp_assets` yêu cầu `isSignedIn()` (nhân sự nội bộ).
  - Khách hàng ký hợp đồng/báo giá bên ngoài và người dùng quét QR thiết bị sẽ đọc dữ liệu trình chiếu thông qua document token tương ứng tại `/erp_signing_tokens/{tokenId}` (hoặc `/erp_public_Lookups/{tokenId}`), đảm bảo không ai có thể dò ID tuần tự (`BG-2026-001`, `HD-2026-001`) để xem trộm giá trị hợp đồng hay thông tin khách hàng.
- **Khóa quyền sửa `paidAmount` và `accountingStatus`**:
  - Trong `firestore.rules`, định nghĩa hàm `isAccountingOrAdmin()` (kiểm tra `isAdmin()`, custom claim `departmentCode == 'PHONG_TAI_CHINH_KE_TOAN'`, hoặc hồ sơ `/erp_users/$(request.auth.uid)` thuộc `PHONG_TAI_CHINH_KE_TOAN` / `BAN_GIAM_DOC`).
  - Mọi thao tác thay đổi `paidAmount` trên `erp_contracts` hoặc duyệt trạng thái thanh toán `accountingStatus` trên `erp_payments` đều bắt buộc thỏa mãn `isAccountingOrAdmin()`.

---

## 5. Bổ sung Rules & Lưu trữ Firestore cho `erp_customers`, 9 Sổ KD và Render Tab Pipeline `OPPORTUNITIES` (Xử lý C3, C4, C5, T2–T7, H1–H2)

- **Bổ sung Rules cho `erp_customers` và toàn bộ các sổ Kinh doanh (KD)**:
  - Cập nhật `firebase-blueprint.json`, `DRAFT_firestore.rules` và `firestore.rules` bổ sung đầy đủ schema validation & quyền truy cập cho:
    1. `erp_customers`
    2. `erp_sales_activities`
    3. `erp_price_policies`
    4. `erp_site_surveys`
    5. `erp_deployment_handovers`
    6. `erp_customer_care`
    7. `erp_sales_targets`
    8. `erp_commissions`
    9. `erp_maintenance_schedules`
    10. `erp_audit_logs`
  - Khắc phục cảnh báo ESLint `@firebase/security-rules/no-open-reads` tại `erp_cms_posts` để `npx eslint . --max-warnings 0` đạt 0 lỗi, 0 cảnh báo.
- **Đồng bộ Firestore thời gian thực cho các sổ KD trong `ERPContext.tsx`**:
  - Kích hoạt `subscribeErpCollection` và `saveErpDocument` cho cả 9 sổ KD nêu trên thay vì chỉ lưu trong RAM/localStorage.
- **Hiển thị Tab Pipeline Cơ hội (`OPPORTUNITIES`) trong `SalesLifecycleManager.tsx`**:
  - Bổ sung nhánh render khi `kd01SubView === 'OPPORTUNITIES'` (và hiển thị trong `'ALL'`) cho phép theo dõi phễu 6 bước B2B (`leadStage`), lọc theo giai đoạn, xem chi tiết giá trị dự kiến, xác suất chốt và chuyển đổi trạng thái trực tiếp.
- **Xử lý trọn vẹn các lỗi logic còn lại trong báo cáo**:
  - `convertQuoteToContract` (`ERPContext.tsx`): Kiểm tra bắt buộc `quote.status === 'APPROVED'` và kiểm tra an toàn mảng `quote.items` trước khi tạo hợp đồng.
  - `SerialTraceModal.tsx`: Đồng bộ prop `initialSerial` qua `useEffect` khi mở modal từ các thiết bị khác nhau.
  - `Header.tsx`: Kết nối sự kiện `onEntityChange` vào bộ chọn pháp nhân hoặc ẩn mũi tên nếu chỉ hiển thị tĩnh.
  - `CRMManager.tsx` & `FinanceManager.tsx`: Giới hạn input file import chỉ nhận `.csv`/`.tsv` và chỉnh lại thông báo toast khi tạo phiếu thu ở trạng thái chờ Kế toán đối soát.
  - Chuẩn hóa bộ test rules và kiểm tra toàn bộ bằng `npm run lint`, `npx eslint . --max-warnings 0`, `npm run build`, sau đó triển khai Firestore Rules và đẩy code lên GitHub (nếu đã cấu hình remote hoặc hướng dẫn kết nối GitHub repo).
