# Kiểm soát tài liệu kỹ thuật

Phân hệ 21 lưu sổ đăng ký và phiên bản trên CSDL Firestore có tên `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`. Tệp nằm ở bucket `mig-enterprise-support`, tiền tố `mig-docs/`. Storage rules không đọc được CSDL có tên, nên quyền mở/tải tệp là claim 10 phút do `grantDocFile` ghi.

Người duyệt, thư ký tài liệu, vai trò Điều hành sản xuất (Anh Phong) và Kế toán trưởng Meritronics Sài Gòn (Anh Giang) nằm trong `erp_settings/doc-control-{MIG|MVN|MSG}`. Không gán cứng một người trong mã nguồn.

## Tài khoản dịch vụ

Giữ nguyên `mig-upload-grant@leafy-summer-428518-c1.iam.gserviceaccount.com` cho `grantDocFile` (đọc Firestore, ghi custom claim, cùng quyền `roles/datastore.viewer` và `roles/firebaseauth.admin` như hiện tại).

Tạo thêm `mig-doc-control@leafy-summer-428518-c1.iam.gserviceaccount.com` cho các hàm đổi trạng thái:

- `roles/datastore.user` với điều kiện chỉ CSDL có tên ở trên. Không cấp quyền CSDL `(default)`.
- `roles/firebaseauth.viewer` để `getUserByEmail` khi lập danh sách người duyệt. Không cấp `roles/firebaseauth.admin`.

Ví dụ điều kiện IAM (resource name của CSDL có tên):

```text
resource.name == "projects/leafy-summer-428518-c1/databases/ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156"
|| resource.name.startsWith("projects/leafy-summer-428518-c1/databases/ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156/documents/")
```

## Hàm (codebase `mig`, vùng `asia-southeast1`)

| Hàm | Tài khoản | Việc |
|---|---|---|
| `grantDocFile` | `mig-upload-grant` | Claim `migDocUp` / `migDocRd` 10 phút |
| `submitDocRevision` | `mig-doc-control` | Trình thử nghiệm hoặc ban hành, tạo phiếu duyệt |
| `decideDocApproval` | `mig-doc-control` | Duyệt hoặc trả lại, kích hoạt nếu đã tới ngày hiệu lực |
| `obsoleteDocRevision` | `mig-doc-control` | Thu hồi bản thử nghiệm hoặc bản ban hành |
| `activateDueDocRevisions` | `mig-doc-control` | Mỗi ngày 00:10 giờ Việt Nam, kích hoạt bản đã tới ngày |

Khi khóa hoặc hạ quyền, `syncErpUserAccess` gỡ `migDocUp`, `migDocUpExp`, `migDocRd`, `migDocRdExp` cùng các claim tải tệp khác.

## Thứ tự phát hành

1. Tạo tài khoản `mig-doc-control` và gán hai role ở trên.
2. Phát hành đúng các hàm mới, không phát hành hàm khác:

```bash
npm --prefix functions ci
npm --prefix functions run build
firebase deploy --only functions:mig:grantDocFile,functions:mig:submitDocRevision,functions:mig:decideDocApproval,functions:mig:obsoleteDocRevision,functions:mig:activateDueDocRevisions --project leafy-summer-428518-c1
```

3. Người vận hành phát hành Firestore rules cho CSDL có tên và Storage rules cho bucket `mig-enterprise-support`, cùng `firestore.indexes.json`. Không dùng `firebase deploy` trỏ CSDL `(default)` hay bucket mặc định. `firebase.json` giữ target `mig-support` và database id có tên.
4. Nạp danh mục (chỉ metadata, 72 dòng, không phiên bản):

```bash
npx tsx scripts/seed-doc-register.ts --entity=MIG
npx tsx scripts/seed-doc-register.ts --entity=MIG --init-settings --apply --confirm-project=leafy-summer-428518-c1
```

`--entity` là bắt buộc vì pháp nhân sở hữu danh mục do người vận hành chọn. Không có `--apply` thì script chỉ in. Trên emulator (`FIRESTORE_EMULATOR_HOST`) không cần `--confirm-project`.
5. Ban Giám đốc mở Cài đặt trong phân hệ, gán thư ký tài liệu, người duyệt theo nhóm thư mục, và hồ sơ cho hai vai trò ở trên.
6. Kéo bản đã merge về Google AI Studio rồi mới publish web.

## Rules

Mỗi khối mới đếm `get`/`exists` tối đa 7. Bảng nằm trong comment phía trên `docActor()` trong `firestore.rules`. Storage rules cho `mig-docs/` không gọi Firestore.

## Tệp mồ côi

`scripts/list-orphan-support-files.ts` liệt kê thêm object `mig-docs/` không có trong `files` của phiên bản. Chỉ liệt kê, không xóa.
