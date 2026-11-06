# Kiểm thử giao diện: Kiểm soát tài liệu kỹ thuật

Thư mục `docs/qa/tests` có các bài kiểm tra rules và hàm thuần, không có trình chạy trình duyệt. Các bước dưới đây chạy tay trên emulator (theo `CLAUDE.md`). Không dùng Firebase production.

## Chuẩn bị

```bash
npx firebase emulators:start --only auth,firestore,functions,storage --project leafy-summer-428518-c1
```

Tạo user trên Auth emulator, xác minh email, và với tài khoản quản trị đặt custom claims `{"admin":true,"role":"SUPREME_ADMIN"}`.

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/seed-doc-register.ts --entity=MIG --init-settings --apply
VITE_USE_FIREBASE_EMULATOR=true npx vite --port=3000 --host=127.0.0.1
```

## Các bước

1. Đăng nhập quản trị. Mở phân hệ **Kiểm soát tài liệu kỹ thuật**. Vào **Cài đặt**, gán một nhân sự làm thư ký, một nhân sự khác (không phải người sẽ lập phiên bản) làm người duyệt nhóm `01`. Lưu.
2. Danh mục có 72 dòng. Gõ `KH`, chọn thư mục `01.3`, trạng thái **Chưa có phiên bản**. Bảng còn KH-04. Đường dẫn có `doc=KH-04` khi mở dòng. **Xuất CSV** chứa đúng các dòng đang lọc.
3. Mở KH-04. **Tạo phiên bản mới**. Rev A được điền sẵn. Nhập lý do. Kéo một file ZIP và một file CSV đúng hạn mức. Thấy SHA-256 ghi «chưa xác minh». Lưu nháp rồi **Gửi ban hành** với ngày hiệu lực hôm nay.
4. Đăng nhập người duyệt. Trong phân hệ 19 (và tab **Chờ tôi duyệt**) phê duyệt phiếu «Ban hành KH-04 Rev A». Danh mục hiện **Ban hành**.
5. Người lập tạo Rev B, gửi ban hành. Sau khi duyệt, Rev A chuyển **Hết hiệu lực**, Rev B là bản hiện hành.
6. Với tài liệu nhóm `01` đã đặt phòng được xem tệp, đăng nhập nhân sự phòng khác. Bấm **Mở** hoặc **Tải**: thông báo «Bạn không được xem tệp này.»

Nhân sự MVN không thấy sổ MIG. Người dùng liên pháp nhân đổi được pháp nhân trên bộ lọc.
