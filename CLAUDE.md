# MIG Enterprise Platform: hướng dẫn cho Claude

Ứng dụng React 19 + Vite 6 + Tailwind 4 + Firebase (Auth, Firestore, Storage). Gồm website công khai, cổng khách hàng/đối tác và khu quản trị nội bộ với các phân hệ ERP/CRM. Giao diện và nội dung viết bằng tiếng Việt.

## Quy trình làm việc của chủ repo (đọc trước khi sửa)

1. **Grok bot** sửa code và push thẳng lên GitHub (thường merge vào `main` qua PR).
2. Chủ repo vào **Google AI Studio**, kéo bản mới nhất từ GitHub về rồi **publish lên web thật**.
3. **Claude** sửa/nâng cấp trên nhánh riêng và mở PR.

Vì vậy `main` thay đổi thường xuyên trong lúc Claude đang làm, và PR rất hay bị xung đột. Quy tắc:

- **Luôn bắt đầu từ `main` mới nhất.** Clone mặc định là shallow, single-branch, nên dùng `git fetch origin main` rồi tạo nhánh từ `origin/main`.
- **Trước khi báo xong, và mỗi khi PR báo xung đột:** `git fetch origin main`, rồi `git merge origin/main` vào nhánh, gỡ xung đột và chạy lại toàn bộ kiểm tra bên dưới.
- **Không rebase, không amend, không force-push** lên nhánh đã đẩy. Chỉ thêm merge commit, để không làm hỏng code Grok/AI Studio đang dùng.
- **Khi gỡ xung đột, giữ thay đổi của cả hai phía.** Chỉ hỏi chủ repo khi hai bên sửa cùng một logic và chọn bên nào cũng làm mất hành vi.
- **Giảm vùng đụng nhau:** đặt logic mới vào **file mới** (ví dụ `src/utils/subsystemExport.ts`) và sửa ít nhất có thể trong các file lớn hay bị Grok sửa: `src/components/erp/SalesLifecycleManager.tsx`, `src/context/ERPContext.tsx`, `src/components/admin/AdminDashboard.tsx`.
- **Giữ PR nhỏ** để chủ repo merge sớm. PR để lâu sẽ dồn xung đột.
- **Sau khi merge PR**, nhắc chủ repo kéo bản mới nhất về AI Studio trước khi sửa hoặc publish ở đó. Nếu AI Studio đẩy ngược lên GitHub từ một bản cũ, nó có thể ghi đè các thay đổi đã merge.

## Lệnh

Lockfile của dự án là `bun.lock`. Nếu dùng `npm install`, **đừng commit** file `package-lock.json` sinh ra.

```bash
npm install                 # hoặc bun install
npx tsc --noEmit            # kiểm tra kiểu (npm run lint)
npx vite build              # build production
npm run test:rules          # test SLA + Firestore rules + Storage rules (cần Java; tự bật emulator)
```

Kiểm tra tự động trên GitHub nằm trong **một** workflow `mig-continuous-qa.yml` (bảng đối chiếu: `docs/qa/ci-gop-20261223.md`). Test bảo mật mới thì đặt vào `docs/qa/tests` hoặc nối vào `test:rules`, `test:grant`, **không tạo workflow riêng**: kho riêng tư tính tiền theo phút chạy.

`npm run test:rules` dùng các cổng 8080, 9099, 9199. Nếu đã có emulator chạy sẵn thì phải tắt trước.

Rules production **không** phát hành bằng Firebase CLI. `firebase deploy`, `firebase deploy --only storage` và `firebase deploy --only firestore` / `firestore:rules` đều bị cấm nếu không chủ đích: project dùng chung với ứng dụng khác. `.firebaserc` không có project mặc định — mọi lệnh CLI phải có `--project`. `firebase.json` trỏ Firestore tới CSDL có tên `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156` và Storage tới bucket `mig-enterprise-support` (target `mig-support`) để emulator nạp đúng rules. Người vận hành vẫn phát hành bằng script riêng.

Hàm chạy theo sự kiện (`onDocumentWritten`: `syncDeptChatRooms`, `syncDeptChatRoomsOnEmployee`, `keepCustomerSignature`, `syncErpUserAccess`) cần tài khoản dịch vụ của trigger có `roles/run.invoker` trên dịch vụ Cloud Run của chính hàm đó. `firebase deploy` không tự cấp cho tài khoản dịch vụ riêng: thiếu thì hàm bị 403 và không bao giờ chạy, dù deploy báo thành công. Sau khi phát hành hàm loại này, chạy `python3 scripts/check-event-triggers.py` (chỉ đọc) và cấp quyền theo lệnh nó in ra.

`getBlob` (mở tệp hỗ trợ và chứng từ đơn) cần CORS trên bucket `mig-enterprise-support` cho `https://mig-enterprise-platform-249132769799.asia-southeast1.run.app` và `https://mig-enterprise-platform.ai.studio`. Đặt CORS lúc deploy. Nếu trình duyệt chặn, giao diện báo lỗi tiếng Việt, không có link tải vĩnh viễn.

## Chạy thử app an toàn (không đụng Firebase thật)

`firebase-applet-config.json` trỏ tới **Firebase production**. Khi test giao diện, luôn dùng emulator:

```bash
npx firebase emulators:start --only auth,firestore,storage --project demo-mig-rules
VITE_USE_FIREBASE_EMULATOR=true npx vite --port=3000 --host=127.0.0.1
```

Tạo tài khoản thử trên Auth emulator. Gọi `accounts:signUp`, sau đó gọi `projects/leafy-summer-428518-c1/accounts:update` với header `Authorization: Bearer owner` để đặt `emailVerified: true`. Riêng tài khoản admin cần thêm `customAttributes` là `{"admin":true,"role":"SUPREME_ADMIN"}`.

- **Đăng nhập:** nút "Đăng nhập", chọn tab "Email & Mật Khẩu".
- **Chờ trang tải trong Playwright:** dùng `waitUntil: 'load'` cộng thêm vài giây chờ. Kết nối Firestore giữ mạng mở liên tục nên `networkidle` sẽ không bao giờ xong.

## Ghi chú kỹ thuật

- **Phân quyền:** quyền thật nằm ở `firestore.rules` (`isAdmin`, `isInternalStaff`, ...). Kiểm tra RBAC ở client (`ERPContext`) chỉ để hiển thị. Đổi rules thì phải thêm test vào `firestore.rules.test.ts`.
- **Dữ liệu seed:** dữ liệu trong `src/data/*` là **giả định**, không phải dữ liệu thật, và được đóng gói vào bundle công khai.
- **Truy vấn của khách:** khách chưa đăng nhập chỉ được truy vấn kèm điều kiện mà rules chứng minh được. Ví dụ `erp_cms_posts` phải có `where('status', 'in', [...])`, nếu không cả truy vấn bị từ chối.
- **Cổng khách hàng/đối tác:**
  - Tài khoản `accountKind: 'CUSTOMER'` không đồng bộ collection nội bộ trong `ERPContext`.
  - Hồ sơ khách được tra **sau khi đăng nhập Firebase** (bằng đúng email người dùng gõ), qua `findPortalCustomerByEmail` (`src/lib/portalCustomer.ts`, truy vấn `viewerEmails array-contains`).
  - Danh sách khách mẫu trong bộ nhớ chỉ được dùng làm dự phòng khi chạy emulator, **không bao giờ** trên production.
  - Tạo tài khoản đăng nhập bằng `scripts/provision-login.ts`. Script từ chối xác minh tài khoản đã tồn tại mà chưa xác minh (có thể do người lạ tự đăng ký trước). `--reset-existing` xóa tài khoản đó rồi tạo lại với UID mới.
  - Hợp đồng và phiếu bảo hành được `PartnerPortal` truy vấn theo `viewerEmails`.
  - Hồ sơ cũ thiếu `viewerEmails` thì bổ sung bằng `scripts/backfill-portal-emails.ts` (mặc định chỉ xem trước, cần `--apply` mới ghi).
- **`vite.config.ts`:**
  - Giữ nguyên phần `server` (HMR/watch do AI Studio điều khiển).
  - `manualChunks` dùng dạng hàm theo đường dẫn `node_modules`. Dạng object làm chunk `vendor-react` bị rỗng.
- **Tải theo nhu cầu:** `App.tsx` tải lười (lazy) `AdminDashboard`, `PartnerPortal` và các cổng ký số/QR để trang công khai nhẹ. Thêm màn hình lớn mới thì nên lazy-load tương tự.
