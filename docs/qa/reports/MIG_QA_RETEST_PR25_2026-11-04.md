# MIG · Báo cáo tái kiểm độc lập sau bản sửa PR #25
**Ngày:** 04/11/2026 · **Người thực hiện:** QA bằng GitHub Actions / Firebase Emulator  
**Source baseline:** `main@6077883a2c85c6d740e7ca1d9bf246d10ac4a163`  
**Báo cáo chỉ phản ánh mã nguồn và dữ liệu giả trong emulator. Không xác nhận trạng thái deploy ở Production.**

## 1. Kết luận

**29 phép thử thất bại trong đợt rà soát trước đã được xử lý đủ để bộ kiểm thử hồi quy tương ứng đạt (42/42 Firestore, 25/25 domain).** Tuy nhiên, **9 phép thử quyền mới cho 2 PASS / 7 FAIL**. Vì vậy chưa thể phê duyệt nghiệm thu đầy đủ về phân quyền/pháp nhân và thu hồi quyền tài khoản.

### Chạy lại độc lập (không phải chỉ đọc báo cáo Grok)

| Thứ tự | Kiểm tra | Kết quả | Bằng chứng |
|---|---|---|---|
| 1 | `bun install --frozen-lockfile` (Bun 1.4.4) | PASS | [Run 41766911259](https://github.com/caoanh104/MIG/actions/runs/41766911259) |
| 2 | `bun run lint` (TypeScript) | PASS | cùng run |
| 3 | `bun run build` (Vite) | PASS | cùng run |
| 4 | Unit tests SLA, captureSupport, tutorialBugs, uxSafety, viLabels, dutyRoles, qualityLifecycle | PASS | cùng run |
| 5 | `mig125-domain-utils.test.ts` | **25 PASS / 0 FAIL** | cùng run |
| 6 | `firestore.rules.test.ts` + `storage.rules.test.ts` | PASS | cùng run |
| 7 | `mig125-firestore-audit.test.ts` | **42 PASS / 0 FAIL** | cùng run |
| 8 | `mig-postfix-edge-audit.test.ts` (9 ca mới) | **2 PASS / 7 FAIL** | [Run 41767282666](https://github.com/caoanh104/MIG/actions/runs/41767282666) |

Tổng số phép thử QA có đếm: **76 = 67 bài cũ + 9 bài mới; 69 PASS và 7 FAIL**. Các unit tests khác đã PASS nhưng không được cộng vào 76 để tránh đếm trùng/đếm không rõ số assertions.

**Đính kèm:** các run GitHub Actions có log và `mig-main-retest-evidence` JSON artifact của các bài QA.

## 2. Những vấn đề đã sửa được theo hồi quy cũ

Các kết quả này có bằng chứng từ các bài test đã chạy, **không có nghĩa mọi chức năng E2E hoàn thành**:

- #18: Lockfile phù hợp với Bun 1.4.4 khi chạy frozen install.
- #19 (phạm vi test cũ): 8 collection trước đó cho Sales MIG đọc MVN, nay DENY trong ma trận 42.
- #20: các phép thử cũ về Sales truy cập/sửa lương, hoa hồng, tài chính, kho, giá vốn đã đạt theo role đã cấu hình.
- #21: các phép thử cũ về sửa giá trị hợp đồng đã ký, xác nhận thu, trùng mã phiếu, phê duyệt của mình đã đạt.
- #22: Sales đã khóa bị chặn theo các kịch bản cũ; quyền email support chưa xác minh và signing secret đã đạt theo ma trận cũ.
- #23: BOM lượng 0/âm, tổng âm và trạng thái phiếu thu mâu thuẫn đã đạt trong 25 domain probes.

## 3. Bảy trường hợp còn lỗi – có bằng chứng mới

| Độ ưu tiên | Tình huống thử | Mong đợi | Kết quả emulator | Issue |
|---|---|---|---|---|
| P0 | Sales MIG đọc `erp_approvals` của MVN | DENY | **ALLOW** | [#28](https://github.com/caoanh104/MIG/issues/28) |
| P0 | Sales MIG đọc `erp_audit_logs` của MVN | DENY | **ALLOW** | #28 |
| P0 | Sales MIG đọc `erp_login_logs` của MVN | DENY | **ALLOW** | #28 |
| P0 | Sales MIG đọc `erp_users` hồ sơ nhân viên MVN | DENY | **ALLOW** | #28 |
| P0 | Executive có `erp_users.status=LOCKED` dùng token còn hiệu lực để LIST hợp đồng | DENY | **ALLOW** | [#29](https://github.com/caoanh104/MIG/issues/29) |
| P0 | Executive `LOCKED` LIST khách hàng | DENY | **ALLOW** | #29 |
| P0 | Sales `LOCKED` đọc phiếu hoa hồng chính mình | DENY | **ALLOW** | #29 |

**Đã PASS ở bộ mở rộng:** Admin đọc approval MVN (đúng quyền); Executive LOCKED bị chặn GET trực tiếp hợp đồng MVN. Điều này cho thấy **đường GET và LIST có thể khác nhau**, cần kiểm tra cả hai.

### Nguyên nhân code
- `firestore.rules`: `erp_approvals`, `erp_audit_logs`, `erp_login_logs`, `erp_users` vẫn `allow read: if isInternalStaff()` mà thiếu giới hạn pháp nhân/trường hợp nhạy cảm.
- `isCrossEntityReader()` chỉ dựa vào claim/broad profile, không yêu cầu người dùng còn `ACTIVE`, rồi được sử dụng trực tiếp ở `allow list`.
- Một số nhánh đọc `erp_commissions` dựa vào `beneficiaryUid` và token đăng nhập nhưng không buộc hồ sơ đang ACTIVE.

## 4. Lệnh Grok phải xử lý tiếp

1. **Issue [#28](https://github.com/caoanh104/MIG/issues/28):** Siết quyền đọc approvals, audit, login logs, hồ sơ nhân viên theo pháp nhân, vai trò, quyền trên document; cập nhật query LIST và dữ liệu cũ nếu cần.
2. **Issue [#29](https://github.com/caoanh104/MIG/issues/29):** Bịt mọi đường LIST/Get khi profile `LOCKED`, kể cả `isCrossEntityReader()`, hoa hồng owner-based, quyền BGĐ/đặc quyền; kết hợp cơ chế thu hồi token.
3. Không chỉ sửa UI. Dùng **server-side rules/backend** và test bằng Auth/Firestore Emulator; test cả `ALLOW` người có quyền và `DENY` người sai quyền.
4. PR sửa phải có test âm dương, không xóa các probe đang FAIL để làm xanh giả.
5. Không triển khai Production, chạy migration hoặc thay đổi policy ngoài phạm vi khi chưa có duyệt.
6. Khi toàn bộ bài hồi quy và các phép thử mở rộng PASS, vẫn cần **UAT trên Staging** với vai trò thật, nhiều pháp nhân, nhiều người dùng, trình duyệt, thanh toán, báo giá, kho và backup trước khi nghiệm thu 125 case.

## 5. Dấu vết

- [PR #25 – bản sửa đã merge](https://github.com/caoanh104/MIG/pull/25)
- [PR #27 – nhánh QA chạy lại độc lập](https://github.com/caoanh104/MIG/pull/27)
- [CI baseline 67/67 PASS](https://github.com/caoanh104/MIG/actions/runs/41766911259)
- [CI 9 edge probes, 7 FAIL](https://github.com/caoanh104/MIG/actions/runs/41767282666)
- [Source test cạnh biên](../tests/mig-postfix-edge-audit.test.ts)
- Các Issue #28, #29: có toàn bộ dữ liệu giả, bước tái hiện, expected/actual, nguyên nhân và tiêu chí đóng.

**Trạng thái phát hành do QA khuyến nghị:** không nghiệm thu phân quyền cuối cùng cho tới khi #28, #29 được xử lý và retest. Bản kiểm thử không merge `main`, không thao tác Firebase Production.
