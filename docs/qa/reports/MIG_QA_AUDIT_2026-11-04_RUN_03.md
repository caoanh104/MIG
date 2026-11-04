# MIG – BÁO CÁO KIỂM THỬ QA / BÀN GIAO GROK
**Ngày kiểm thử:** 04/11/2026  
**Kho:** `caoanh104/MIG` (private)  
**Phạm vi:** rà 125 Test Case + chạy unit tests/Firestore Emulator trên mã nguồn; không đăng nhập Production.  
**Phiên bản bằng chứng:** `3167b71ad2893dc4ead256d91d1ae194f77ab8b8` (mã được dùng cho run cuối; tài liệu được thêm vào nhánh sau run)  
**GitHub Actions:** [Run 41752610622](https://github.com/caoanh104/MIG/actions/runs/41752610622)  
**Nhánh tập hợp QA:** `qa/mig-test-plan-20261104`, [Draft PR #17](https://github.com/caoanh104/MIG/pull/17) — **CHƯA MERGE**.

> **KẾT LUẬN: NO-GO về bảo mật / quyền dữ liệu và toàn vẹn chứng từ.** Đây là kết luận kiểm thử mã nguồn và Firebase Emulator theo yêu cầu nghiệp vụ, **chưa chứng minh Firebase Production đã triển khai cùng rules, và chưa kiểm thử giao diện đầu-cuối**. Không được dùng số Pass của unit tests để xác nhận 125 nghiệp vụ đã được nghiệm thu.

## 1. Tóm tắt bằng chứng

| Nhóm | Số phép thử | PASS | FAIL | Lỗi chạy bài test |
|---|---:|---:|---:|---:|
| Quyền Firestore và bất biến chứng từ (emulator) | 41 | 16 | **25** | 0 |
| Hàm nghiệp vụ BOM, serial, pipeline, thu tiền, bảo hành | 25 | 21 | **4** | 0 |
| **Tổng** | **66** | **37** | **29** | **0** |

- Trong **125 Test Cases**, có **34 mã** (gồm **31 P0**) được đối chiếu bằng ít nhất một phép thử kỹ thuật. Một mã có thể có nhiều phép thử, bao gồm cả PASS lẫn FAIL. **91 mã còn lại chưa có phép thử tương ứng trong lượt này.**
- **Không có Test Case nghiệp vụ nào được đánh dấu nghiệm thu E2E toàn phần**: chưa chạy giao diện bằng người dùng thực, chưa làm bài kiểm thử đồng thời kho, chưa phục hồi backup, chưa xác minh hạ tầng Production.
- [BẢNG TỪNG CA: 125 test case với trạng thái và số Pass/Fail của phép thử liên quan](./MIG_QA_125_CASE_STATUS_2026-11-04.csv) – duy trì trạng thái **CHƯA CHẠY** đối với tiêu chí nghiệm thu đầu-cuối.
- [Test Firestore chi tiết](../tests/mig125-firestore-audit.test.ts) và [test domain](../tests/mig125-domain-utils.test.ts), kèm JSON artifacts tải từ [lượt CI cuối](https://github.com/caoanh104/MIG/actions/runs/41752610622).

### Các bước đã PASS
- `bun run lint` (TypeScript typecheck), `bun run build` (đóng gói production) – PASS.
- Unit test tài chính và email cổng khách hàng – PASS.
- Unit tests SLA, màn hình chụp báo lỗi, UX safety, nhãn tiếng Việt – PASS trong lượt CI.
- Một số kiểm soát: khách A bị chặn đọc hợp đồng khách B; khách ẩn danh không đọc hợp đồng nội bộ; CMS bản nháp không công khai; nhân viên thường không tự đổi role tối cao; Sales không đổi `paidAmount` trực tiếp; không sửa/xóa audit log thông thường.
- Các hàm truy serial theo dải, serial không tồn tại, hạn bảo hành, tiến trình lead, và một số trường hợp phiếu thu đúng trạng thái – PASS.

### Các bước FAIL hoặc bị chặn
- `bun run test:rules`: **FAIL có chủ đích** vì test âm quyền pháp nhân trong `firestore.rules.test.ts` bắt được đọc chéo hợp đồng (bài kiểm thử này đang giúp ngăn đánh dấu đạt khi lỗi tồn tại). Vì dừng tại Firestore, bài Storage rules trong cùng lệnh **chưa chạy ở lượt cuối**; đã PASS ở [run trước](https://github.com/caoanh104/MIG/actions/runs/41750158569).
- Ma trận Firestore mở rộng: 25 FAIL như liệt kê dưới đây.
- Test hàm nghiệp vụ: 4 FAIL.
- `bun.lock` lệch `package.json`/trình giải Bun: `bun install --frozen-lockfile` FAIL và bước kiểm tra `git diff --exit-code -- bun.lock` FAIL. Theo dõi [#18](https://github.com/caoanh104/MIG/issues/18).

## 2. 29 phép thử không đạt – nhóm theo nguyên nhân (không phải 29 lỗi độc lập)

| Nhóm gốc | Số FAIL | Bằng chứng và tác động | Issue Grok |
|---|---:|---|---|
| Cô lập pháp nhân | 8 | Sales MIG đọc được MVN: khách hàng, hợp đồng, nhân viên, sổ tài chính, hoa hồng, kho, tài sản, dự án | [#19](https://github.com/caoanh104/MIG/issues/19) |
| Phân quyền theo vai trò/trường nhạy cảm | 6 | Sales đọc lương và hoa hồng người khác; thay hoa hồng, sổ tài chính, số lượng kho và giá vốn | [#20](https://github.com/caoanh104/MIG/issues/20) |
| Bất biến chứng từ/tiền và mã phiếu | 4 | Sales đổi giá trị hợp đồng đã ký, công nợ còn lại, liên kết phiếu thu; tạo trùng mã phiếu thu | [#21](https://github.com/caoanh104/MIG/issues/21) |
| Trạng thái tài khoản bị khóa | 2 | `status=LOCKED` vẫn đọc hợp đồng và tạo khách hàng khi có Firebase Auth token | [#22](https://github.com/caoanh104/MIG/issues/22) |
| Đặc quyền ký và hỗ trợ | 2 | Sales đọc `erp_signing_secrets`; tài khoản chưa xác minh email nhưng khai `admin@mig.com.vn` vẫn có quyền xem phiếu hỗ trợ | [#22](https://github.com/caoanh104/MIG/issues/22) |
| Phê duyệt và đề nghị thanh toán | 3 | Trưởng phòng tự duyệt tờ trình do mình tạo; Sales sửa số tiền tờ trình đã duyệt; Sales tạo payment request `APPROVED` | [#21](https://github.com/caoanh104/MIG/issues/21) |
| Tiện ích BOM và xác nhận thu | 4 | BOM quantity = 0/âm vẫn được `bomIsComplete` chấp nhận, `bomTotal` có thể âm; trạng thái `REJECTED` kết hợp `CONFIRMED` vẫn tính đã thu | [#23](https://github.com/caoanh104/MIG/issues/23) |
| **Tổng** | **29** | | |

### 2.1. Cô lập pháp nhân – P0
- `firestore.rules` dùng `isInternalStaff()` để cho READ nhiều collection mà không kiểm `resource.data.entity`.
- Lượt test dùng **hồ sơ Sales thuộc MIG**, bản ghi thuộc MVN; `getDoc` trả ALLOW cho 8/8 collection.
- **Phải áp dụng ở server/rules**, không chỉ dùng bộ lọc pháp nhân ở giao diện. Đồng thời cần điều chỉnh query LIST ở client để tuân quyền mới, và kiểm migration hồ sơ thiếu trường pháp nhân.

### 2.2. Dữ liệu nhạy cảm và thao tác tài chính/kho – P0
- `erp_employees` chứa `baseSalary` nhưng `allow read` cho mọi `isInternalStaff`. Firestore không tự che field bí mật của document: phải tách dữ liệu lương sang document/collection riêng hoặc API lọc.
- `erp_commissions`, `erp_finance_entries`, `erp_inventory`, `erp_price_policies` cho staff thông thường UPDATE các field quan trọng.
- Nên tách quyền đọc và sửa theo vai trò (Kinh doanh, Kế toán, Kho, HR, quản trị), hồ sơ/đơn vị sở hữu và field được thay đổi; kiểm bằng emulator theo vai trò thật.

### 2.3. Toàn vẹn hợp đồng, thanh toán và phê duyệt – P0
- `erp_contracts`: `paidAmount` có khóa kế toán nhưng `totalValue` / `remainingAmount` chưa bất biến phù hợp sau ký.
- `erp_payments`: `amount` được bảo vệ khi sửa, nhưng liên kết `contractId` còn thay được và mã `receiptCode` có thể trùng giữa document khác id.
- `erp_approvals`: nếu status không đổi, staff có thể thay số tiền của tờ trình đã duyệt; trưởng phòng có profile `DEPT_HEAD` được tự duyệt tờ trình do chính mình tạo.
- `erp_payment_requests`: staff có thể tạo record ngay với `status: APPROVED`.
- **Yêu cầu:** bất biến theo trạng thái và thẩm quyền; xét người tạo/người duyệt, ghi lịch sử không thể giả mạo; thay đổi bắt buộc phiên bản và duyệt lại; giao dịch tiền/idempotency bằng server-side transaction.

### 2.4. Khóa người dùng và quyền hỗ trợ/ký – P0
- `isInternalStaff()` nhìn thấy UID/profile hợp lệ nhưng **không kiểm `status='ACTIVE'`**, nên người bị khóa vẫn có quyền Firestore qua token còn hiệu lực.
- `isSupportVendor()` có nhánh đặc quyền theo email không buộc `email_verified=true`; kiểm thêm quyền tệp trong `storage.rules` và đồng bộ auth claims.
- `erp_signing_secrets` bị cấp READ cho mọi staff nội bộ, cần thu hẹp quyền và thiết kế link ký theo phạm vi, hết hạn, chống dùng lại.

### 2.5. BOM và phiếu thu – P1 (cần xác nhận quy tắc nghiệp vụ)
- `src/utils/projectBom.ts`: `bomIsComplete` chỉ kiểm đơn giá và số dòng, không kiểm `quantity > 0`; `bomTotal` không chặn số lượng âm. Grok cần thống nhất validation form + lớp ghi dữ liệu (không chỉ đổi một helper).
- `src/utils/financeReceipt.ts`: nếu `status=CONFIRMED` và `accountingStatus=REJECTED`, hàm đánh dấu đã thu. Cần quyết định trường nào có thẩm quyền và chuẩn hóa dữ liệu kế thừa.

## 3. Thứ tự giao việc cho Grok

1. **P0 – Khóa đọc chéo pháp nhân**: [#19](https://github.com/caoanh104/MIG/issues/19). Bổ sung luật legal entity + kiểm cùng pháp nhân, đúng người, truy cập Admin hợp lệ.
2. **P0 – Cắt quyền nhạy cảm của Sales**: [#20](https://github.com/caoanh104/MIG/issues/20). Bảo vệ lương/hoa hồng/tài chính/kho/giá vốn theo role và dữ liệu nguồn.
3. **P0 – Khóa tài khoản thực và cổng đặc quyền**: [#22](https://github.com/caoanh104/MIG/issues/22). Kiểm trạng thái ACTIVE và xác thực/claims ở Firestore + Storage + signing secrets.
4. **P0 – Giữ bất biến chứng từ và chống thu trùng**: [#21](https://github.com/caoanh104/MIG/issues/21). Quy trình quyết định, hợp đồng đã ký, số tiền, payment ID + request ID.
5. **P1 – Sửa domain logic**: [#23](https://github.com/caoanh104/MIG/issues/23). BOM số lượng, tình trạng phiếu thu mâu thuẫn.
6. **CI – Đồng bộ lockfile**: [#18](https://github.com/caoanh104/MIG/issues/18). Cố định Bun và khôi phục `--frozen-lockfile` trong CI.

### Tiêu chí hoàn thành với Grok
- Tạo PR riêng cho mỗi nhóm lớn; **không push/merge thẳng `main`**, không triển khai Production.
- Chạy lại trên commit sửa: `bun run lint`, `bun run build`, `bun run test:rules`, ma trận `mig125-firestore-audit.test.ts`, domain tests; cung cấp log và SHA.
- Tất cả probe FAIL thuộc quy tắc đã thống nhất phải chuyển PASS; **không được sửa test để che lỗ hổng**. Chỉ chỉnh expected khi Product Owner phê duyệt thay đổi nghiệp vụ có căn cứ.
- Khi siết Firestore Rules, test ngược các chức năng hợp lệ: Kế toán xác nhận thanh toán, khách A đọc hợp đồng A, Admin thao tác liên pháp nhân đúng quyền, CMS công khai chỉ xem bản xuất bản.
- Dùng emulator `demo-mig-rules` và fixture giả; không đọc, xóa, viết dữ liệu Production khi thử lỗi.
- Sau khi fixes merge vào main, QA phải chạy lại smoke/UI/E2E bằng tài khoản thử và dữ liệu staging; xác nhận phiên bản Firebase Rules được deploy thực tế.

## 4. Giới hạn và phần còn lại của 125 kịch bản

**34/125 case IDs** đã được kiểm tra một phần nhờ unit/Firestore probes. Đây không phải 34 ca E2E hoàn chỉnh; ngay cả ca có toàn bộ probe PASS vẫn phải kiểm tra giao diện/luồng nghiệp vụ thật. **91/125** chưa có tự động hóa tương ứng trong vòng này.

Các quy trình cần môi trường staging hoặc chức năng triển khai xác nhận gồm: tiếp nhận lead–báo giá–hợp đồng, R&D/NPI, BOM nhiều phiên bản, mua hàng/PO, kho/serial đồng thời, MRP, MES, IQC/OQC, công nợ nhiều kỳ, hậu mãi–đổi serial, báo cáo KPI, UI đa thiết bị, hiệu năng, sao lưu/khôi phục. Một số màn mua hàng/kho trong `src/components/admin/AdminDashboard.tsx` có `DemoDataBanner` và các màn sản xuất dùng danh mục/tuyến mẫu; **không coi màn demo hoặc bảng tĩnh là nghiệp vụ đã hoàn thiện**.

Lượt này **không có trình duyệt/đăng nhập staging với các role và dữ liệu giả** nên không thể chứng nhận toàn bộ 125 case.

## 5. Lệnh tái hiện an toàn

```bash
# Chỉ trên máy dev/CI; không dùng tài khoản Production
bun install
bun run lint
bun run build

# Chẩn đoán từng nhóm, test FAIL có chủ đích khi lỗi còn tồn tại:
bunx tsx docs/qa/tests/mig125-domain-utils.test.ts
bun run test:rules
bunx firebase emulators:exec --only firestore --project demo-mig-rules \
  "bunx tsx docs/qa/tests/mig125-firestore-audit.test.ts"

# Sau khi đồng bộ bun.lock:
bun install --frozen-lockfile
```

**Lưu ý:** `firebase-applet-config.json` trong repo có thể trỏ vào Firebase Production. Test giao diện phải bật và xác nhận Auth/Firestore emulator trước khi tương tác, xem `CLAUDE.md`. Không chạy script provision/migration/bulk write với tài khoản Production.

## 6. Hồ sơ bàn giao
- Bảng 125 case từng dòng: [MIG_QA_125_CASE_STATUS_2026-11-04.csv](./MIG_QA_125_CASE_STATUS_2026-11-04.csv)
- Danh mục gốc 125 case: [MIG_QA_TestCases.csv](../testcases/MIG_QA_TestCases.csv)
- Ma trận trực tiếp trên emulator: [mig125-firestore-audit.test.ts](../tests/mig125-firestore-audit.test.ts)
- Unit test hàm nghiệp vụ: [mig125-domain-utils.test.ts](../tests/mig125-domain-utils.test.ts)
- Test run cuối: [41752610622](https://github.com/caoanh104/MIG/actions/runs/41752610622), chứa log và 2 JSON artifacts.
- GitHub Issues: [#18](https://github.com/caoanh104/MIG/issues/18), [#19](https://github.com/caoanh104/MIG/issues/19), [#20](https://github.com/caoanh104/MIG/issues/20), [#21](https://github.com/caoanh104/MIG/issues/21), [#22](https://github.com/caoanh104/MIG/issues/22), [#23](https://github.com/caoanh104/MIG/issues/23).

**Trạng thái phát hành:** NO-GO đối với yêu cầu bảo mật/tính đúng chứng từ cho tới khi sửa và retest. Không tự triển khai hay chấp nhận rủi ro thay chủ dự án.
