# Xác minh sửa lỗi MIG Enterprise Platform

Ngày xác minh: 31/10/2026. Commit trên `main`: `dab3ad1` (`refactor(security): update Firestore rules and dependencies`). Chế độ chỉ đọc: không sửa mã, không commit, không pull request. `firestore.rules` và `DRAFT_firestore.rules` giống nhau từng byte (`diff` rỗng).

## Tóm tắt

Trong 26 mục cũ, **5 mục ĐÃ SỬA**, **19 mục SỬA MỘT PHẦN**, **2 mục CHƯA SỬA**. Không có mục nào trong nhóm bảo mật cốt lõi (rules, mật khẩu, cổng ký, phân quyền) được đóng hết phía server.

Đã chặn được: `list`/`delete` ẩn danh, ghi field `password`, mật khẩu thô trong seed và bundle, tự ký Bên A khi canvas trống, và ESLint đã cảnh báo rule đọc mở. Emulator vẫn **ALLOW** `get` công khai hợp đồng/báo giá/tài sản, **ALLOW** nhân viên thường tự ghi `role: SUPREME_ADMIN` và **ALLOW** tạo `/admins/{uid của chính mình}`. `signToken` là hash xác định từ `id` + `code` với hằng `MIG_SIGN_TOKEN_2026` nằm trong bundle, và `get` công khai trả về chính token đó. Tab **Cơ Hội Kinh Doanh & Pipeline 6 Bước** không có nhánh render nên màn hình trống. `erp_customers` và gần như toàn bộ sổ KD không còn collection trong rules hoặc không còn được ghi Firestore.

## Kết quả công cụ

| Lệnh | Kết quả |
| --- | --- |
| `npm install` | Thành công. Vẫn cảnh báo `EBADENGINE`: `@firebase/*` cần Node `>=24.12.0`, máy đang `v22.23.4`. Gỡ 118 gói (xlsx, genai, express, dotenv). |
| `npx tsc --noEmit` | Thoát 0. `tsconfig.json` đã bật `"strict": true` và `include: ["src"]`. |
| `npm run lint` | Thoát 0 vì script vẫn chỉ là `tsc --noEmit`. |
| `npx eslint . --max-warnings 0` | **Thoát 1.** 2 warning `@firebase/security-rules/no-open-reads` tại `firestore.rules:345` và `DRAFT_firestore.rules:345` (`erp_cms_posts` `allow read: if true`). |
| `npx vite build` | Thoát 0. `index` **1.123,92 kB** (gzip 271 kB), `vendor-firebase` **715,45 kB**, `vendor-charts` 436,11 kB, `vendor-icons` 50,03 kB, `vendor-react` **0 kB** (chunk rỗng). Vẫn cảnh báo chunk > 700 kB. |
| `npm audit --omit=dev` | **4 high**, toàn bộ từ `@grpc/grpc-js` kéo theo `firebase`. Không còn advisory `xlsx`. |
| Quét bundle `dist/assets/*.js` | Không còn `Caoanh@104`, `Mig@2026`, `MIG_SEC_2026`, `gmai.com`, `GEMINI_API_KEY`. Còn web API key `AIzaSyCFg4cll2jQxJ4QUTtfUSjuQ1YecpAZyGg` và chuỗi `MIG_SIGN_TOKEN_2026`. |
| Emulator Firestore v1.19.8 | Khách ẩn danh: DENY `list` user/hợp đồng/phiếu thu/tài sản, DENY tạo user kèm password và `SUPREME_ADMIN`, DENY `delete` hợp đồng và user, DENY sửa Bên B. ALLOW `get` hợp đồng, báo giá, tài sản; ALLOW sửa Bên A khi `signToken` khớp; ALLOW `list` `erp_cms_posts`. Nhân viên đã đăng nhập, không phải admin: ALLOW tự sửa và sửa user khác thành `SUPREME_ADMIN`, ALLOW tạo `admins/staff-1`, ALLOW sửa `paidAmount` hợp đồng, DENY `delete` user khác **trước khi** có document admin, DENY ghi `erp_customers` và `erp_price_policies` (`No matching allow statements`). |

`firestore.rules.test.ts` import `vitest`, nhưng `package.json` không có `vitest` và không có script `test`. Bộ test đó không chạy được trong repo hiện tại.

## Bảng 26 mục

| # | Mức gốc | Trạng thái | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Rules mở toàn bộ ERP | **SỬA MỘT PHẦN** | `list` cần `isSignedIn()` (`firestore.rules:121,140,215,229`). `delete` chỉ `isAdmin()` (dòng 105, 159). `password` bị cấm (dòng 94, 100). `incoming().id == docId` (dòng 23–28). Emulator DENY list/delete/password. Vẫn `allow get: if true` với quotes/contracts/assets (dòng 120, 140, 228) và mọi user đăng nhập được `update` gần như mọi collection. |
| 2 | Mật khẩu trong source, bundle, Firestore | **SỬA MỘT PHẦN** | `rbacSeedData.ts:65–72` không còn password; admin là `admin@mig.com.vn`. Bundle không còn mật khẩu mẫu. Đăng nhập đi Firebase Auth (`ERPContext.tsx:652–669`, `firebase.ts:336–345`) và có `sendPasswordReset` (dòng 772–777). Lỗ hổng mới: nếu Auth trả `user-not-found` hoặc `invalid-credential` và mật khẩu dài ≥ 8, client tự `createUserWithEmailAndPassword` (dòng 661–676). |
| 3 | Cổng ký đóng dấu Bên B không cần danh tính | **SỬA MỘT PHẦN** | Client khóa Bên B khi không có `canSignSeal` (`OnlineSigningPortal.tsx:148–149, 407–411`). Canvas trống thì từ chối (dòng 424–428). Ảnh > 100KB bị chặn (dòng 245). Rules chặn ẩn danh ghi `partyBSignature` (emulator DENY) và chỉ cho Bên A đổi `partyASignature`/`status`/`updatedAt` khi token khớp (`firestore.rules:47–56, 128–134`). Token không bí mật: `generateDeterministicSignToken` (`ERPContext.tsx:203–214`) và `get` công khai trả document kèm `signToken`. User đã đăng nhập sửa được cả hợp đồng, không cần `canSignSeal` trong rules. |
| 4 | Phân quyền chỉ ở React, tự nâng quyền | **SỬA MỘT PHẦN** | Không còn cộng đủ KD01–KD11 cho mọi người phòng kinh doanh (`ERPContext.tsx:451–473`). Có cờ `canCreateEdit`/`canApprove`/`canSignSeal`/`canExportPrint`/`canDeleteRecord` (dòng 483–505). `deleteDocById` kiểm tra admin trên client (dòng 1374–1377). Rules không đọc các cờ này. Emulator: staff ALLOW sửa `role` của chính mình và của user khác thành `SUPREME_ADMIN`, ALLOW tạo `admins/{uid}`. Banner thiếu quyền vẫn không chặn render; phân hệ 20 luôn được coi là có quyền (`AdminDashboard.tsx:118–119, 369`). |
| 5 | Khách ẩn danh seed mật khẩu | **SỬA MỘT PHẦN** | Listener ERP chỉ chạy khi `currentUser` (`ERPContext.tsx:393–396`). Không còn ghi password lúc seed. Vẫn seed cả bộ sưu tập khi collection rỗng (dòng 404–410), kể cả `erp_customers` mà rules không có. `erp_cms_posts` subscribe công khai (dòng 384–390) và rules `allow read: if true` (dòng 345). |
| 6 | QR rơi về `assets[0]` và lộ người giữ | **SỬA MỘT PHẦN** | Không còn `assets[0]` (`AssetQRVerificationPortal.tsx:66–67, 82–90`). Tên người giữ và nhật ký chỉ khi đã đăng nhập (dòng 195–206, 233–234). Khách vẫn thấy phòng ban và vị trí (dòng 207–210). `get` tài sản là public nên API vẫn trả `holderName`. URL có `token` (`ERPContext.tsx:1449–1458`) nhưng portal không kiểm tra token. |
| 7 | Công nợ cộng trùng, toast giả | **SỬA MỘT PHẦN** | `writeBatch` + `inFlightPaymentIdsRef` (`ERPContext.tsx:986–1064, 1102–1162`), có nhánh `REFUND` (dòng 1025–1027). `handleAccountingConfirmPayment` đọc boolean (`SalesLifecycleManager.tsx:1696–1700`). Phiếu thu vẫn toast “tự động trừ công nợ” dù trạng thái có thể là `PENDING` (`FinanceManager.tsx:90–93`). Khóa chỉ trong một tab. Rules cho mọi user đăng nhập sửa `paidAmount` (emulator ALLOW). |
| 8 | XSS qua HTML nối chuỗi | **ĐÃ SỬA** | `escapeHtmlStrict` (`company.ts:115–122`) được dùng trong Word/in (`wordExportUtils.ts:19–22`, `printUtils.ts`). `sanitizeErpPayload` gỡ handler không ngoặc kép, iframe/svg (`firebase.ts:105–120`). `sanitizeSignatureImgSrc` chỉ nhận `data:image/...` (`wordExportUtils.ts:24–35`). |
| 9 | `xlsx` prototype pollution | **ĐÃ SỬA** | `package.json` không còn `xlsx`, `@google/genai`, `express`, `dotenv`. Import khách đọc text CSV (`CRMManager.tsx:497`). `npm audit` không còn GHSA của SheetJS. UI vẫn ghi “.xlsx / .xls” (dòng 713, 801, 1068) dù parser không đọc được Excel nhị phân. |
| 10 | Phê duyệt chỉ trong RAM, duyệt cả chuỗi | **SỬA MỘT PHẦN** | Có `erp_approvals` và `decideApproval` ghi Firestore (`ERPContext.tsx:1258–1271`, `AdminDashboard.tsx:1483–1533`). Khối chính của phân hệ 19 vẫn là `approvals` local từ `App.tsx:57–90`: một nút gán mọi bước `APPROVED`, ngày dự phòng `16/09/2026 11:30`. |
| 11 | Website không mở báo giá, cổng đối tác tĩnh | **SỬA MỘT PHẦN** | `PublicWebsite` nhận `onOpenQuoteModal` và `App.tsx:195` đã truyền. `QuoteRequestModal.tsx:49–74` gọi `upsertLead`. Header vẫn không dùng bộ chọn pháp nhân, serial, RBAC (`Header.tsx:26–30`). Cổng đối tác vẫn dropdown “đăng nhập với tư cách” không mật khẩu và lọc theo chuỗi tên (`PartnerPortal.tsx:36–68`); thiết bị vẫn `SAMPLE_SERIAL_DATABASE`. |
| 12 | Serial không nhận mã lần mở sau | **SỬA MỘT PHẦN** | Modal đọc `assets` và `warrantyTickets` (`SerialTraceModal.tsx:18–55`) nhưng vẫn trộn `SAMPLE_SERIAL_DATABASE` và `useState(initialSerial)` chỉ lần mount (dòng 94–96). Không có `useEffect` đồng bộ. Modal luôn mount ở `App.tsx`. |
| 13 | Khóa brute-force tự xóa bộ đếm | **SỬA MỘT PHẦN** | `assertNotLockedOut` không reset (`ERPContext.tsx:575–583`). `resetBruteForceCounter` chỉ sau khi vào được (dòng 687, 737). Bộ đếm vẫn là `useRef` trong tab, và nhánh tự đăng ký tài khoản (mục 2) chạy trước khi coi là thất bại. |
| 14 | DRAFT lệch bản chạy, schema yếu | **SỬA MỘT PHẦN** | Hai file rules trùng nhau. `list` ẩn danh bị chặn, `id == docId`, cấm password. App vẫn gọi `erp_customers` (`ERPContext.tsx:423, 829`) và emulator trả `No matching allow statements`. Các sổ KD không còn `saveErpDocument` (dòng 1291–1371 chỉ `setState`). |
| 15 | Convert bịa MST và tự đóng dấu | **SỬA MỘT PHẦN** | Bắt tên, MST, địa chỉ (`ERPContext.tsx:880–884`). Không gắn dấu Bên B nếu báo giá chưa ký (dòng 950). Không kiểm tra `status === 'APPROVED'`. Thiếu người đại diện thì ghi “Đại diện Pháp luật Bên A” (dòng 918). `quote.items.map` (dòng 930) throw nếu thiếu dòng hàng. |
| 16 | Listener cắt 500 bản ghi, không `orderBy` | **CHƯA SỬA** | `firebase.ts:291–297` vẫn `limit(min(maxItems, 1000))` mặc định 500, không `orderBy`. |
| 17 | Bundle 2,7 MB và dependency chết | **SỬA MỘT PHẦN** | Dependency chết đã gỡ. `vite.config.ts:21–31` có `manualChunks`. Chunk app còn 1,12 MB, Firebase 715 kB, chunk React rỗng, build vẫn cảnh báo > 700 kB. Không có server Gemini. |
| 18 | CMS, Excel, PDF chỉ toast | **SỬA MỘT PHẦN** | CMS ghi `erp_cms_posts` (`ERPContext.tsx:1274–1275`). Xuất CSV khách hàng là file thật (`CRMManager.tsx:321–331`). Nhiều phân hệ vận hành (NPI, kho, sản xuất, hồ sơ thầu) vẫn là số liệu tĩnh trong `AdminDashboard.tsx`. |
| 19 | Canvas ký lệch, ảnh không giới hạn | **ĐÃ SỬA** | Canvas lấy `clientWidth` (`OnlineSigningPortal.tsx:206–215`). Upload chặn > 100KB (dòng 245–246). |
| 20 | Ghi UI trước, `NaN` thành 0 | **SỬA MỘT PHẦN** | `NaN`/`Infinity` throw (`firebase.ts:124–127`). `upsertCustomer` vẫn `setCustomers` trước `await saveErpDocument` (`ERPContext.tsx:825–829`). |
| 21 | Số tiền bằng chữ nuốt số âm | **ĐÃ SỬA** | `numberToVietnameseWords` (`company.ts:207–220`) tách số âm, phần thập phân, thêm bậc “tỷ tỷ”. |
| 22 | Type-check lỏng, test rules không chạy | **SỬA MỘT PHẦN** | `strict: true`, `tsc` xanh. ESLint soi rules và lần này **fail** vì đọc mở. `firestore.rules.test.ts` phụ thuộc `vitest` không được cài và không có script npm. |
| 23 | Advisory `@grpc/grpc-js` | **CHƯA SỬA** | `npm audit` còn 4 high trên `@grpc/grpc-js` qua `firebase`. Ảnh hưởng chính là tiến trình Node, không phải bundle trình duyệt. |
| 24 | `gmai.com`, ngày “hôm nay” cứng, mojibake Vite | **ĐÃ SỬA** | Không còn `gmai.com` hay `16/09/2026 (Hôm nay)` trong `src`. `vite.config.ts:16` là dấu gạch Unicode đúng. Còn alias `clean.startsWith('caoanh104')` map về admin (`ERPContext.tsx:326–329`), xem lỗi mới. |
| 25 | Mật khẩu 4 ký tự, admin không có log | **SỬA MỘT PHẦN** | Mọi đăng nhập, kể cả admin, gọi `addLoginLog` (`ERPContext.tsx:699–709, 758–766`). Reset mật khẩu qua email có trong modal. Ngưỡng 8 ký tự chỉ nằm ở nhánh tự tạo user, không phải chính sách Auth tập trung. |
| 26 | API key và email admin trong rules | **SỬA MỘT PHẦN** | Rules không còn email cá nhân; `isAdmin()` chỉ `exists(/admins/{uid})` (`firestore.rules:17–19`). Web API key vẫn trong `firebase-applet-config.json` và bundle. Không thấy App Check. |

## Lỗi còn lại và lỗi mới

### Nghiêm trọng

**N1. User thường tự trở thành admin trên rules.** `firestore.rules:59–63` cho `create` khi `request.auth.uid == adminUid` và document chưa tồn tại. Emulator: staff `set admins/staff-1` **ALLOW**. Sau document đó, `isAdmin()` đúng và `delete` các collection được mở. Client chỉ gọi lệnh này khi `role === 'SUPREME_ADMIN'` (`ERPContext.tsx:349–358, 654–659`), nhưng rules không hỏi vai trò.

Cách sửa: cấm `create` trên `/admins` từ client. Chỉ Admin SDK tạo document admin đầu tiên.

**N2. User thường sửa `role` của bất kỳ ai.** `firestore.rules:99–104` chỉ cần đăng nhập, `id` khớp, không có password. Không kiểm tra “chỉ sửa chính mình” và không khóa field `role`. Emulator ALLOW cả tự nâng quyền và sửa user khác. Client `upsertUserAccount` (`ERPContext.tsx:602–605`) cho sửa chính mình toàn bộ object, gồm `role`.

Cách sửa: `update` `erp_users` chỉ admin, hoặc chủ sở hữu nhưng `role`/`departmentCode` không đổi. Vai trò lấy từ custom claims.

**N3. Lần đăng nhập đầu tự tạo tài khoản Firebase với mật khẩu do người gọi chọn.** `ERPContext.tsx:661–676`. Danh bạ `INITIAL_USERS` có sẵn trong bộ nhớ, email `admin@mig.com.vn` nằm trong source. Ai gọi đăng nhập email đó với mật khẩu ≥ 8 ký tự trước khi tài khoản Auth tồn tại sẽ được `createUser`, gán phiên UI của quản trị tối cao, rồi ghi `/admins/{uid}`. `startsWith('caoanh104')` (dòng 326) còn trỏ mọi email mở đầu bằng chuỗi đó về hồ sơ admin.

Cách sửa: bỏ `createUser` trên client. Admin tạo user bằng Admin SDK hoặc lời mời. Khớp phiên theo `request.auth.token.email`, không theo alias tiền tố.

**N4. `signToken` đoán được và nằm trong document đọc công khai.** `ERPContext.tsx:203–214` hash `MIG_SIGN_TOKEN_2026::id::code` bằng `Math.imul`. Hằng số có trong bundle. `allow get: if true` (`firestore.rules:120, 140`) trả cả `signToken`. Rules chỉ so `incoming().signToken == existing().signToken` (dòng 48–52), nên ai `get` được document là ký Bên A được. Bên B ẩn danh bị chặn; Bên B của user đã đăng nhập không bị rules kiểm `canSignSeal`.

Cách sửa: token ngẫu nhiên ≥ 128 bit, tạo bằng Admin SDK, không đưa vào document mà client `get` được (document công khai tách khỏi bản đầy đủ, hoặc kiểm token ở Callable). Field Bên B chỉ user có claim `canSignSeal`.

### Cao

**C1. `get` công khai hợp đồng, báo giá, tài sản.** Emulator ALLOW cả ba. Document hợp đồng có giá trị, MST, chữ ký, token. Tài sản có người giữ, phòng, vị trí. UI QR chỉ giấu tên, không giấu phòng và địa điểm (`AssetQRVerificationPortal.tsx:207–210`).

Cách sửa: document công khai chỉ vài field (mã, tên, trạng thái bảo hành). Bản đầy đủ `get` khi đã đăng nhập hoặc có token một lần không lưu cùng document.

**C2. Mọi user đăng nhập sửa được tiền hợp đồng và phiếu thu.** Emulator ALLOW staff `update paidAmount`. `canConfirmAccountingCash` chỉ ở React (`ERPContext.tsx:507–511`).

Cách sửa: rules tách field kế toán; chỉ claim kế toán đổi `paidAmount` và `accountingStatus`.

**C3. CRM khách hàng không ghi được.** App `subscribe`/`save` `erp_customers` (`ERPContext.tsx:423, 829`). Rules không có collection này. Emulator: staff create **DENY** `No matching allow statements`. Form báo giá ghi `erp_leads` thì được (rules dòng 244–251 cho create không cần đăng nhập), nhưng danh bạ khách hàng thì không.

Cách sửa: thêm `match /erp_customers` với schema và `isSignedIn()`, hoặc đổi app sang collection đã khai báo.

**C4. Sổ KD không còn bền.** `upsertSalesActivity`, `upsertPricePolicy`, khảo sát, bàn giao, chăm sóc, chỉ tiêu, hoa hồng, bảo trì (`ERPContext.tsx:1291–1371`) chỉ `setState`. F5 mất dữ liệu. UI vẫn nói đồng bộ `erp_price_policies` / `erp_audit_logs` (`SalesLifecycleManager.tsx` khoảng dòng 3264 và 5991). `recordAuditLog` cũng chỉ đưa vào state (dòng 566).

Cách sửa: khai báo rules cho từng collection và gọi lại `saveErpDocument`, hoặc bỏ chữ “Firestore” trên UI.

**C5. Tab pipeline trống.** Nút “3. Cơ Hội Kinh Doanh & Pipeline 6 Bước” đặt `kd01SubView` thành `OPPORTUNITIES` (`SalesLifecycleManager.tsx:2032–2042`). Chỉ có nhánh render cho `CUSTOMERS` (dòng 2049) và `ACTIVITIES` (dòng 2169). Không có khối `kd01SubView === 'OPPORTUNITIES'`, nên bấm tab đó không còn nội dung.

Cách sửa: render bảng/kanban `entLeads` khi subview là `OPPORTUNITIES` hoặc `ALL`.

**C6. Đường ghi chữ ký của app rộng hơn whitelist rules.** Rules Bên A chỉ cho đổi ba field. `upsertQuote` luôn gắn thêm `taxAmount` (`ERPContext.tsx:844–850`) và `upsertContract` gắn `customerName`/`subtotal`/`totalValue`/`remainingAmount` (dòng 857–865). Nếu các field đó đổi so với bản đang lưu, `diff().affectedKeys()` vượt `hasOnly` và chữ ký Bên A bị từ chối dù token đúng. Emulator chỉ ALLOW khi `updateDoc` đúng các field được phép.

Cách sửa: cổng ký gửi `update` chỉ `partyASignature`, `status`, `updatedAt`, `signToken`.

### Trung bình

**T1. Phân hệ 19 còn hàng chờ RAM.** `App.tsx:72–90` duyệt cả chuỗi và có ngày cứng. Hàng `erp_approvals` nằm phía dưới, tách khỏi danh sách chính (`AdminDashboard.tsx:1390–1391` dùng prop `approvals`).

**T2. Cổng đối tác không phải đăng nhập B2B.** Vẫn chọn Sao Mộc/AVIC/Sunhouse trên dropdown (`PartnerPortal.tsx:36–52`). Hợp đồng lấy ERP nếu mảng không rỗng, không thì `CONTRACTS_LIST`. Phiếu bảo hành có ghi `erp_warranty_tickets` (create công khai, rules dòng 307–311) nên khách ẩn danh cũng tạo được phiếu.

**T3. Serial mở sau dễ sai hồ sơ.** `SerialTraceModal.tsx:94–96` không cập nhật khi `initialSerial` đổi. Dữ liệu động bị trộn mẫu tĩnh, firmware và git commit là hằng (`dòng 28–29`).

**T4. Header không đổi pháp nhân.** `selectedEntity` vẫn kẹt mặc định vì `Header.tsx` không destructure `onEntityChange`.

**T5. Toast phiếu thu nói đã trừ công nợ.** `FinanceManager.tsx:90–93`. Nhánh xác nhận khi `confirmPaymentByAccounting` trả `false` vì thiếu quyền vẫn báo “đã xác nhận trước đó” (`SalesLifecycleManager.tsx:1698`).

**T6. Convert hợp đồng chưa đủ điều kiện đã công bố.** Không bắt `APPROVED`, vẫn điền chức danh mặc định, `items.map` không phòng thủ (`ERPContext.tsx:880–930`).

**T7. CMS đọc công khai cả bản nháp.** `firestore.rules:345` là warning ESLint. Mọi bài `erp_cms_posts` list được khi chưa đăng nhập.

**T8. Listener 500 bản ghi** (`firebase.ts:297`) và bundle vẫn trên ngưỡng 700 kB, kèm chunk `vendor-react` rỗng (`vite.config.ts:26` không khớp cách Rollup gom `react`).

**T9. Ô nhập khách hàng vẫn nhận `.xlsx`.** `CRMManager.tsx:713` và `readAsText` (dòng 497). File Excel nhị phân thành bảng rác, không có lỗi “chỉ hỗ trợ CSV”.

### Thấp

**L1.** Advisory `@grpc/grpc-js` còn 4 mục high. Theo dõi bản `firebase` đã nâng gRPC; không ảnh hưởng trực tiếp bundle web.

**L2.** Web API key Firebase vẫn trong repo và bundle. Ràng buộc domain và bật App Check sau khi rules đã khóa `get`.

**L3.** `loginWithEmailQuick` (`ERPContext.tsx:780–807`) vẫn cho admin đang đăng nhập đổi `currentUser` sang hồ sơ khác mà không đổi Firebase Auth. Ghi Firestore sau đó vẫn mang uid admin, nhưng UI đóng vai người khác.

## Việc nên làm trước

1. Đóng `create` trên `/admins` và cấm client sửa `role`.
2. Bỏ tự `createUser` khi sai mật khẩu hoặc user chưa có.
3. Tách `signToken` khỏi document `get` công khai; token ngẫu nhiên.
4. Thêm rules `erp_customers` và các sổ KD còn dùng, hoặc ngừng hiển thị chúng như dữ liệu đã lưu.
5. Render tab pipeline `OPPORTUNITIES`.
