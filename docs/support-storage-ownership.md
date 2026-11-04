# Tệp đính kèm phiếu hỗ trợ

Storage rules không gọi `firestore.get` hay `firestore.exists`. MIG dùng CSDL Firestore có tên `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`, còn Storage rules chỉ đọc được CSDL mặc định.

## Cách cấp quyền

1. Ứng dụng tạo phiếu `support_tickets/{ticketId}` trước.
2. Hàm callable `grantSupportUpload` (Cloud Functions v2, vùng `asia-southeast1`, codebase `mig`) đọc đúng CSDL có tên.
3. Hàm chỉ ghi claim khi phiếu tồn tại, email đã xác minh, hồ sơ không bị khóa, và người gọi là người gửi, người được giao, hoặc support/admin.
4. Claim `migUploadTicket` + `migUploadExp` sống 10 phút. Mọi claim khác (admin, role, migStaff, passwordResetRequired, ...) được giữ nguyên.
5. Client làm mới token rồi tải lên `mig-support/{ticketId}/{uid}/{fileId}`.
6. Client ghi đường dẫn vào trường `attachments` của phiếu. Rules Firestore chỉ cho người gửi, người được giao hoặc support/admin thêm đường dẫn đúng dạng `mig-support/{mã phiếu}/{uid của người gọi}/...`.
7. Giao diện chỉ hiện đường dẫn đã ghi trên phiếu. Tin nhắn cũ dạng `mig-support/{mã}/{tệp}` (không có uid) vẫn đọc được.

Nếu hàm chưa được triển khai, ứng dụng báo: «Chưa bật dịch vụ cấp quyền tải tệp» và không tải thẳng lên bucket.

## Rules Storage

- Create cần email đã xác minh hoặc claim support/admin, tài khoản không khóa, claim còn hạn và khớp mã phiếu, `uid` trên đường dẫn bằng `request.auth.uid`, đúng loại tệp, dung lượng lớn hơn 0 và nhỏ hơn 100 MB, metadata `uploaderUid` và `ticketId`.
- Đường dẫn hai đoạn cũ chỉ đọc (và admin xóa). Không tạo mới.
- Không sửa metadata.

## Rủi ro còn lại

Trong 10 phút sau khi được cấp quyền cho một phiếu thật, người đó vẫn có thể tải thêm tệp vào thư mục uid của mình rồi không ghi đường dẫn vào phiếu. Những tệp đó không hiện trên giao diện. Không cấp được quyền cho mã phiếu không tồn tại.

Script `scripts/list-orphan-support-files.ts` chỉ liệt kê tệp `mig-support/` không nằm trên phiếu hoặc tin nhắn. Không xóa. Chưa chạy script này trên dữ liệu thật trong thay đổi này. Xem danh sách rồi xóa tay trên console nếu chắc chắn.

## Triển khai

Chỉ hàm của codebase `mig`. Không triển khai hàm khác.

```bash
npm --prefix functions ci
npm --prefix functions run build
firebase deploy --only functions:mig:grantSupportUpload --project leafy-summer-428518-c1
firebase deploy --only firestore:rules --project leafy-summer-428518-c1
```

`storage.rules` phải được đẩy riêng lên bucket `mig-enterprise-support`. Không khai báo block `storage` trong `firebase.json`: bucket mặc định đang dùng chung, và rules này khóa mọi đường dẫn ngoài `mig-support`.

Thứ tự: hàm trước, rules sau, rồi publish lại bản web. Rules mới từ chối tải lên nếu chưa có claim.

Tài khoản chạy Cloud Functions thế hệ 2 (mặc định `PROJECT_NUMBER-compute@developer.gserviceaccount.com`) cần:

- `roles/datastore.viewer` để đọc `support_tickets` và `erp_users` trên CSDL có tên
- `roles/firebaseauth.admin` để đọc user và `setCustomUserClaims`

Người deploy cần quyền triển khai Cloud Functions và `roles/iam.serviceAccountUser` trên tài khoản chạy hàm. `firebaseauth.admin` cho phép sửa claim của user trong project; hàm chỉ thêm hai khóa `migUpload*` sau khi gộp claim hiện có.

```bash
gcloud projects add-iam-policy-binding leafy-summer-428518-c1 \
  --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/datastore.viewer"

gcloud projects add-iam-policy-binding leafy-summer-428518-c1 \
  --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/firebaseauth.admin"
```

Project cần gói Blaze vì Cloud Functions. Bản sửa đầy đủ là hàm này. Không dùng `firestore.get` trong Storage rules.
