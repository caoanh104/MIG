# Lỗi evaluator của Firestore Rules trên bản gộp #85 (06/11/2026)

Đo trên emulator `demo-mig-rules` tại HEAD `116f5f5`, chạy `npm run test:security` (27 bộ) và `contract-party-a-sign.rules.test.ts`.

| Chỉ số | Kết quả |
|---|---|
| Bộ kiểm thử | 27/27 đạt, Party A ký hợp đồng 4/4 |
| Request bị từ chối có lỗi evaluator | 405 |
| Trong đó chạm trần 1000 biểu thức | 63 |
| Lỗi evaluator gắn với request **được phép** | **0** |

Cách xác định: mỗi dòng lỗi trong `firestore-debug.log` đứng ngay sau `WARNING: Operation failed:` (bản in lại đứng sau `DatastoreException:`). Không có dòng lỗi nào đứng ở chỗ khác. Script: `scripts/rules-evaluator-errors.py`.

## Kết luận
- Lỗi evaluator chỉ xuất hiện ở request đã bị từ chối, nên đều là từ chối an toàn (fail-closed).
- Đường hợp lệ dài nhất trên `erp_contracts` (khách ký bên A, đi qua nhánh thứ hai của `allow update`, tài liệu có 40 đợt đặt hàng) vẫn được phép và không có lỗi.
- Đã thử chặn sớm nhánh nhân viên cho khách (`request.auth != null && ...`) trên quote/contract: chạm trần giảm 63 → 55, số request lỗi không đổi. Không giữ thay đổi này.

## Chưa chứng minh
- Khoảng dư so với trần 1000 của từng đường được phép chưa đo được, vì emulator không ghi số biểu thức cho request thành công.
- Dữ liệu thật có thể đi vào nhánh chưa có test.

## Đề xuất cho chủ dự án
Giữ bước kiểm tra nghiêm ngặt, nhưng đổi điều kiện: lỗi evaluator gắn với request được phép phải bằng 0, và mọi ca ALLOW dự kiến phải đạt. Lỗi trên request bị từ chối ghi lại để theo dõi, không chặn phát hành. Chủ dự án đã đồng ý ngày 06/11/2026; đã áp dụng cho `mig-gap3-nonstaff-kind.yml` và `mig-gap3-uid-email-binding.yml`.
