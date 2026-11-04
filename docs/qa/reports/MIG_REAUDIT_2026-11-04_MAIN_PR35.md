# MIG — Báo cáo QA kiểm tra lại sau PR #34 (04/11/2026)
**Thực hiện:** 04/11/2026, khoảng 13:07–13:15 (giờ Hà Nội).  
**Đối tượng:** `caoanh104/MIG` (private).  
**Môi trường:** GitHub Actions Node 24 / Bun 1.4.4 / Java 21, Firebase Authentication + Firestore named DB + Storage + Functions Emulators. Chỉ dùng dữ liệu giả; **không thao tác dữ liệu Production**.

## 1. Kết luận

**Mã nguồn chính `main@bc3227546ec79566158c3dac6e973f6b8164ebd3` chưa đạt kiểm thử quyền tạo tệp hỗ trợ:** 3/7 negative Storage probes FAIL như Issue #33 trước đây.  
**Bản sửa đề xuất PR #35 (commit `578746c4519b33d0f23c172f80bcb4f4e0a53a5e`) đã đạt các kiểm thử độc lập trên Emulator:** 9/9 Storage probes + callable grant integration PASSED, ngoài các test chung. Tuy nhiên **chưa merge / chưa xác nhận deploy** nên tình trạng `main`/Production **chưa được sửa bằng PR #35**.
**PR #36 sửa lỗi quyền duyệt tờ trình (403) đang mở**, cần triển khai và kiểm tra thực tế riêng.

## 2. Hai lượt kiểm thử độc lập

| Kiểm tra | `main@bc322754` (PR #37 QA) | Nhánh PR #35 (PR #38 QA) |
|---|---|---|
| Frozen install Bun 1.4.4 | PASS | PASS |
| TypeScript typecheck | PASS | PASS |
| Vite production build | PASS | PASS |
| Functions dependencies / build | Chưa có function mới | PASS |
| 25 domain probes | **25/25 PASS** | **25/25 PASS** |
| 42 Firestore probes | **42/42 PASS** | **42/42 PASS** |
| 47 cross-entity/locked-account probes | **47/47 PASS** | **47/47 PASS** |
| Storage access/ownership probes | **4/7 PASS; 3 FAIL** | **9/9 PASS** |
| Callable grant with named Firestore/Auth/Functions emulators | Không có hàm | **PASS** |
| Các unit/Rules tests tích hợp sẵn, gồm salesProcess | PASS | PASS |
| **Tổng các probes có số đếm rõ ràng** | **118/121 PASS, 3 FAIL** | **123/123 PASS** |
| **CI chung** | **FAIL** (3 probes Storage) | **SUCCESS** |

### Chứng cứ trực tiếp
- **Main CI:** [Run 41783674523](https://github.com/caoanh104/MIG/actions/runs/41783674523). Console `QA_DOMAIN_SUMMARY=25/25`, `QA_SUMMARY=42/42`, `QA_EDGE_SUMMARY=47/47`, `QA_STORAGE_SUMMARY=4/7`. Các unit + Firestore/Storage rules chung đã PASS.
- **PR #35 candidate CI:** [Run 41783763779](https://github.com/caoanh104/MIG/actions/runs/41783763779). Console `QA_DOMAIN_SUMMARY=25/25`, `QA_SUMMARY=42/42`, `QA_EDGE_SUMMARY=47/47`, `QA_STORAGE_SUMMARY=9/9`, `uploadGrant.test.ts: passed`, `grant.emulator.test.ts: passed`.
- Hai CI cung cấp console logs và artifacts (JSON) trên GitHub Actions; CI được tạo trên nhánh QA riêng. **Không merge** nhánh QA.

## 3. Ba vấn đề vẫn tồn tại trên main

Đều liên quan `storage.rules` trong PR #31 (đã merge):

1. Tài khoản đã đăng nhập nhưng không sở hữu ticket tạo tệp trong prefix của người khác: **ALLOW thay vì DENY**.
2. Tài khoản `email_verified:false` tạo tệp: **ALLOW thay vì DENY**.
3. Tài khoản đã đăng nhập tạo tệp dưới mã ticket không tồn tại: **ALLOW thay vì DENY**.

**Bằng chứng:** [Issue #33](https://github.com/caoanh104/MIG/issues/33) cùng CI main phía trên. Chưa kiểm chứng Production có triển khai đúng rules tương ứng hay không.

## 4. PR #35 đã xử lý theo hướng nào?

PR #35 thêm `grantSupportUpload` (Cloud Functions v2) để kiểm phiếu trên **Firestore named database** trước khi cấp custom claim `migUploadTicket` + `migUploadExp` có hạn 10 phút. Storage Rules chỉ cho create tại `mig-support/{ticketId}/{uid}/{fileId}` khi token có claim phù hợp, người gửi là uid trên path và thỏa định dạng/loại/kích cỡ tệp. Bản sửa dùng tên kho/bucket riêng; không dùng `firestore.get` của Storage Rules để đọc named database.

Trong emulator, bộ 9 phép thử Storage và kiểm thử tích hợp cấp claim từ callable đã PASS độc lập.

**Điểm cần chốt trước khi phát hành:**
- Đây là **giải pháp chưa merge**, chưa chứng minh đã cấp IAM service account/triển khai Firebase Functions, named Firestore Rules, Storage bucket rules và client đồng bộ trên Production. Theo đúng tài liệu [PR #35](https://github.com/caoanh104/MIG/pull/35), thứ tự bắt buộc là chuẩn bị IAM → deploy đúng một Function → cập nhật rules lên đúng named DB/bucket → publish web. Tuyệt đối **không deploy Firestore Rules vào database mặc định hoặc Storage Rules vào bucket dùng chung**.
- Claim cấp theo **ticket trong 10 phút**, không ràng buộc một file ID duy nhất; người đã được cấp quyền có thể tải thêm tệp không được tham chiếu trong phiếu (tệp mồ côi). PR #35 đã ghi nhận rủi ro này và có script thống kê orphan (không tự xóa).
- Nếu một ticket bị đóng/reassign hoặc profile bị khóa **sau khi đã nhận claim**, token còn hạn có thể tạo thêm tệp đến khi hết 10 phút, trừ khi Auth token có `locked=true` hoặc thu hồi theo cơ chế tin cậy. Cần quyết định có chấp nhận khoảng trễ thu hồi này hay không và thêm test theo chính sách đã thống nhất.
- Nên giám sát số lần cấp quyền/upload, đối soát file thực có với metadata phiếu, TTL xóa orphan an toàn, retry khi hàm cấp claim lỗi và môi trường đăng nhập web.

## 5. Rủi ro mới ngoài Storage: tờ trình giá và duyệt thay

PR #34 đã merge lên main, thêm phân loại đơn, tờ trình giá, định tuyến duyệt theo hạn mức. `bun run test:rules` và `salesProcess.test.ts` vẫn **PASS** trên commit main vừa kiểm tra.

Nhưng [PR #36](https://github.com/caoanh104/MIG/pull/36) vẫn **đang mở** và mô tả thực tế trước đó: bản rules triển khai đã rollback do **403** khi Ban TGĐ duyệt thay tờ trình (đặc biệt hồ sơ `usr-*` liên kết email), nghi vượt số lần tra cứu tài liệu Firestore. Đây là thông tin báo cáo của người sửa **không được kiểm chứng bằng QA trên Production**, cần xử lý và kiểm lại trên Staging với user/claims/uid thực.

**Điểm chưa thống nhất trong PR #36:** quy tắc **tạo** tờ trình dùng ngưỡng cố định `200.000.000` đồng, còn quy tắc **trình lại** đọc cấu hình từ `erp_settings`. Nếu Ban TGĐ cấu hình ngưỡng khác, route duyệt ở client có nguy cơ không khớp rule server trong lần tạo đầu. PR #36 tự ghi nhận giới hạn này; trước khi merge cần chốt giải pháp nhất quán và test mức thấp hơn, đúng bằng và cao hơn ngưỡng tùy chỉnh.

## 6. Lệnh bàn giao Grok

1. **Không đánh dấu #33 đã khắc phục trên Production.** Kiểm mã/bằng chứng [PR #35](https://github.com/caoanh104/MIG/pull/35) cùng [CI thành công](https://github.com/caoanh104/MIG/actions/runs/41783763779); duyệt security/IAM/orphan risk trước khi merge/deploy.
2. Kiểm [PR #36](https://github.com/caoanh104/MIG/pull/36) và giải quyết luồng duyệt thay 403 + bất nhất ngưỡng tùy chỉnh, bổ sung test theo named Firestore và hồ sơ `usr-*`.
3. Sau merge, chạy **bản `main` mới nhất** với frozen install, build, test:rules, test:grant; thử Staging với report ticket thật giả lập, người gửi, người được giao, user ngoài, admin, email chưa verified, locked, tickets đã đóng/reassigned.
4. Xác nhận rules nào đã được triển khai lên **đúng tài nguyên Production** trước khi đánh dấu lỗi đã fix thực tế. QA không tự triển khai.
5. Bộ 125 test case ban đầu **chưa được nghiệm thu E2E**; kết quả probes trên chỉ xác minh một phần quyền và hàm nghiệp vụ. Cần UAT các phân hệ tài chính, sản xuất, hợp đồng, kho, bảo hành trên staging.

**Release recommendation:** **No-Go đối với tính toàn vẹn quyền tải tệp trên main hiện tại**; PR #35 có bằng chứng đủ tốt để đề xuất code review tiếp, không tự động gộp. PR #36 cần xử lý riêng. Không thay đổi main hoặc Production trong lượt rà soát QA này.

## 7. QA bổ sung trên PR #36 mới nhất — xác nhận lỗi P0 ngưỡng tùy chỉnh

Sau khi báo cáo này được lập, PR #36 chuyển sang commit `8d5a7642defe0d6ea61064cdeea2ec3b8efadef5`, đã bổ sung lọc tài khoản LOCKED và kiểm ngưỡng. Tôi chạy lại bằng phép thử **tạo mới đơn 150M theo tuyến Ban TGĐ khi ngưỡng pháp nhân hạ xuống 100M**:
- Thao tác chỉnh `erp_settings` xuống **100.000.000 VND**: PASS.
- Client `routeForAmount` đúng khi chỉ đến Ban TGĐ ở 150M > 100M.
- `setDoc` tạo mới tờ trình với `routeTo='BAN_TONG_GIAM_DOC'`: **PERMISSION_DENIED (FAIL)**. Tuyến trưởng phòng cũng bị từ chối ở cùng số tiền.
- **Nguyên nhân xác nhận trong mã:** `migSalesCreateOk()` vẫn dùng mốc tĩnh `amount < 200000000` để quyết định tuyến, trong khi `lowRouteWithinSettings()` áp cấu hình chỉ với tuyến trưởng phòng.
- Bằng chứng: [QA PR #39](https://github.com/caoanh104/MIG/pull/39), [CI run 41784452762](https://github.com/caoanh104/MIG/actions/runs/41784452762), [Issue #40 bàn giao Grok](https://github.com/caoanh104/MIG/issues/40).

**Không chấp thuận merge PR #36 trước khi** Grok bổ sung test ALLOW/DENY cho threshold=100M / 200M / 300M và cả hai tuyến, cùng kiểm trần quyền get/exists ở Staging. Chưa thử Production và không sửa `main`.
