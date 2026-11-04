# QA MIG – kế hoạch kiểm thử dựa trên mã nguồn
**Ngày đối chiếu:** 04/11/2026 · **Nhánh:** `qa/mig-test-plan-20261104` · **Trạng thái:** Test case chưa được thực thi; các nhận định bên dưới là rà soát tĩnh.

## 1. Hệ thống đã xác minh trong repo
- Frontend: React 19, Vite 6, TypeScript, Tailwind 4; Backend-as-a-Service: Firebase Authentication, Firestore, Storage.
- Giao diện: `src/App.tsx` (website công khai, quản trị, cổng khách/đối tác, cổng ký, xác minh QR); `src/components/admin/AdminDashboard.tsx`.
- Danh mục: `src/data/migData.ts` gồm phân hệ ERP và KD01–KD11. Chú ý: việc có mã/nhãn phân hệ không chứng minh nghiệp vụ đã hoàn thiện.
- Quy tắc kiểm soát dữ liệu: `firestore.rules`, `storage.rules`. Kiểm thử hiện có: `firestore.rules.test.ts`, `storage.rules.test.ts`, `src/support/*.test.ts`, `src/utils/*.test.ts`, `src/lib/viLabels.test.ts`.
- Hỗ trợ lỗi người dùng: `src/components/support/SupportDesk.tsx`, `src/support/model.ts`, `src/support/sla.ts` (mức P1–P4 của ticket hỗ trợ). **Phân biệt:** mức P0/P1/P2 trong bảng QA là *ưu tiên kịch bản*, không phải mức ticket hỗ trợ.

## 2. Vai trò tester và đầu ra
| Vai trò | Nhiệm vụ | Đầu ra |
|---|---|---|
| QA lead | Triage rủi ro, chốt test scope theo commit/release, điều phối UAT | Test plan, release recommendation |
| Manual QA | Đọc acceptance criteria, chuẩn bị dữ liệu giả, chạy E2E nghiệp vụ trên staging | Case execution + bằng chứng |
| QA automation | Bảo trì unit/rules tests, xây Playwright chạy trên emulator | CI reports, trace |
| Dev | Viết unit test, sửa bug, cung cấp commit và mô tả fix | PR kèm test |
| Chủ nghiệp vụ | Xác nhận quy tắc giá/thuế/SLA, ký UAT | UAT sign-off |

## 3. Quy trình từng phiên bản
1. Xác nhận commit SHA, nhánh, môi trường staging / emulator; rà thay đổi từ lần kiểm thử trước.
2. Map tính năng với case ở `testcases/MIG_QA_TestCases.csv`; đánh dấu **Không áp dụng** nếu tính năng chưa có và có xác nhận phạm vi.
3. Chuẩn bị tài khoản Admin, kế toán, kinh doanh, kỹ thuật, khách A/B và dữ liệu giả; không dùng tài khoản/khóa production.
4. Chạy lệnh tĩnh, unit và Rules emulator; lưu log, commit SHA, thời gian, môi trường.
5. Manual QA chạy các case P0 thuộc phạm vi release (RBAC, chữ ký, tài chính, bảo hành, cổng khách, lưu dữ liệu), rồi các case P1/P2.
6. Bug Report: mô tả bước tái hiện, expected/actual, severity, phạm vi dữ liệu, screenshot/video/log đã che PII; liên kết case ID và phiên bản.
7. Dev sửa trên branch; QA retest + regression các chức năng ảnh hưởng; đính kèm bằng chứng.
8. QA lead lập báo cáo, nêu rõ những trường hợp chưa chạy, blocked, kết luận Go/No-Go; PM và chủ nghiệp vụ quyết định.

## 4. Ưu tiên theo bằng chứng mã nguồn
| Nhóm | Điểm cần kiểm tra | File tham chiếu |
|---|---|---|
| Auth & RBAC | Quyền thật ở Firestore/Storage, không chỉ khóa giao diện; kiểm tra tự nâng quyền và người dùng chưa liên kết hồ sơ | `firestore.rules`, `firestore.rules.test.ts`, `src/context/ERPContext.tsx`, `src/components/erp/RBACAccessManager.tsx` |
| Khách/đối tác | Không truy cập tài khoản, hợp đồng hoặc phiếu bảo hành của khách B bằng khách A; truy vấn theo `viewerEmails` | `src/lib/portalCustomer.ts`, `src/components/portal/PartnerPortal.tsx` |
| Ký và QR | Khách không ký thay Bên B; token/hết hạn; tài sản không có serial phải báo không tìm thấy, không được chọn sai thiết bị | `src/components/erp/OnlineSigningPortal.tsx`, `src/components/erp/AssetQRVerificationPortal.tsx` |
| KD01–KD11 | Kiểm tra lưu sau reload, liên kết khách→báo giá→hợp đồng→thu tiền→bảo hành, hoàn tiền/hoa hồng | `src/components/erp/SalesLifecycleManager.tsx`, `src/context/ERPContext.tsx` |
| Thu tiền | Kế toán mới xác nhận thực thu, không trùng cộng tiền sau retry hoặc thao tác đồng thời | `src/utils/financeReceipt.ts`, `src/context/ERPContext.tsx` |
| CSKH/SLA | Thứ bảy/chủ nhật/ngày làm việc, phân loại P1–P4, quyền xem phiếu và tệp | `src/support/sla.ts`, `src/support/access.ts`, `src/components/support/SupportDesk.tsx` |
| Tồn kho/MES | Serial, BOM, trạng thái lỗi, chuyển lô, xuất đồng thời; kiểm tra rõ chức năng thực có trước khi đưa vào phạm vi release | `src/data/migData.ts`, `src/components/admin/AdminDashboard.tsx` |

## 5. Chạy an toàn tại máy phát triển / CI
Yêu cầu Node.js 24+, Java 21, Bun; lockfile chính là `bun.lock`.

```bash
bun install --frozen-lockfile
bun run lint
bun run build
bun run test:rules
```

`test:rules` của repo dùng Firebase Emulator Suite; chỉ dùng **project demo** và cổng emulator. Không chạy script `scripts/provision-login.ts`, `scripts/backfill-portal-emails.ts` hoặc bất kỳ lệnh ghi dữ liệu thật nào để làm smoke test.

Khi thử giao diện bằng trình duyệt: cần khởi động Auth + Firestore emulator và đặt `VITE_USE_FIREBASE_EMULATOR=true` trước khi chạy Vite; xem `CLAUDE.md`. Tệp `firebase-applet-config.json` mặc định trỏ tới production.

## 6. Release gate / tiêu chí nghiệm thu
- 100% case P0 **thuộc chức năng trong phạm vi release** được chạy và đạt; không biến “Chưa chạy” thành “Đạt”.
- Không còn Blocker/Critical, lỗi lộ dữ liệu trái quyền hoặc lỗi tiền/chứng từ/serial nghiêm trọng chưa xử lý.
- Kiểm tra đồng thời và retry/đối soát ở nghiệp vụ tài chính và kho; đảm bảo dữ liệu tồn tại sau reload.
- Có UAT và chấp nhận rủi ro bằng văn bản; PR chưa merge không đồng nghĩa đã phát hành.

## 7. Giới hạn lần rà soát 04/11/2026
Đã đọc cấu trúc repo, file cấu hình và một số module đại diện, **chưa chạy code, chưa kết nối môi trường staging, chưa chứng minh lỗi mới trên bản đang triển khai**. Các báo cáo rà soát 31/10/2026 trong `public/assets/aistudio/` là dữ liệu lịch sử, cần retest trước khi coi là lỗi hiện hành.
