# MIG — Gap 3: ACL phân hệ tại Firestore Rules (DRAFT, 05/11/2026)

**Tracking:** [Issue #48](https://github.com/caoanh104/MIG/issues/48), [Issue #49](https://github.com/caoanh104/MIG/issues/49), [PR #50](https://github.com/caoanh104/MIG/pull/50).  
**Trạng thái:** CHƯA TRIỂN KHAI, chưa phê duyệt semantics liên phòng ban. Chỉ kiểm thử với `demo-mig-rules` trên Firestore Emulator. Không tác động production.

## 1. Lý do và phạm vi thay đổi

Trên `main@7bf9672`, `ERPContext.tsx` tính `deptPermissions.allowedSubsystems ∪ erp_users.customSubsystems` để ẩn/hiện menu. Nhưng Firestore `erp_finance_entries`, `erp_inventory`, `erp_payments` cho mọi nhân viên hợp lệ cùng pháp nhân đọc trực tiếp qua SDK, bất kể có được cấp phân hệ hay không.

CI baseline [41880334560](https://github.com/caoanh104/MIG/actions/runs/41880334560) chứng minh **9/13 PASS, 4 FAIL**: G3-001/002 đọc sổ tài chính, G3-007 kho và G3-009 thanh toán cho tài khoản HR không có quyền. Đây là kết quả RED trước sửa, không phải CI xanh.

Bản vá PR #50 thay `allow get/list` của **ba** collection. Bổ sung thêm hardening `create/update` cho `erp_finance_entries`, `erp_inventory` và **mức bảo vệ pháp nhân tối thiểu** cho `erp_payments` sau khi Emulator chứng minh lỗi WRITE. Quyền tạo phiếu chờ xử lý theo luồng hiện có vẫn giữ nguyên; quyền xác nhận tiền chưa thay semantics và cần owner duyệt. Gọi trực tiếp SDK và query trả kết quả giống logic ACL: **admin**, hoặc **tài khoản ACTIVE cùng pháp nhân có quyền từ hồ sơ user hoặc cấu hình phòng ban**. Hồ sơ LOCKED và Auth token giả tên phòng ban không tự cấp quyền. `resource == null` cho phép GET tài liệu không tồn tại chỉ nếu actor có quyền phân hệ, trả về not-found thay vì permission error.

| Collection | Phân hệ yêu cầu | Các grant hợp lệ | Điều kiện bổ sung |
| --- | --- | --- | --- |
| `erp_finance_entries` | `15_TAI_CHINH` | `customSubsystems` hoặc `erp_departments.allowedSubsystems` | cùng pháp nhân, trừ admin/BGĐ theo cấu hình |
| `erp_inventory` | `09_KHO_TRUY_XUAT` | tương tự | cùng pháp nhân |
| `erp_payments` | `KD08` | `KD08` hoặc alias `05_BAO_GIA_HOP_DONG` (đúng mở rộng ở React) | cùng pháp nhân |

**Giới hạn:** Cần chủ dự án duyệt việc cấp quyền Finance cho nhân viên không thuộc Kế toán nhưng có custom grant. Với `erp_payments`, CREATE/UPDATE của non-admin chỉ trong pháp nhân MIG/MVN/MSG hợp lệ và không đổi entity sau khi tạo; **chưa giới hạn WRITE theo KD08/phòng ban**, vì một số luồng Kinh doanh dùng thanh toán liên phòng. Người sở hữu cần phê duyệt semantics trước khi merge. Bộ dữ liệu sản xuất chưa được kiểm tra xem 9 bản ghi `erp_departments/dept-perm-*` có đủ hay không. **Không phát hành rules trước khi kiểm tra bản ghi, grants và luồng nghiệp vụ**.

## 2. Nguồn quyền và tính kháng giả mạo

- `erp_users/{uid}`: `status`, `entity`, `departmentCode`, `customSubsystems`, chỉ admin được sửa grants (self-update có fieldLocked).
- Email-linked nhân sự cũ không có UID doc: `erp_user_by_email/{lowerEmail}` → `erp_users/{profileId}`, phải email verified. UID doc nếu tồn tại mà LOCKED hoặc email chưa xác minh **không** fallback.
- `erp_departments/{id}`: 9 ID canonical từ `src/data/rbacSeedData.ts`. Phòng ban truy vấn cấu hình **động**, không hard-code mảng quyền. Không có cấu hình thì fail-closed, trừ custom grant hợp lệ.
- `admin` dùng `isAdmin()`, vẫn bị chặn nếu hồ sơ UID LOCKED; `BAN_TONG_GIAM_DOC` hoặc `entity: ALL` đọc liên pháp nhân chỉ khi có module; quyền kế toán ghi tiền vẫn giữ guard của rule cũ.

## 3. Lookup budget (không dựa vào cache)

Đếm **mỗi** `exists/get` theo nhánh thực thi; không lấy giới hạn 10 làm mục tiêu. Helper mới dùng `subsystemCanReadDoc(data,code)` cho GET/LIST, `subsystemCanRead(code)` cho GET missing. Không gọi `mayRead` và `staffCanReadDoc` thêm lần nữa trong ba rule.

| Nhánh | admins exists | uid exists | uid get | email index exists+get | linked profile get index+profile | dept get | Tối đa |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Staff UID ACTIVE, claim thường | 1 | 1 | 1 | 0 | 0 | 1 | **4** |
| Staff UID với admin claim không hợp lệ (hồ sơ còn ACTIVE) | 1 | 2 (isAdmin+actor) | 2 (isAdmin+actor) | 0 | 0 | 1 | **6** |
| Staff email-linked, không có UID doc | 1 | 1 | 0 | 2 | 2 | 1 | **7** |
| Admin có claim đúng, profile UID ACTIVE | 0 | 1 | 1 | 0 | 0 | 0 | **2** |
| Admin không có profile UID, claim hợp lệ | 0 | 1 | 0 | 0 | 0 | 0 | **1** |
| Admin qua collection admins với UID ACTIVE | 1 | 1 | 1 | 0 | 0 | 0 | **3** |

Nếu được cấp custom grant, `dept get` **không thực hiện** (short-circuit). Danh sách trên là trần logic tĩnh; cần thêm dấu vết emulator cho từng request nhạy cảm trước khi quyết định release. Nếu query client không có điều kiện `entity` và người dùng không phải cross-entity reader, Firestore **từ chối toàn query**, đúng hành vi bảo mật.

## 4. Tương thích giao diện

`ERPContext` trước bản vá mở realtime listener `erp_payments`/`erp_finance_entries` cho mọi staff, kể cả khi menu ẩn. Bản vá tránh subscribe khi không có module, đồng thời xóa dữ liệu state khi mất quyền và bật lại listener khi chữ ký grants thay đổi (không dựa vào địa chỉ email để phân quyền). `erp_inventory` không nằm trong danh sách đồng bộ của context này; mọi listener trực tiếp tại các màn hình chức năng khác cần test kỹ trước release.

**Rủi ro cần kiểm tra với người dùng thật trong staging:**
1. Bộ phận Kinh doanh dùng hợp đồng → thanh toán, đề nghị thanh toán, CRM/ báo giá với alias.
2. Bộ phận Kho/QA/CSKH liên kết `erp_inventory` trong quét serial/MES.
3. Ban TGĐ có danh sách phòng ban thật; Finance được cấp module nhưng không được sửa amount ngoài guard.
4. Lịch sử được nhập trước đây không có `entity`: GET fallback MIG, LIST không lọc chỉ dành cho quyền cross-entity; client phải lọc.
5. Revoke `customSubsystems` và `allowedSubsystems` phải có hiệu lực sau khi snapshot mới được cấp; không dựa vào token Auth cũ.

## 5. Kiểm thử / tiêu chí nghiệm thu

Workflow: `.github/workflows/mig-gap3-permission-qa.yml`; test: `docs/qa/tests/mig-gap3-subsystem-access.test.ts`. Tất cả sử dụng fixture giả và Emulator trên `demo-mig-rules`, tuyệt đối không trỏ project thật.

- `bun install --frozen-lockfile`; `npm --prefix functions ci`
- `bun run lint`, `bun run build`, `npm --prefix functions run build`
- `bun run test:rules` kiểm soát hồi quy; riêng negative/positive probes của Gap 3
- Bằng chứng CI phải có tổng PASS/FAIL và log, file `qa-test-results/mig-gap3-subsystem-rights.json`.

**Chưa được coi là nghiệm thu:** chỉ một bộ test xanh. Cần duyệt ngoại lệ liên phòng ban, test thử menu/queries qua UI ở emulator/staging và số đếm lookup.

## 6. Hướng phát hành & rollback — chỉ sau khi owner duyệt

1. Người vận hành kiểm `erp_departments/dept-perm-*` của **named DB MIG** và danh sách `erp_users` liên quan (chỉ đọc, tránh tải dữ liệu nhạy cảm); chốt mô hình quyền và người dùng bị từ chối. Chuẩn bị backup/snapshot release và phương án phục hồi. Không seed dữ liệu thử vào production.
2. Owner duyệt PR và riêng bước phát hành rules. Người được phân quyền dùng **operator script Rules API dành riêng Firestore named DB MIG**; KHÔNG dùng `firebase deploy`, `firebase deploy --only firestore:rules` hoặc deploy trần ở project chia sẻ.
3. Lưu `rulesetId` / `releaseId` live **trước** apply, chờ khoảng 4 phút, xác minh release live rồi mới smoke test. Nếu API trả 503, kiểm live release trước khi retry.
4. Rollback bằng operator script ghi lại **rulesetId trước đó** cho đúng release của named DB MIG, không chạm `(default)`, Storage hay Functions. Test lại quyền admin, kế toán, Kho, Kinh doanh, HR, LOCKED và liên pháp nhân.
5. Phần đổi React sau khi owner duyệt merge mới đồng bộ GitHub qua AI Studio → Publish; phải kiểm hai URL mới nhận phiên bản. **Không tự publish**.

## 7. Quyết định cần chủ dự án xác nhận

- Các màn hình nào đọc Finance/Kho/Payment ngoài đúng ba phân hệ trên?
- Có dùng quyền custom `15_TAI_CHINH` như *read-only Finance* không (write vẫn qua guard Kế toán/BGĐ)?
- Có chắc 9 doc `dept-perm-*` đúng ID như `rbacSeedData.ts` trong named DB MIG?
- Khi phòng ban đổi cấu hình, có cần API sync thông báo/refresh ngay cho người dùng đã đăng nhập hay chờ listener cập nhật?

Đến khi được chốt, PR nên giữ **Draft**, không merge/deploy.


## 8. Mở rộng QA WRITE — phát hiện 4 đường sai quyền (05/11/2026, lượt kiểm tra tiếp theo)

Đã thêm 6 probe WRITE độc lập vào CI trước khi sửa. [Run RED #41903650302](https://github.com/caoanh104/MIG/actions/runs/41903650302), commit `937e3986`: **30/34 PASS; bốn FAIL có thật**, trong khi nhóm control 42/42 và edge 47/47 PASS.

| Probe | Hiện tượng trên code trước vá WRITE | Quy tắc sau vá |
| --- | --- | --- |
| G3-029 | Nhân viên HR có Auth token stale/giả `departmentCode: PHONG_TAI_CHINH_KE_TOAN` vẫn **UPDATE** được mô tả sổ Finance | Chỉ hồ sơ `erp_users` ACTIVE và đúng phòng ban mới được chỉnh theo quyền Finance |
| G3-031 | Finance pháp nhân MIG sửa được mô tả sổ của MVN | Mọi CREATE/UPDATE Finance phải khớp pháp nhân, ngoại trừ admin thật |
| G3-032 | Nhân viên HR có Auth token stale/giả `departmentCode: PHONG_MUA_HANG_KHO` vẫn **UPDATE** được tồn kho | Kho/MES/BGĐ dựa trên persisted profile, không dựa thuần token |
| G3-034 | Finance đổi được `entity` của bản ghi kế toán đang có | Khóa `entity` khi UPDATE đối với non-admin |

Đã thêm probe mới G3-035–039: HR giả Finance CREATE bị chặn, Finance CREATE hợp lệ được phép, không cho CREATE chéo pháp nhân, và kiểm thử CREATE/UPDATE cho **tài khoản liên kết email cũ**. Kết quả CI của commit cuối phải được kiểm tra riêng trước khi gọi PASS.

### Bộ quy tắc mới và khả năng tương thích

- `inventoryWriteAllowed(data, updating)`: dùng `subsystemActor()`, `inventoryProfile()`, `profileSees()` và giữ ngoại lệ admin đổi pháp nhân; tránh nhân đôi truy vấn qua `staffCanReadDoc`.
- `financeLedgerCreateAllowed(data)`: bộ phận Finance hoặc BGĐ có hồ sơ hợp lệ được CREATE PENDING cùng pháp nhân; trạng thái APPROVED/PAID/REJECTED vẫn cần kế toán trưởng/BGĐ/admin **xác minh bằng hồ sơ server**.
- `financeLedgerUpdateAllowed(data)`: phân quyền Finance sửa trường thường nhưng khóa `amount/status`; Kế toán trưởng/BGĐ/admin mới được duyệt trạng thái. Nhân sự không được đổi pháp nhân; admin vẫn có ngoại lệ như trước.
- Quyền `customSubsystems: ['15_TAI_CHINH']` **chỉ cấp READ**, không tự cấp CREATE/UPDATE/confirm.
- **Thay đổi hành vi cần owner review:** claim-only `financeDuty` / `canConfirmAccountingCash` hoặc `departmentCode` không còn đủ để ghi sổ Finance nếu hồ sơ hiện tại không xác nhận; những tài khoản nghiệp vụ đặc biệt phải có cấu hình profile chính thức hoặc được thiết kế ngoại lệ có kiểm soát. Chưa triển khai.

### Đếm lookup max của helper WRITE mới (không dựa vào cache)

| Nhánh WRITE | admins | erp_users/uid | email index + linked profile | Tổng max |
| --- | ---: | ---: | ---: | ---: |
| UID thường, không admin claim | 1 | 1 exists + 1 get | 0 | **3** |
| UID mang admin claim nhưng profile không khớp | 1 exists admins + 1 exists + 1 get kiểm claim | 1 exists + 1 get actor | 0 | **5** |
| Email-linked (không có UID profile) | 1 exists admins | 1 exists uid | 1 exists + 2 get index + 1 get profile | **6** |
| Admin thật (không có UID profile) | 1 exists UID để check claim | 0 thêm | 0 | **1** |

`entity` bất biến được kiểm tra **trong cùng helper**, tái dùng cờ `admin`; không gọi `entityUnchanged()` lặp lại (đặc biệt với Auth claim stale), tránh vượt ngân sách ≤7. Đường admin có hồ sơ UID có thể tốn thêm exists+get, nhưng vẫn ≤7. Đây là **phân tích tĩnh nhánh**, không phải đo billing thực tế; Emulator và review quy tắc cần bổ sung trước duyệt.

**Các đường WRITE khác vẫn cần audit riêng:** `erp_payments` trạng thái xác nhận và các helper chia sẻ như `isAccountingOrAdmin()` / `canConfirmCash()` có thể tiếp tục dùng claims ở các collection khác. Bản vá Payment chỉ giới hạn pháp nhân, không xóa quyền xác nhận qua claim đang có vì rủi ro gián đoạn nghiệp vụ thanh toán. Mọi thay đổi quyền phải được owner duyệt trước merge/deploy.



## 9. Gap3 — Payments WRITE red/green, điều kiện an toàn (05/11)

### Bằng chứng đã có

- [CI RED #41909432487](https://github.com/caoanh104/MIG/actions/runs/41909432487) tại `d7f099dc`: **44/48 PASS, 4 FAIL** sau khi thêm 9 probe G3-040–048. Bốn ca thực sự cho phép nhân sự MIG tạo/sửa chứng từ MVN và đổi pháp nhân; không phải lỗi test môi trường.
- [CI GREEN #41910009267](https://github.com/caoanh104/MIG/actions/runs/41910009267) tại `a195b321`: **48/48 PASS**, bao gồm CREATE hợp lệ cùng pháp nhân, từ chối CREATE/UPDATE chéo và giữ ngoại lệ admin. [Continuous QA #41910009295](https://github.com/caoanh104/MIG/actions/runs/41910009295) cũng **SUCCESS**.
- Phát hiện tiếp `entity: ALL` mang nghĩa chia sẻ **READ**: [CI RED #41910527978](https://github.com/caoanh104/MIG/actions/runs/41910527978) tại `b0f6a1dc` cho **52/54 PASS, 2 FAIL** (G3-049/050). Người dùng nội bộ có thể tạo/sửa phiếu Payment của `ALL`. Đã sửa ở commit `e041211b`, kết quả **phải đợi CI head mới** trước khi tuyên bố xanh. Probe G3-051/052 xác nhận nhân sự email-linked vẫn được CREATE/UPDATE đúng pháp nhân; G3-053 kiểm email chưa verified; G3-054 kiểm ngoại lệ admin.
  
### Chính sách đã điều chỉnh (CHỈ NHÁNH DRAFT)

| Operation | Non-admin ACTIVE + verified | Admin có quyền thực | Trạng thái/khác |
| --- | --- | --- | --- |
| CREATE Payment | Chỉ pháp nhân tương ứng MIG/MVN/MSG (không entity ALL); không thêm điều kiện module KD08 cho WRITE để giữ luồng hiện tại | Có thể tạo liên pháp nhân theo semantics cũ | Giữ `paymentCreateStatusOk` về mặt hành vi: chưa có quyền kế toán chỉ được PENDING/REQUESTED |
| UPDATE Payment | Chỉ đúng pháp nhân của chứng từ hiện tại, **khóa thay đổi entity**; chặn `ALL`; khóa amount, contractId, receiptCode như trước | Giữ ngoại lệ sửa liên pháp nhân | Trường trạng thái/xác nhận chỉ KTT, BGĐ, admin hoặc claim được phép như trước |
| GET/LIST Payment | Kiểm KD08/alias + phạm vi pháp nhân | Ngoại lệ admin | Không đổi so với phần READ Gap3 |

**Lưu ý:** Quyền *đọc* module `KD08` không tự cấp quyền xác nhận tiền. Ngược lại, luồng ghi Payment đang cho phép nhiều nhân viên nội bộ tạo phiếu PENDING trong pháp nhân của mình. Việc siết WRITE theo phòng ban/Sales module, hoặc bỏ quyền xác nhận dựa vào Auth claim, là **quyết định nghiệp vụ chưa được duyệt**, không tự thay.

### Số lookup `get/exists` đường Payment WRITE (phân tích tĩnh không dựa cache)

Hàm `paymentCreateAllowed` / `paymentUpdateAllowed` dùng cùng một `isAdmin` và một `subsystemActor`, tránh gọi lại `isInternalStaff`, `paymentConfirmLocked` + `isAccountingOrAdmin` nối tầng.

| Đường chạy | admins | erp_users UID | email index/profile | claimLive | Tổng tối đa |
| --- | ---: | ---: | ---: | ---: | ---: |
| UID non-admin | 1 | 1 exists + 1 get | 0 | 0 (hoặc 1 exists + 1 get khi claim đặc quyền tồn tại) | **3–5** |
| Email-linked | 1 | 1 exists | 1 exists + 2 get email-index + 1 get linked-profile | 0 hoặc 1 exists UID khi có claim đặc quyền | **6–7** |
| Admin claim hợp lệ | 0 | 1 exists (+1 get nếu UID tồn tại) | 0 | 0 | **1–2** |

Không tính cache/reuse của Rules Engine. Kết quả emulator chứng minh deny/allow nhưng **không đo trực tiếp số lookup**; trước khi duyệt release vẫn phải đối chiếu người dùng mẫu/staging và dữ liệu phòng ban thật. Không thay đổi release MIG, bucket Storage, Firebase default DB, IAM hoặc seed Production.

### Hành động trước merge / rollback

Owner xác nhận ngoại lệ liên phòng Sales/Finance/MES, quyền KTT xác nhận qua claim, 9 cấu hình department canonical, kết quả UAT và tên nhân sự được gán trong hệ thống. Nếu owner duyệt, operator áp dụng **chỉ Firestore named DB MIG** bằng Rules API operator script; lưu ruleset/release cũ, đợi khoảng bốn phút, đối chiếu release live, rollback đúng release trước đó bằng script nếu không đạt. Tuyệt đối không dùng `firebase deploy --only firestore:rules` trong project dùng chung.


## 10. Gap3 — chặn Auth claim cash stale và quyền tự nâng cấp (05/11)

**Lý do:** `paymentCanConfirmWithActor` trước đây OR trực tiếp `request.auth.token.financeDuty`, `departmentCode`, `canConfirmAccountingCash` với `claimLive()`. Một nhân viên ACTIVE bị hạ quyền nhưng còn ID token cũ có thể ghi `status/accountingStatus` vào phiếu thu đang chờ. Trên `main@7bf9672`, `isSelfUserProfileUpdate` cũng **thiếu** `fieldLocked('canConfirmAccountingCash')`, trong khi trigger `syncErpUserAccess` đồng bộ trường này vào Auth claims. **Đây là lỗ hổng quan sát bằng mã/test trên Emulator, không phải bằng chứng dữ liệu Production bị xâm nhập.**

**Bằng chứng RED trước sửa:**
- [CI #41917669764](https://github.com/caoanh104/MIG/actions/runs/41917669764), commit `62a0a54c`: **59/64**, 5 FAIL, bao gồm token KTT/BGĐ stale của HR, token cash flag stale, email-linked HR stale. Test G3-058 lúc đó phụ thuộc dữ liệu đã bị test âm thay đổi nên không dùng làm bằng chứng.
- [CI #41918185718](https://github.com/caoanh104/MIG/actions/runs/41918185718), commit `e5ffffe4`: **60/67**, 7 FAIL. Cải tiến tách từng phép thử xác nhận tiền qua `resetCashReceipt()`. Bổ sung G3-065 tự ghi quyền `canConfirmAccountingCash` (ALLOW trái mong đợi); G3-066 quyền ủy quyền được lưu server cần ALLOW; G3-067 quyền đã thu hồi nhưng token cũ còn cache phải DENY.
- [Continuous QA #41918185787](https://github.com/caoanh104/MIG/actions/runs/41918185787) **SUCCESS** ở commit RED `e5ffffe4`, chứng minh kiểm thử hồi quy hiện có chưa phủ 7 ca mới.

**Bản vá (chỉ Draft PR này):** `paymentCanConfirmWithActor` dùng `admin || cashProfile(actor) || actor.canConfirmAccountingCash===true` **trên hồ sơ ACTIVE được nạp qua UID/email verified**, bỏ hoàn toàn token-only grant ở Payment. Thêm `fieldLocked('canConfirmAccountingCash')` vào self-update để không thể tự nâng quyền. `canConfirmAccountingCash` của nhân viên được ủy quyền hợp lệ phải có trong persisted `erp_users` (trigger `syncErpUserAccess` đã dựa trên trường này). Không đổi `canConfirmCash()` ở các collection khác trong lượt này.

**Lookup mỗi request:** nhánh email-linked trên Payment vẫn `isAdmin` admins exists=1 + uid exists=1 + email index exists+get=2 + linked profile index+profile get=2 = **6**; không còn `claimLive()` phụ, so với trần cũ 7. UID thường **3**, token admin không khớp profile có thể tăng thành **5**, đều ≤7. `fieldLocked` so sánh trên dữ liệu request/resource, **0** lookup tăng thêm.

**Chặn merge/deploy:**
- Cần đối soát tài khoản trước đây được cấp `canConfirmAccountingCash` **chỉ qua Auth claim** nhưng chưa mirror vào `erp_users`. Các tài khoản đó có thể mất quyền xác nhận trên server sau khi áp dụng, đây là thay đổi bảo mật chủ đích cần owner duyệt.
- Hiển thị nút trên UI có thể còn dựa trên token stale tới khi đồng bộ, song backend từ chối; cần staging UAT với KTT/BGĐ, staff ủy quyền, revoke/lock và phản hồi lỗi.
- Riêng **[Draft PR #52](https://github.com/caoanh104/MIG/pull/52)** tách một dòng `fieldLocked` thành hotfix từ `main` vì rủi ro hiện tại độc lập với Gap3. Nếu #52 được owner duyệt/merge trước, PR #50 vẫn cần merge `main` vào nhánh và chạy CI lại để không trùng bản vá.
- Không áp dụng rules lên project dùng chung tự động; chỉ operator dùng release của **named MIG DB** sau phê duyệt; lưu release cũ, rollback bằng operator script, đợi đồng bộ rồi smoke; không ghi Production trong các test.


## 11. Gap3 — quyền nhập hóa đơn điện tử trên phiếu thu (05/11, bổ sung TDD)

**Căn cứ giao diện/code:** `src/context/ERPContext.tsx::savePaymentInvoice()` yêu cầu `canConfirmAccountingCash` để nhập `invoiceNumber` và `invoiceDate`. Nhưng bảo vệ nút UI không đủ: Firestore Rules trên Draft PR #50 trước bản vá vẫn cho nhân viên thường ghi trực tiếp hai trường này vào phiếu `erp_payments` có cùng pháp nhân, dù họ không có quyền kế toán.

**RED đã kiểm chứng bằng Firebase Emulator:** Commit `c50cabaaca9507db9a7087714df587d97432dee4`, [CI #41935742713](https://github.com/caoanh104/MIG/actions/runs/41935742713) báo **75/80 PASS, 5 FAIL, 0 ERROR**; đúng G3-073/074 (CREATE hóa đơn giả), G3-076/077 (UPDATE số/ngày), G3-079 (xóa số hóa đơn đã nhập). Ba positive G3-075/078/080 PASS: nhân viên tạo phiếu với placeholder hóa đơn rỗng, KTT nhập hóa đơn, nhân viên sửa mô tả không đụng hóa đơn. Tất cả là fixture `demo-mig-rules`, **không phải chứng minh có giả mạo trên Production**.

**Bản vá nhỏ — `firestore.rules`:**
- `paymentCreateAllowed()`: non-accountant chỉ được để `invoiceNumber/invoiceDate` vắng mặt hoặc chuỗi rỗng; có quyền kế toán theo persisted ACTIVE `erp_users` mới được ghi giá trị hóa đơn.
- `paymentUpdateAllowed()`: non-accountant không được thay đổi **hoặc xóa** hai trường trên (`affectedKeys`); đổi `description` trên phiếu pending hợp lệ vẫn cho phép.
- Bảo vệ server-side áp dụng trực tiếp trên Firestore; UI kiểm tra quyền vẫn giữ nguyên, không mở quyền xác nhận tiền và không siết luồng tạo phiếu pending của nhân viên.
- **Tác động lookup: 0 `get()/exists()` mới**. Tái dùng biến `accounting`/actor của hai hàm payment đã được tính; tối đa email-linked **6** và UID thông thường **3**, dưới trần **≤7**. Hai phép kiểm tra chỉ đọc `keys()` và `diff().affectedKeys()` trên request/resource.

**Bộ kiểm thử mới:** `docs/qa/tests/mig-gap3-subsystem-access.test.ts`, G3-073..080. Điều kiện nghiệm thu: Gap3 CI **80/80** và Continuous QA thành công ở HEAD có cả test và bản vá; nếu CI chưa hoàn tất, không gọi bản vá đã nghiệm thu. Việc merge/release phải do owner duyệt độc lập, đối soát grants KTT/BGĐ/ủy quyền tại MIG named DB, chạy staging UAT và dùng operator script Rules API cho **riêng MIG DB**, snapshot release cũ + rollback, chờ ~4 phút trước smoke; không dùng `firebase deploy` chung.
