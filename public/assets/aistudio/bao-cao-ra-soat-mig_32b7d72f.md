# Báo cáo rà soát MIG Enterprise Platform

Ngày rà soát: 31/10/2026. Phạm vi: toàn bộ mã trong repo (React/Vite/TypeScript, Firebase/Firestore, cổng ký số và QR). Chế độ chỉ đọc: không sửa mã nguồn, không commit, không mở pull request.

## Tóm tắt

Nền tảng biên dịch được, nhưng lớp bảo vệ dữ liệu ERP gần như không có hiệu lực. `firestore.rules` đang cho phép khách ẩn danh đọc, ghi và xóa toàn bộ hợp đồng, công nợ, nhân sự, tài sản và cả mật khẩu tài khoản. Emulator xác nhận các thao tác đó thành công. Đăng nhập, phân quyền và “ký số đóng dấu đỏ” chỉ nằm trên trình duyệt: mật khẩu mặc định nằm trong source và trong bundle, link ký công khai cho phép chọn tư cách Bên B và đóng dấu mà không cần danh tính. Nhiều phân hệ (CMS, phê duyệt, cổng khách hàng, yêu cầu báo giá, xuất Excel/PDF) hiển thị thành công nhưng không ghi dữ liệu thật.

Ưu tiên xử lý: khóa rules theo danh tính và vai trò, bỏ mật khẩu khỏi client/Firestore, gắn token một lần cho cổng ký và QR, rồi mới sửa các lỗi nghiệp vụ kế toán và điều hướng.

## Kết quả build, type-check, lint, test

| Lệnh | Kết quả |
| --- | --- |
| Cài đặt | `bun` không có trên máy. `npm install` thành công (423 gói). Cảnh báo `EBADENGINE`: `@firebase/*` yêu cầu Node `>=24.12.0`, môi trường đang chạy Node `v22.23.4`. |
| `npx tsc --noEmit` | Thoát 0, không lỗi. `tsconfig.json` không bật `strict`, `noUnusedLocals`, `noImplicitAny`. Kết quả xanh không chứng minh an toàn kiểu. |
| `npm run lint` | Chính là `tsc --noEmit`, thoát 0. |
| `npx eslint . --max-warnings 0` | Thoát 0. Cấu hình `eslint.config.js` chỉ gắn plugin Firebase Rules, không lint TypeScript/React. Plugin không bắt được rules mở. |
| `npx vite build` | Thoát 0. Cảnh báo chunk: `dist/assets/index-BWhy5cuz.js` **2.717,93 kB** (gzip 725,02 kB), vượt ngưỡng 500 kB. CSS 161,45 kB. |
| `firestore.rules.test.ts` | Không phải test chạy được: không có `describe`/`it`, không có `@firebase/rules-unit-testing`, không có script test trong `package.json`. Đã chạy bộ case tương đương trên Firestore Emulator (Java 21, emulator v1.19.8) ngoài repo. |

Kết quả emulator trên **`firestore.rules` (đang dùng)**, ngữ cảnh chưa đăng nhập:

- ALLOW: `get` `erp_users/usr-supreme-caoanh`; `list` hợp đồng `limit 500`; `list` user `limit 1000`; `list` phiếu thu không `limit`; tạo khách hàng tối thiểu; tạo user kèm `password` và `role: SUPREME_ADMIN`; `set` hợp đồng; `delete` hợp đồng; `delete` user; tạo `erp_price_policies` chỉ với `{id}`; `list` `erp_audit_logs`.
- DENY: collection lạ `shadow_collection`; báo giá thiếu field; `value` là chuỗi; tên khách 500 ký tự; số tiền âm; `progress` 250; `estimatedValue` boolean; tài sản thiếu `assetCode`; nhân sự thiếu `code`; `entity` dài 50; document id 150 ký tự.

**`DRAFT_firestore.rules`:** `list` bị DENY (kể cả `limit 500`), nên listener của app sẽ gãy nếu deploy bản nháp. `get` / `create` / `update` / `delete` ẩn danh vẫn ALLOW giống bản đang dùng. Collection KD (`erp_price_policies`, `erp_audit_logs`, …) bị DENY vì bản nháp chưa khai báo. 12 case “dirty dozen” đều DENY đúng kỳ vọng, nhưng bộ test không có case nào cấm đọc/xóa dữ liệu hợp lệ.

Khóa Gemini **không** có trong source hay bundle. `@google/genai` được khai báo trong `package.json` nhưng không file nào import. Không có `server.js`. `metadata.json` vẫn khai báo `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`.

`npm audit` (production): 5 lỗ hổng mức high. `xlsx@0.18.5` — prototype pollution (GHSA-4r6h-8v6p-xvw6) và ReDoS (GHSA-5pgg-2g8v-p4x9), không có bản vá trên nhánh Community. `@grpc/grpc-js` qua `firebase` (GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4): chủ yếu ảnh hưởng tiến trình Node dùng gRPC, ít ảnh hưởng bundle trình duyệt.

Mật khẩu `Caoanh@104` xuất hiện trong bundle production (`dist/assets/index-BWhy5cuz.js`, 3 chỗ khớp).

---

## Nghiêm trọng

### 1. Rules cho phép ẩn danh đọc, ghi và xóa toàn bộ ERP

- **File:** `firestore.rules` dòng 121–131 (mẫu lặp lại ở 133–285); `isAdmin` dòng 22–27; `isValidUserAccount` dòng 96–104; `isValidSalesRecord` dòng 203–208.
- **Sai:** Với mọi collection ERP, `allow get` chỉ cần id hợp lệ. `allow list` là `isSignedIn() || request.query.limit == null || request.query.limit <= 1000 || …`. Vế `limit == null` và `limit <= 1000` đúng với mọi query của app (`src/lib/firebase.ts` dòng 272 dùng `limit` tối đa 1000) và cả query không limit. `allow create, update` không kiểm tra `request.auth`. `allow delete: if isValidId(...) || isAdmin()` đúng với mọi id hợp lệ, nên nhánh `isAdmin()` không bao giờ cần tới. `isValidUserAccount` cho phép field `password`. `isValidSalesRecord` chỉ bắt buộc `id`. Không có `hasOnly`, không bắt `data.id == id` trên path.
- **Tác động:** Bất kỳ ai có `firebase-applet-config.json` (project `leafy-summer-428518-c1`, database id dòng 6, API key dòng 4 — key này nằm trong bundle vì `src/lib/firebase.ts` dòng 16 import JSON) đều đọc được khách hàng, báo giá, hợp đồng, công nợ, lương/nhân sự, tài sản, nhật ký đăng nhập, hoa hồng, và sửa hoặc xóa chúng. Emulator đã chứng minh xóa user và tạo `SUPREME_ADMIN` kèm mật khẩu.
- **Cách sửa:** Default-deny. `get` cổng ký/QR chỉ đúng một document, kèm token không đoán được lưu server-side, field chữ ký được whitelist. `list` chỉ user đã đăng nhập và đúng vai trò. `delete` chỉ admin. Cấm field `password`. Bỏ email cá nhân cứng trong rules. So khớp `request.resource.data.id == id`.

### 2. Mật khẩu mặc định nằm trong source, bộ nhớ và Firestore

- **File:** `src/data/rbacSeedData.ts` dòng 62–82 (và 88, 108, 128, 147, 166, 185, 204: mọi trưởng phòng dùng `Mig@2026`); `src/context/ERPContext.tsx` dòng 195–211, 258–263, 707–757; `src/components/erp/RBACAccessManager.tsx` dòng 107, 127, 502–541.
- **Sai:** Tài khoản `admin` / `caoanh104@gmail.com` gắn mật khẩu `Caoanh@104`. `normalizeCollectionItemInMemory` tự điền lại mật khẩu mặc định nếu document thiếu password. Đăng nhập so khớp chuỗi trên client rồi `saveErpDocument('erp_users', …)` ghi plaintext lên Firestore. UI phân hệ 20 có nút “Hiện” mật khẩu. Chữ ký phiên `computeSessionSignature` là hash `Math.imul` với hằng `MIG_SEC_2026` ngay trong client; lúc mở app, chữ ký được kiểm với `INITIAL_USERS` (dòng 320–333), không phải với bản ghi server.
- **Tác động:** Đọc repo hoặc file JS đã build là đăng nhập được tài khoản tối cao và toàn bộ trưởng phòng. Phiên trong `localStorage` (`mig_erp_authenticated_session_v4`) giả mạo được. Khóa brute-force phía dưới không có ý nghĩa khi mật khẩu đã công khai.
- **Cách sửa:** Chỉ dùng Firebase Auth (Google hoặc email link). Không lưu password. Xóa mật khẩu khỏi seed, bundle và document hiện có. Phiên do Auth quản lý. Thu hồi và đổi mọi mật khẩu đã lộ.

### 3. Cổng ký công khai đóng dấu đỏ Bên B và thanh lý hợp đồng không cần danh tính

- **File:** `src/components/erp/OnlineSigningPortal.tsx` dòng 119–121, 217–274, 286–370, 665–673; `src/context/ERPContext.tsx` dòng 342–367, 1323–1337; `src/components/erp/BusinessLegalManager.tsx` dòng 179–200 và 236–248; `firestore.rules` dòng 140–152.
- **Sai:** Link chỉ là `?contractSignId=` / `?quoteSignId=` / `liquidationSignId` không có token. Người mở link tự chọn “Bên A” hoặc “Bên B”. Nếu không vẽ canvas, hệ thống vẫn tự sinh chữ ký và con dấu (`usedMethod = 'auto'`). Ký báo giá đặt `status: 'APPROVED'` dù mới một bên ký. Ký đề nghị thanh toán đặt `APPROVED`. Ký thanh lý đặt `status: 'liquidated'`. `setDoc(..., { merge: true })` ghi cả document, không chỉ field chữ ký, và nuốt lỗi (dòng 380–382) nên người dùng không thấy thất bại. Tạo báo giá/hợp đồng trong nội bộ đã gắn sẵn `partyBSignature` đóng dấu đỏ và báo giá ở trạng thái `APPROVED`.
- **Tác động:** Người có link (hoặc đoán id `ct-…`, `qt-…`) tạo văn bản trông như công ty đã ký và đóng dấu, duyệt thanh toán, thanh lý hợp đồng. Đây là ảnh ký, không phải chữ ký số theo nghĩa chứng thư số.
- **Cách sửa:** Tách link một lần, hết hạn, gắn đúng vai trò (khách chỉ Bên A). Bên B chỉ ký khi user nội bộ có `canSignSeal` đã xác thực. Không tự ký khi canvas trống. Không đổi trạng thái pháp lý chỉ vì một ảnh PNG. Lưu hash tài liệu và audit bất biến. Rules chỉ cho sửa các field chữ ký của đúng document.

### 4. Phân quyền chỉ là trạng thái React; tự nâng quyền và xóa user không bị chặn ở hàm ghi

- **File:** `src/context/ERPContext.tsx` dòng 536–575, 683–693, 1297–1298; `src/components/admin/AdminDashboard.tsx` dòng 111–112, 360–396; `src/components/erp/RBACAccessManager.tsx` dòng 704–710; `src/data/rbacSeedData.ts` dòng 261–266 so với chỗ không đọc `canSignSeal` (chỉ ghi ở `RBACAccessManager.tsx` dòng 235–248 và type `src/types/erp.ts` dòng 929–932).
- **Sai:** `isSupremeAdmin` đúng khi email là `caoanh104@gmail.com`, cả biến thể thiếu chữ `gmai.com`, hoặc `role === 'SUPREME_ADMIN'`. `upsertUserAccount` cho phép sửa chính mình toàn bộ object, gồm `role`. Nếu `currentUser` null, điều kiện từ chối không chạy. `deleteDocById` không kiểm tra vai trò; nút xóa ở phân hệ 20 không gọi kiểm tra `isSupremeAdmin` (khác với khóa tài khoản ở dòng 187). Banner “chưa được cấp” vẫn render nguyên module bên dưới. Phân hệ 20 luôn được tính là có quyền (`=== '20_QUAN_TRI_HE_THONG' || …`). Mọi user `PHONG_KINH_DOANH` bị cộng đủ KD01–KD11 dù ma trận phòng đã gỡ (dòng 554–558). Cờ `canSignSeal` / `canApprove` / `canCreateEdit` chỉ hiện trên UI, không được hàm ký hay hàm ghi tham chiếu.
- **Tác động:** Nhân viên thường mở được tài chính, RBAC, ký đóng dấu. Một user đã đăng nhập đổi `role` của chính mình thành `SUPREME_ADMIN` và xóa tài khoản khác. Kết hợp mục 1, cùng việc đó làm được từ REST mà không cần UI.
- **Cách sửa:** Custom claims hoặc collection `admins` chỉ Admin SDK ghi. Mọi mutation kiểm tra claim. Ẩn và không mount module khi thiếu quyền. Bỏ ngoại lệ phân hệ 20. Đọc cờ `canSignSeal` trước khi ký. Bỏ cộng quyền theo tên phòng.

### 5. Mọi khách mở trang đều subscribe và có thể seed mật khẩu cùng dữ liệu ERP

- **File:** `src/context/ERPContext.tsx` dòng 438–474 (user, quyền phòng, và khi có query ký/QR thì cả quotes, contracts, assets); dòng 481–527 (khi đã “đăng nhập” thì 17 collection).
- **Sai:** Effect đầu không cần `currentUser`. Collection rỗng thì `saveErpDocumentsBatch` ghi `INITIAL_USERS` (kèm mật khẩu) lên Firestore. Cổng ký subscribe cả `erp_quotes` và `erp_contracts` (tối đa 500), cổng QR subscribe cả `erp_assets`. Snapshot lỗi thì `handleFirestoreError` throw (`src/lib/firebase.ts` dòng 49–67 và 282–284).
- **Tác động:** Lần đầu mở site, hoặc sau khi ai đó xóa hết document (mục 1 cho phép), trình duyệt khách ghi lại bộ tài khoản mặc định. Link ký tải danh sách hợp đồng/báo giá về máy khách. Nếu deploy `DRAFT_firestore.rules`, `list` bị từ chối và listener ném exception.
- **Cách sửa:** Seed một lần bằng Admin SDK. Cổng công khai chỉ `get` đúng một id đã ký token. Listener lỗi thì set trạng thái lỗi, không throw.

### 6. QR tài sản xác nhận nhầm thiết bị và công bố người giữ

- **File:** `src/components/erp/AssetQRVerificationPortal.tsx` dòng 32–41, 93–108, 114–133; `src/context/ERPContext.tsx` dòng 472–474, 1340–1342.
- **Sai:** Không thấy mã thì lấy `assets[0]` và vẫn hiện “Thiết bị đã xác thực trên Cơ sở dữ liệu Firestore MIG”, kèm serial, người giữ, chức danh, vị trí. Mảng rỗng thì `asset.assetCode` ném lỗi. Query `?assetVerify=` không có bí mật. Dữ liệu là cả collection (limit 500, không `orderBy`), không phải một document.
- **Tác động:** QR sai hoặc id không nằm trong 500 bản ghi đầu vẫn ra thiết bị khác với dấu “đã xác thực”. Thông tin nội bộ tài sản và nhân sự ra công khai. App có thể crash khi không còn tài sản nào.
- **Cách sửa:** `get` theo id, không fallback. Thiếu document thì màn hình “không hợp lệ”. Chỉ trả field công khai (mã, tên, tình trạng bảo hành). Ẩn người giữ khỏi portal công khai.

---

## Cao

### 7. Công nợ bị cộng trùng và thông báo xác nhận giả

- **File:** `src/context/ERPContext.tsx` dòng 1026–1090 và 1094–1181; `src/components/erp/FinanceManager.tsx` dòng 65–89; `src/components/erp/SalesLifecycleManager.tsx` dòng 1657–1694.
- **Sai:** Điều kiện chống trùng chỉ `return` khi trùng **và** đúng id đã `CONFIRMED_BY_ACCOUNTING`. Trùng mã phiếu + hợp đồng + số tiền nhưng khác id vẫn cộng `paidAmount` lần nữa. Hai lần gọi trước khi state kịp cập nhật cùng đọc `paidAmount` cũ (mất cập nhật). `confirmPaymentByAccounting` trả `false` khi không đủ quyền hoặc đã xác nhận, nhưng `handleAccountingConfirmPayment` bỏ qua giá trị trả về và luôn toast “Kế toán đã xác nhận”. Phiếu thu phân hệ 15 luôn toast “tự động trừ công nợ” kể cả khi user không thuộc kế toán (`canConfirmAccountingCash` false) nên `paidAmount` không đổi. `contracts[0]` khi danh sách rỗng làm `ct.id` throw (`FinanceManager.tsx` dòng 67–72).
- **Tác động:** Sổ quỹ và công nợ lệch. Sales tưởng tiền đã vào sổ. Màn tài chính có thể crash khi chưa có hợp đồng.
- **Cách sửa:** Idempotency theo `paymentId` trên server (transaction đọc-ghi `paidAmount`). Toast theo boolean trả về. Chặn lập phiếu khi không có hợp đồng. Rules chỉ role kế toán được chuyển `CONFIRMED_BY_ACCOUNTING`.

### 8. XSS lưu được vì sanitizer quá hẹp và HTML khách được nhúng thẳng

- **File:** `src/lib/firebase.ts` dòng 91–102; `src/components/erp/OnlineSigningPortal.tsx` dòng 648; `src/utils/wordExportUtils.ts` (ví dụ 166–172, 275–279, 120–131); `src/utils/printUtils.ts` dòng 107–112; các `dangerouslySetInnerHTML` ở `ContractAcceptanceModal.tsx` 420, `ContractAnnexModal.tsx` 299, `ContractLiquidationModal.tsx` 315, `ContractPaymentRequestModal.tsx` 369, `AssetManager.tsx` 304 và 616.
- **Sai:** Bộ lọc chỉ gỡ thẻ `script`, chuỗi `javascript:` và `on\w+="..."`. Payload kiểu `<img src=x onerror=alert(1)>` không có ngoặc kép vẫn còn. Tên khách, địa chỉ, chữ ký được nối vào HTML rồi gán `innerHTML` và `document.write` iframe in (cùng origin). Rules cho khách ẩn danh ghi các field đó.
- **Tác động:** Người sửa một báo giá/hợp đồng cài script. Nhân viên mở cổng ký hoặc bấm in thì script chạy, đọc được `localStorage` phiên.
- **Cách sửa:** Không nhúng HTML từ dữ liệu. Render React text hoặc escape. CSP chặt. Iframe in dùng `sandbox`. Chặn ghi field văn bản từ client ẩn danh.

### 9. `xlsx` phân tích file người dùng có lỗ hổng đã công bố

- **File:** `package.json` dòng 26 (`xlsx` `^0.18.5`); `src/components/erp/CRMManager.tsx` dòng 400–480 (đọc `FileReader` rồi parse).
- **Sai:** Bản Community 0.18.5 dính prototype pollution và ReDoS. App đưa file Excel do user chọn vào thư viện này trong trình duyệt.
- **Tác động:** File Excel độc có thể pollute `Object.prototype` trong phiên, làm sai logic import hoặc treo tab.
- **Cách sửa:** Đổi sang thư viện còn bảo trì (ví dụ ExcelJS) hoặc parse CSV đã kiểm soát. Không nâng `xlsx` trên npm nếu upstream không phát hành bản vá.

### 10. Phê duyệt đa cấp không lưu, một nút duyệt cả chuỗi, ngày cứng

- **File:** `src/App.tsx` dòng 57, 72–90; `src/components/admin/AdminDashboard.tsx` dòng 1243–1358.
- **Sai:** `approvals` khởi tạo từ `APPROVAL_REQUESTS` trong RAM. Duyệt một hồ sơ gán mọi bước `APPROVED` và ngày `16/09/2026 11:30`. F5 là mất. Không có collection Firestore cho quy trình này.
- **Tác động:** Phân hệ 19 không điều khiển được giải ngân hay hợp đồng thật. Dấu vết phê duyệt sai ngày.
- **Cách sửa:** Lưu từng bước, đúng người, đúng timestamp server. Một hành động chỉ duyệt cấp đang tới phiên người đó.

### 11. Điều hướng gãy: website không mở báo giá, header bỏ control, cổng đối tác là dữ liệu tĩnh

- **File:** `src/components/public/PublicWebsite.tsx` dòng 24–31 và 65 (`= () =>`, bỏ toàn bộ props); `src/App.tsx` dòng 192–194 và 325–331; `src/components/common/Header.tsx` dòng 15–31 (khai báo `selectedEntity`, `onEntityChange`, `onOpenSerialTrace`, `onOpenQuoteModal`, `userRole`, `onOpenRBACSubsystem` nhưng không destructure); `src/components/modals/QuoteRequestModal.tsx` dòng 33–38 và 74; `src/components/portal/PartnerPortal.tsx` dòng 19, 26–28, 51–54, 99–116, 136–165; `src/App.tsx` dòng 37 (`selectedEntity` mặc định `'ALL'`).
- **Sai:** `QuoteRequestModal` không được website hay header gọi tới, nên không mở được. Nếu mở, submit chỉ `setSubmitted(true)`; mã `OPP-2026-MIG…` dùng `Math.random()` ngay trong JSX nên đổi mỗi lần render; không tạo lead. Cổng khách/đối tác lọc `CONTRACTS_LIST` tĩnh, dropdown “Đang đăng nhập với tư cách” không cần mật khẩu, ticket chỉ trong RAM, ngày tạo cứng `16/09/2026 (Hôm nay)`. `onOpenSerialTrace` không được destructure. Không có UI đổi pháp nhân nên mọi sổ lọc `selectedEntity === 'ALL'`.
- **Tác động:** Form báo giá công khai chết. Khách thấy “Tài khoản bảo mật B2B” và “đã ghi CRM” trong khi không có tài khoản và không có bản ghi. Cách ly pháp nhân MIG/MVN/MSG không vận hành từ header.
- **Cách sửa:** Nối nút website tới modal; `upsertLead` khi gửi. Cổng đối tác đăng nhập thật và đọc đúng hợp đồng của tenant đó. Bỏ ngày cứng. Đưa bộ chọn pháp nhân vào header và tôn trọng `canSelectAllEntities`.

### 12. Truy xuất serial không nhận mã được truyền vào

- **File:** `src/components/modals/SerialTraceModal.tsx` dòng 12–36; modal luôn mount ở `src/App.tsx` dòng 316–323.
- **Sai:** `useState(initialSerial)` chỉ chạy lần đầu. Lần mở sau với serial khác không cập nhật ô tìm và hồ sơ. Không thấy mã thì `activeRecord` cũ vẫn hiện cùng câu lỗi. Nguồn là `SAMPLE_SERIAL_DATABASE`, không phải Firestore/`erp_assets`.
- **Tác động:** Bấm serial trên bảo hành/kho ra hồ sơ máy khác. Tra cứu báo “liên thông 11 công đoạn” trong khi chỉ là mảng tĩnh.
- **Cách sửa:** `useEffect` đồng bộ `initialSerial` khi mở. Xóa hồ sơ cũ khi không tìm thấy. Đọc serial thật từ dữ liệu xuất xưởng.

### 13. Khóa brute-force tự nhả ở đầu mỗi lần đăng nhập

- **File:** `src/context/ERPContext.tsx` dòng 660–680 và 711 (cũng 776).
- **Sai:** `loginWithCredentials` gọi `checkAndRecordBruteForce(false)` trước khi kiểm tra mật khẩu. Nhánh `false` đặt `failedAttempts = 0` và `lockedUntil = 0`. Mỗi lần gõ sai chỉ tăng lên 1 rồi lần sau bị xóa. Khóa nằm trong `useRef`, reload trang là mất.
- **Tác động:** Thông báo “tạm khóa 60 giây” không bao giờ kích hoạt được qua UI. (Mật khẩu đã công khai nên đây là lớp phụ.)
- **Cách sửa:** Bỏ reset ở đầu hàm. Đếm thất bại trên server theo tài khoản và IP. Dùng Firebase Auth lockout.

### 14. Bản rules nháp và spec lệch bản đang chạy và lệch app

- **File:** `DRAFT_firestore.rules` dòng 126–128 và kết thúc ở `erp_login_logs` (dòng 203–208); `firestore.rules` dòng 217–285; `security_spec.md` dòng 1–7; `src/context/ERPContext.tsx` dòng 518–527.
- **Sai:** App ghi 10 collection KD/audit không có trong bản nháp (`erp_sales_activities`, `erp_price_policies`, `erp_surveys`, `erp_deployment_handovers`, `erp_customer_care`, `erp_sales_targets`, `erp_commissions`, `erp_warranty_tickets`, `erp_maintenance_schedules`, `erp_audit_logs`). Bản đang chạy thêm chúng với schema chỉ cần `id`. Bản nháp `list` dựa vào `resource.data.id`, emulator DENY mọi `list` của client. Cả hai bản đều public `get`/`create`/`update`/`delete`. Spec nói default-deny và đồng thời yêu cầu “unblocked read and validated merge” cho cổng ký/QR; bản đang chạy mở cả collection nhạy cảm, gồm user và password, vượt spec. `firestore.rules.test.ts` chỉ kỳ vọng DENY payload bẩn, không kỳ vọng DENY cho đọc công nợ hay xóa user.
- **Tác động:** Deploy nháp làm gãy listener và toàn bộ module KD. Giữ bản hiện tại thì dữ liệu mở. Bộ test đang xanh với một hệ thống bị đọc trộm.
- **Cách sửa:** Một file rules. Test emulator gồm: ẩn danh bị từ chối `list`/`delete`; user thường không đọc `erp_users.password`; chỉ token ký được `update` field chữ ký; dirty dozen vẫn DENY.

### 15. Chuyển báo giá thành hợp đồng bịa MST, SĐT và tự đóng dấu

- **File:** `src/context/ERPContext.tsx` dòng 949–1002.
- **Sai:** Thiếu MST thì ghi `0108889999`, thiếu SĐT thì `0901.234.567`, thiếu địa chỉ thì `TP. Hà Nội`, tài khoản là câu chữ “Tài khoản Ngân hàng Doanh nghiệp Bên A”. `partyBSignature` tự `signed: true` và `hasRedSeal: true`. `quote.items.map` throw nếu `items` thiếu. Mã hợp đồng có hậu tố ngẫu nhiên, có thể trùng.
- **Tác động:** Hợp đồng Word/PDF mang MST và SĐT không phải của khách, kèm dấu đỏ công ty.
- **Cách sửa:** Chặn convert khi thiếu MST, người đại diện, dòng hàng. Không gắn chữ ký Bên B ở bước convert. Sinh số hợp đồng tuần tự trên server.

---

## Trung bình

### 16. Listener cắt 500 bản ghi, không sắp xếp

- **File:** `src/lib/firebase.ts` dòng 267–272. Mười bảy `onSnapshot` khi đã đăng nhập (`ERPContext.tsx` dòng 507–527), cộng listener công khai.
- **Sai:** `query(collection, limit(500))` không `orderBy`. Bản ghi thứ 501 trở đi không vào UI và không được sửa từ UI. Mỗi cập nhật context re-render toàn bộ cây.
- **Tác động:** Dữ liệu “biến mất” khi vượt 500. Chi phí đọc Firestore tăng theo số user đang mở (mỗi người một listener cho từng collection).
- **Cách sửa:** Phân trang, `orderBy(updatedAt)`, listener theo module đang mở, tách context.

### 17. Bundle một file 2,7 MB và phụ thuộc không dùng

- **File:** `vite.config.ts` (không `manualChunks`); `package.json` dòng 14 `@google/genai`, dòng 17 `express`, dòng 15 `dotenv` — không có entry server. Build log cảnh báo chunk > 500 kB.
- **Sai:** Firebase, `xlsx`, `recharts`, toàn bộ seed ERP vào một chunk. Gemini khai báo ở `metadata.json` dòng 5 nhưng không có server gọi API.
- **Tác động:** Lần tải đầu chậm. Năng lực “Gemini phía server” không tồn tại; cũng không có lộ key Gemini.
- **Cách sửa:** Tách route theo phân hệ. Gỡ dependency không import. Nếu cần Gemini thì một endpoint server đọc secret từ môi trường, không từ bundle.

### 18. Nhiều phân hệ là bảng tĩnh, nút báo thành công không ghi gì

- **File:** `src/components/admin/AdminDashboard.tsx`: CMS `02` dòng 399–444 (nút “Lưu Nháp” chỉ toast); xuất Excel dòng 347–348; hồ sơ thầu PDF dòng 1181–1185; bảo hành `14` dòng 1091–1142 (không đọc `warrantyTickets`); NPI `06`, mua hàng `08`, kho `09`, kế hoạch `10`, sản xuất `11`, chất lượng `12`, năng lực `18` là số liệu cứng. `src/components/erp/ExecutiveOverview360.tsx` và `src/data/migData.ts` trộn số demo (ví dụ “148 Lô”, “~15 Tỷ”).
- **Sai:** Toast dùng chữ “Đã trích xuất”, “Đang khởi tạo bộ Hồ sơ”, “Đã tạo bản nháp” trong khi không tạo file và không ghi Firestore. Phân hệ 14 trùng chức năng với KD11 nhưng không nối dữ liệu.
- **Tác động:** Vận hành tưởng đã xuất hồ sơ thầu hoặc đã lưu banner website.
- **Cách sửa:** Nối từng phân hệ vào collection thật, hoặc ghi rõ trên UI là bản minh họa và bỏ toast hoàn tất.

### 19. Ảnh chữ ký và canvas dễ lệch, dễ vượt 1 MB

- **File:** `src/components/erp/OnlineSigningPortal.tsx` dòng 205–214 (không giới hạn kích thước file), 817–828 (`width={340}` nhưng class `w-full`), 157–175 (tọa độ theo `getBoundingClientRect` trong khi bitmap canvas là 340×140). `src/lib/firebase.ts` dòng 100–102 cho phép chuỗi `data:image/` tới 500.000 ký tự; cổng ký gọi `setDoc` trực tiếp nên bỏ qua sanitize.
- **Sai:** Canvas bị CSS kéo giãn thì nét vẽ lệch. Ảnh upload lớn làm document Firestore vượt 1 MB và ghi thất bại im lặng. Nhiều chữ ký base64 trong một hợp đồng cùng vượt trần.
- **Tác động:** Chữ ký lưu sai nét hoặc không lưu, UI vẫn có thể đã optimistic-update qua `onUpdateQuote`.
- **Cách sửa:** Khóa kích thước canvas bằng thuộc tính width/height, scale theo tỉ lệ. Nén ảnh, lưu Storage, Firestore chỉ giữ URL. Báo lỗi trên UI.

### 20. Ghi local trước, lỗi server thì sổ sách trên màn hình vẫn đổi

- **File:** `src/context/ERPContext.tsx` các hàm `upsert*` (ví dụ khách hàng 894–899, phiếu thu 1049–1050) gọi `setState` rồi mới `await saveErpDocument`. `src/lib/firebase.ts` dòng 104–105 đổi `NaN` thành `0`.
- **Sai:** Rules từ chối (số âm, chuỗi quá dài) thì exception nổi sau khi UI đã cộng tiền. `NaN` bị nuốt thành 0 nên một ô số hỏng thành phiếu 0 đồng hợp lệ với rules (`amount >= 0`).
- **Tác động:** Phiên làm việc thấy dữ liệu mà người khác không thấy. Doanh thu bị ghi 0.
- **Cách sửa:** Chỉ `setState` sau khi ghi thành công, hoặc rollback trong `catch`. Từ chối `NaN` thay vì đổi thành 0.

### 21. Số tiền bằng chữ nuốt số âm và nhóm đơn vị rất lớn

- **File:** `src/config/company.ts` dòng 184–240. Được gọi từ `wordExportUtils.ts` cho báo giá, hợp đồng, nghiệm thu, đề nghị thanh toán.
- **Sai:** `amount <= 0` hoặc `NaN` trả về “Không đồng”. `Math.round` rồi luôn thêm “đồng chẵn”. Mảng `units` dừng ở “triệu tỷ”; nhóm cao hơn mất tên bậc (`units[i] || ''`).
- **Tác động:** Văn bản thanh toán in sai số tiền bằng chữ khi giá trị âm, lẻ hoặc cực lớn.
- **Cách sửa:** Tách phần nguyên/lẻ, đọc “đồng” và “xu”, từ chối xuất Word khi không đọc được đủ bậc.

### 22. Type-check lỏng, ESLint không soi app, test rules không chạy trong CI

- **File:** `tsconfig.json` (không `strict`); `package.json` script `lint`; `eslint.config.js`; `firestore.rules.test.ts` toàn file.
- **Sai:** Biến không dùng (`loginWithEmailQuick` lấy ra ở `AdminDashboard.tsx` dòng 107 rồi không gọi; props header) không bị bắt. Không có job emulator trong repo.
- **Tác động:** Hồi quy kiểu “nút không nối” và “rules mở” lọt qua pipeline xanh.
- **Cách sửa:** Bật `strict`. ESLint cho `src`. Script `test:rules` chạy emulator với cả case ALLOW lẫn DENY.

### 23. Cảnh báo phụ thuộc gRPC của Firebase

- **File:** `package.json` dependency `firebase` `^13.1.0`. `npm audit` gắn `@grpc/grpc-js` <= 1.13.5.
- **Sai:** Hai advisory high trên gRPC-JS (xác thực chứng thư và lộ message lỗi handler). Bundle trình duyệt của Firebase dùng kênh khác; rủi ro thực nằm ở tiến trình Node nếu sau này thêm Admin SDK/server cùng cây dependency này.
- **Cách sửa:** Theo dõi bản `firebase` đã nâng `@grpc/grpc-js`. Không chạy Admin SDK trên bản đang audit cho đến khi hết advisory.

---

## Thấp

### 24. Chuỗi giao diện và mã hóa sai

- **File:** `src/data/rbacSeedData.ts` dòng 69 `caoanh104@gmai.com` (thiếu `l`); cùng chuỗi ở `ERPContext.tsx` dòng 376, 427, 539, 799. `src/components/portal/PartnerPortal.tsx` dòng 106 “16/09/2026 (Hôm nay)” trong khi ngày rà soát là 31/10/2026. `vite.config.ts` dòng 16 comment mojibake `modifyâ`.
- **Sai:** Biến thể email lỗi chính tả được coi là tài khoản tối cao ở nhánh so khớp cục bộ. Ngày “hôm nay” không lấy từ đồng hồ. Comment Vite hỏng encoding `â`.
- **Tác động:** Nhầm danh tính admin trong code; ticket demo ghi sai ngày; khó đọc comment cấu hình dev.
- **Cách sửa:** Xóa alias sai. Dùng `new Date()`. Sửa file comment về UTF-8.

### 25. Chính sách mật khẩu và nhật ký đăng nhập admin

- **File:** `src/context/ERPContext.tsx` dòng 839 (mật khẩu mới tối thiểu 4 ký tự); dòng 759–770 (không ghi `erp_login_logs` khi là root). `onAuthStateChanged` dòng 423–434 không gán user, chỉ `return`.
- **Sai:** Mật khẩu 4 ký tự được chấp nhận. Đăng nhập admin không có dòng log. Listener Auth là mã chết.
- **Tác động:** Lớp đếm đăng nhập và audit thiếu đúng tài khoản mạnh nhất. (Sẽ hết nghĩa sau khi bỏ mật khẩu tự quản.)
- **Cách sửa:** Bỏ mật khẩu tự quản. Log mọi đăng nhập kể cả admin, ghi từ server.

### 26. API key Firebase và email admin nằm trong repo

- **File:** `firebase-applet-config.json` dòng 2–8; `firestore.rules` dòng 24 email `caoanh104@gmail.com`.
- **Sai:** Web API key của Firebase vốn nằm ở client, nhưng kèm project id, database id đặt tên, OAuth client id và email admin cứng. App Check / restriction domain không thấy trong repo.
- **Tác động:** Khi rules mở như mục 1, file này là bản đồ truy cập. Email cá nhân trở thành backdoor vĩnh viễn trong rules (`isAdmin`), dù nhánh đó hiện không cần cho `delete`.
- **Cách sửa:** Ràng buộc API key theo domain, bật App Check, bỏ email khỏi rules, dùng custom claims.

---

## Đối chiếu nhanh rules và spec

| Hạng mục | `security_spec.md` | `DRAFT_firestore.rules` | `firestore.rules` (app đang import) |
| --- | --- | --- | --- |
| Default deny | Có, mục 3 | Có, nhưng bị các `match` sau mở ra | Có, cùng vấn đề |
| Schema tối thiểu | Có | Có với 12 collection gốc | Có, thêm 10 collection KD gần như chỉ cần `id` |
| Đọc cổng ký / QR | “Unblocked read” trên document hợp lệ | `get` public; `list` emulator DENY | `get` và `list` public, kể cả user và password |
| Ghi merge cổng ký | Có, payload sai thì từ chối | Create/update public nếu schema đúng; xóa public | Giống bản nháp, cộng collection KD |
| Mật khẩu | Không cấm | Cho phép field `password` | Cho phép field `password` |
| Test dirty dozen | 12 case DENY | DENY đúng trên emulator | DENY đúng trên emulator |
| Test “ẩn danh không được đọc công nợ” | Không có | Không có trong file test | ALLOW trên emulator |

Collection app ghi và rules bản đang chạy chấp nhận (khi payload đạt schema tối thiểu): `erp_customers`, `erp_leads`, `erp_quotes`, `erp_contracts`, `erp_payments`, `erp_expenses`, `erp_tasks`, `erp_employees`, `erp_assets`, `erp_users`, `erp_department_permissions`, `erp_login_logs`, và 10 collection KD/audit ở trên. Không thấy lệch tên collection theo hướng app ghi một tên mà rules bản chạy không khai báo. Lệch nghiêm trọng là **chiều quyền**: rules chấp nhận những ghi/xóa mà ứng dụng tưởng chỉ user nội bộ mới làm, và bản nháp thì từ chối `list` mà ứng dụng bắt buộc phải gọi.
