# Tệp đính kèm phiếu hỗ trợ

Storage rules không gọi `firestore.get` hay `firestore.exists`. MIG dùng CSDL Firestore có tên `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`, còn Storage rules chỉ đọc được CSDL mặc định.

## Cách cấp quyền

1. Ứng dụng tạo phiếu `support_tickets/{ticketId}` trước.
2. Hàm callable `grantSupportUpload` (Cloud Functions v2, vùng `asia-southeast1`, codebase `mig`) đọc đúng CSDL có tên.
3. Hàm chỉ ghi claim khi phiếu tồn tại và chưa đóng (phiếu `CLOSED` vẫn mở với support/admin), email đã xác minh, hồ sơ nhân sự không bị khóa, và người gọi là người gửi, người được giao, hoặc support/admin. Hồ sơ lấy ở `erp_users/{uid}` trước; nếu không có hồ sơ nhân sự thì theo `erp_user_by_email/{email}.profileId` (ví dụ `usr-mvn-…`).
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
```

Rules Firestore và Storage của MIG không phát hành bằng `firebase deploy --only firestore:rules` hay `firebase deploy --only storage`. `firebase.json` không khai báo `database`, nên CLI ghi Firestore vào CSDL `(default)` của ứng dụng khác trên cùng project. Mục `storage` (target `mig-support`, bucket `mig-enterprise-support`) chỉ để emulator nạp `storage.rules`; lệnh deploy storage của CLI vẫn không được dùng. Người vận hành phát hành bằng script riêng: Firestore lên CSDL có tên, Storage lên đúng bucket hỗ trợ. Không đẩy `storage.rules` lên bucket mặc định, vì rules khóa mọi đường dẫn ngoài `mig-support`.

Khi phát hành Storage, đặt CORS cho bucket `mig-enterprise-support` với origin `https://mig-enterprise-platform-249132769799.asia-southeast1.run.app` và `https://mig-enterprise-platform.ai.studio`. Client mở tệp bằng `getBlob`; thiếu CORS thì giao diện báo «Không mở được tệp…», không phát link bearer.

Thứ tự: hàm trước, rồi người vận hành phát hành rules Firestore lên CSDL có tên và rules Storage lên bucket `mig-enterprise-support`, sau đó publish lại bản web. Rules mới từ chối tải lên nếu chưa có claim.

Hàm chạy bằng tài khoản riêng `mig-upload-grant@leafy-summer-428518-c1.iam.gserviceaccount.com`, không dùng tài khoản Compute mặc định.

- `roles/datastore.viewer` — đọc `support_tickets`, `erp_users`, `erp_user_by_email`. Nên gắn điều kiện đúng CSDL có tên, không phải toàn project.
- `roles/firebaseauth.admin` — `getUser` và `setCustomUserClaims`. Quyền này là cấp project; hàm chỉ thêm hai khóa `migUpload*` sau khi gộp claim hiện có.

Người deploy cần quyền triển khai Cloud Functions và `roles/iam.serviceAccountUser` trên tài khoản `mig-upload-grant`.

```bash
gcloud iam service-accounts create mig-upload-grant \
  --project=leafy-summer-428518-c1 \
  --display-name="MIG support upload grant"

gcloud projects add-iam-policy-binding leafy-summer-428518-c1 \
  --member="serviceAccount:mig-upload-grant@leafy-summer-428518-c1.iam.gserviceaccount.com" \
  --role="roles/datastore.viewer" \
  --condition="expression=resource.name==\"projects/leafy-summer-428518-c1/databases/ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156\" || resource.name.startsWith(\"projects/leafy-summer-428518-c1/databases/ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156/\"),title=mig-named-firestore"

gcloud projects add-iam-policy-binding leafy-summer-428518-c1 \
  --member="serviceAccount:mig-upload-grant@leafy-summer-428518-c1.iam.gserviceaccount.com" \
  --role="roles/firebaseauth.admin"
```

Project cần gói Blaze vì Cloud Functions. Bản sửa đầy đủ là hàm này. Không dùng `firestore.get` trong Storage rules.
