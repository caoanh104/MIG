# QA MIG – BÁO CÁO TÁI KIỂM LẦN 3
**Ngày:** 04/11/2026 (giờ Hà Nội)  
**Mã nguồn kiểm tra:** `main@bb1f41efc3edb48dd808c58cff861668feee8d53`  
**Bản sửa:** PR [#30](https://github.com/caoanh104/MIG/pull/30) (phân quyền) và PR [#31](https://github.com/caoanh104/MIG/pull/31) (tệp hỗ trợ) đã merge.  
**CI tái kiểm độc lập:** [Run 41775261372](https://github.com/caoanh104/MIG/actions/runs/41775261372) (nhánh QA chỉ thêm workflow/test, không sửa logic).  
**Môi trường:** GitHub Actions, Node 24, Bun 1.4.4, Java 21, Firebase Firestore/Storage Emulator, dữ liệu giả. Không chạm Production.

## 1. Kết luận

**114/114 phép thử QA hiện có đã PASS**, bao gồm toàn bộ 7 trường hợp lỗi bổ sung lần trước. Tuy nhiên, khi kiểm tiếp Storage theo PR #31, **3/7 phép thử không đạt**. Vì vậy **chưa đủ điều kiện chốt nghiệm thu bảo mật tệp hỗ trợ**.

| Nhóm thực thi | PASS | FAIL | Kết quả |
|---|---:|---:|---|
| Kiểm thử hàm nghiệp vụ BOM/serial/pipeline/thu tiền/bảo hành | 25 | 0 | PASS |
| Firestore IAM và dữ liệu tài chính (ma trận 125 case) | 42 | 0 | PASS |
| Tái kiểm quyền đọc liên pháp nhân và tài khoản LOCKED (mở rộng) | 47 | 0 | PASS |
| **Cộng bộ hồi quy QA hiện có** | **114** | **0** | **PASS** |
| **Storage ownership edge cases mới** | **4** | **3** | **FAIL** |

Ngoài số trên, `bun install --frozen-lockfile`, TypeScript typecheck, Vite build, SLA/UX/nhãn tiếng Việt/dutyRoles/qualityLifecycle unit tests, `firestore.rules.test.ts` và `storage.rules.test.ts` đều **PASS** trong run.

**Kết quả CI tổng thể: FAIL**, chỉ vì bài thử Storage bổ sung chủ động phát hiện quyền upload sai (không phải lỗi build/cài đặt). Artifact và log được lưu trong run.

## 2. Đã xử lý: lỗi #28 và #29

Các 47 phép thử `docs/qa/tests/mig-postfix-edge-audit.test.ts` đã PASS trên main mới, trong đó xác nhận:
- Sales MIG không đọc được tờ trình, nhật ký kiểm toán, nhật ký đăng nhập hay hồ sơ nhân viên MVN trái quyền.
- Các đường GET/LIST của người dùng `LOCKED` trong phạm vi đã kiểm bị từ chối.
- Các luồng hợp lệ Admin, Ban giám đốc, đúng pháp nhân, đúng người lập/tải dữ liệu vẫn có phép thử positive tương ứng.

Issue #28 và #29 đã được Grok đóng, và **lần kiểm này xác minh bằng CI độc lập rằng các bài thử tương ứng đã đạt trên code mới**. Không khẳng định luồng Production đã được phát hành hoặc toàn bộ 125 E2E đã đạt.

## 3. Phát hiện mới sau PR #31 – Issue #33

### Bằng chứng: 3 phép thử Storage Emulator nhận ALLOW thay vì DENY

1. **Nhân viên không thuộc ticket** tạo tệp dưới `mig-support/GY-0042/` với metadata `uploaderUid` của chính họ.
2. **Tài khoản chưa xác minh email** tạo tệp ở `mig-support/GY-0042/`.
3. **Tài khoản đã đăng nhập** tạo tệp ở prefix của **ticket giả** `GY-98765432` không có trong dữ liệu mẫu.

**Bốn kiểm soát đã PASS:** chủ file upload, chủ file đọc, người ngoài không đọc được file của chủ, tài khoản anonymous không upload.

**Nguyên nhân ở `storage.rules`:** PR #31 bỏ `firestore.get/exists` do Storage Rules chỉ hỗ trợ đọc Firestore mặc định, trong khi MIG lưu phiếu ở named DB. `allow create` hiện chỉ kiểm đăng nhập, claim locked, định dạng đường dẫn, kích thước/loại tệp và `metadata.uploaderUid == request.auth.uid`; không kiểm ticket có thật và không kiểm ai được upload vào ticket.

**Tác động giới hạn đã chứng minh:** quyền **ghi/tạo tệp vượt phạm vi**; chưa có bằng chứng đọc tệp người khác. Có nguy cơ tệp mồ côi và lạm dụng lưu trữ. Chưa kiểm tra Production.

**Bàn giao cho Grok:** [Issue #33](https://github.com/caoanh104/MIG/issues/33) nêu đầy đủ cách tái hiện, expected/actual và hướng sửa (backend tin cậy kiểm sở hữu ticket, ACL ký cho đúng ticket/UID, verified, không dùng Firestore default sai DB).

## 4. Tệp và lệnh kiểm tra

- [Workflow CI retest](../../.github/workflows/qa-recheck-latest.yml)
- [7 phép kiểm thử Storage mới](../tests/mig-storage-ownership-retest.test.ts)
- [CI logs và JSON artifacts](https://github.com/caoanh104/MIG/actions/runs/41775261372)
- [Issue giao Grok #33](https://github.com/caoanh104/MIG/issues/33)

```bash
bun install --frozen-lockfile
bun run lint
bun run build
bun run test:rules
bunx firebase emulators:exec --only storage --project demo-mig-rules \
 "bunx tsx docs/qa/tests/mig-storage-ownership-retest.test.ts"
```

**Yêu cầu nghiệm thu tiếp:** Sau khi Grok sửa Issue #33, tất cả 7 Storage checks phải PASS, và bộ 114 phép thử cũ vẫn 100% PASS. Cần UAT/Staging và xác minh Rules đã triển khai trước khi kết luận bảo mật thực tế.

**Trạng thái:** PR QA [#32](https://github.com/caoanh104/MIG/pull/32) là Draft; không merge vào `main`, không triển khai Production.
