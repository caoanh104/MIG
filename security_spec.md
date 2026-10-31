# Đặc Tả Bảo Mật Firestore (Security Spec — MIG Enterprise Platform)

## 1. Xác thực & Quản trị Tối cao (Authentication & Supreme Admin)
- Mọi người dùng nội bộ phải xác thực qua **Firebase Authentication** (`request.auth != null`).
- Quyền Quản trị tối cao (`isAdmin()`) được kiểm tra thông qua sự tồn tại của document `/admins/$(request.auth.uid)` hoặc claim xác thực — **tuyệt đối không hardcode email cá nhân** trong `firestore.rules`.
- Cấm lưu trữ trường `password` trên bất kỳ document nào trong `/erp_users/{docId}` (`!('password' in request.resource.data)`).

## 2. Chống Giả mạo Khóa chính (ID Binding)
- Mọi thao tác `create` và `update` trên tất cả các collection đều bắt buộc kiểm tra `request.resource.data.id == docId` và không cho phép thay đổi `id` khi cập nhật.

## 3. Phân quyền Truy cập Collection Nội bộ vs. Công khai
- **Nhân sự & Phân quyền (`erp_users`, `erp_departments`, `erp_roles`)**:
  - Chỉ người dùng đã đăng nhập (`isSignedIn()`) mới được đọc (`get`, `list`).
  - Chỉ Admin (`isAdmin()`) hoặc chủ tài khoản hợp lệ mới được tạo/cập nhật; chỉ Admin được xóa (`delete`).
- **Báo giá & Hợp đồng (`erp_quotes`, `erp_contracts`)**:
  - `list` và `create`: Chỉ dành cho người dùng nội bộ đã đăng nhập (`isSignedIn()`).
  - `get`: Cho phép tra cứu đơn lẻ qua ID để phục vụ cổng ký số có `signToken`.
  - `update`: Cho phép nhân sự nội bộ cập nhật, hoặc khách hàng bên ngoài cập nhật chữ ký Bên A (`partyASignature`) khi gửi kèm đúng `signToken` khớp với `resource.data.signToken` và không tự ý sửa đổi giá trị tiền tệ hay chữ ký Bên B.
  - `delete`: Chỉ dành cho `isAdmin()`.
- **Tài sản (`erp_assets`)**:
  - `get`: Cho phép tra cứu đơn lẻ để xác thực bảo hành QR.
  - `list`, `create`, `update`: Yêu cầu `isSignedIn()`.
  - `delete`: Yêu cầu `isAdmin()`.
- **Khách hàng tiềm năng & Yêu cầu bảo hành (`erp_leads`, `erp_warranty_tickets`)**:
  - Cho phép khách hàng công khai gửi yêu cầu mới (`create`) với kiểm tra kích thước và kiểu dữ liệu nghiêm ngặt.
  - `read`, `update`: Yêu cầu `isSignedIn()`.
  - `delete`: Yêu cầu `isAdmin()`.
- **Tài chính, Phụ lục, Nghiệm thu, Đề nghị thanh toán, Thanh lý, Sổ cái, Nhân sự, Dự án, Kho, Phê duyệt, Nhật ký (`erp_payments`, `erp_annexes`, `erp_acceptances`, `erp_payment_requests`, `erp_liquidations`, `erp_finance_entries`, `erp_employees`, `erp_projects`, `erp_inventory`, `erp_approvals`, `erp_login_logs`)**:
  - `read`, `create`, `update`: Yêu cầu `isSignedIn()`.
  - `delete`: Yêu cầu `isAdmin()`.
- **Nội dung CMS (`erp_cms_posts`)**:
  - `read`: Công khai cho khách truy cập website.
  - `create`, `update`: Yêu cầu `isSignedIn()`.
  - `delete`: Yêu cầu `isAdmin()`.
