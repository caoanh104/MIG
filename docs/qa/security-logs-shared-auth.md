# MIG P0 — shared Firebase Auth: nhật ký bảo mật không được bị thay đổi bởi admin ứng dụng khác

**Ngày:** 05/11/2026 — **Trạng thái:** Draft, chưa tích hợp vào main/Production.  
**Theo dõi:** #48, #49, PR #68; base xếp tầng #67 → #66 → #65 → #64 → #63 → #61 → #50.

## Rủi ro thực nghiệm, giới hạn bằng chứng

Hệ thống Firebase Auth dùng chung cho nhiều ứng dụng. Hàm `isAdmin()` của Rules có đường công nhận `admin:true`, `role:SUPREME_ADMIN` trong token, hoặc `admins/{uid}` chung, dù không có nhân viên MIG UID hiện hành.

Trên Rules của #67, ba đường còn `isAdmin()`:

| Collection | Operation | RED thiếu hàng rào |
| --- | --- | --- |
| `erp_audit_logs` | DELETE | Quản trị app khác có thể xóa lịch sử |
| `erp_login_logs` | UPDATE | Quản trị app khác có thể sửa nhật ký đăng nhập |
| `erp_login_logs` | DELETE | Quản trị app khác có thể xóa nhật ký đăng nhập |

**RED tại commit test-only `12d458896042bd89a2b44952fc09a8b89528423f`:** [CI #41993453717](https://github.com/caoanh104/MIG/actions/runs/41993453717) — **13/31 PASS, 18/31 wrong-ALLOW, 0 ERROR**. 18 sai ALLOW bao gồm token admin/role của ứng dụng khác, legacy `admins/{uid}` không có profile MIG, UID profile có email không khớp, hồ sơ CUSTOMER còn quyền cũ, và token chưa xác minh email. Positive MIG UID admin 3/3 ALLOW; khóa/hạ quyền và staff DENY giữ nguyên. Không có bằng chứng Production đã bị xâm nhập; chỉ tái hiện bằng Firebase Emulator và dữ liệu hoàn toàn giả.

## Bản vá hẹp

Đổi chính xác ba guard Rules WRITE nói trên từ `isAdmin()` sang **`subsystemCanonicalAdmin()`** đã được định nghĩa và kiểm thử từ PR #63. Hàm này buộc:

- Token admin hoặc SUPREME_ADMIN **và** email xác minh.
- Tồn tại `erp_users/{auth.uid}` hiện hành trong MIG (không tự nhận bằng email/profile legacy).
- Trạng thái ACTIVE, `accountKind != CUSTOMER`, role lưu trong hồ sơ đúng SUPREME_ADMIN.
- Email trong persisted profile đối chiếu Auth email hiện hành, không chấp nhận email mismatch.
- Hồ sơ admin đúng UID vẫn được sửa/xóa log theo chính sách **đang tồn tại**; chỉ nhóm app-khác/chưa đúng profile bị từ chối.

Không đổi global `isAdmin()`, `mayRead()`, `isInternalStaff()`, không đổi READ/CREATE của log, tài khoản khác, API/Functions hay dữ liệu. **Đây chưa phải một thiết kế nhật ký chống sửa/xóa hoàn toàn.** `erp_audit_logs` vẫn cho phép admin MIG hợp lệ xóa bản ghi; muốn audit bất biến cần một quyết định nghiệp vụ và hạ tầng lưu riêng.

## Đếm Firestore Rules get()/exists() không tính cache

Cả ba đường đã thay dùng **một hàm** `subsystemCanonicalAdmin()`; điều kiện ID chỉ đọc payload.

| Nhánh SDK | UID exists | UID get | Tổng tối đa |
| --- | ---: | ---: | ---: |
| Token admin giả từ app khác, không có hồ sơ MIG | 1 | 0 | **1** |
| Legacy `admins/{uid}` không có token admin | 0 | 0 | **0** |
| Có token admin, nhưng hồ sơ LOCKED/CUSTOMER/email sai | 1 | 1 | **2** |
| MIG admin UID ACTIVE, email đúng, role đúng | 1 | 1 | **2** |
| Staff không có admin token | 0 | 0 | **0** |

**Mức tối đa của 3 đường sửa: 2 ≤ 7**. Không dựa vào Rules cache. Con số này **không chứng minh các đường global khác**, cũng không áp dụng cho từng rule của những collection khác.

## Bộ kiểm thử

`docs/qa/tests/mig-security-logs-shared-auth.test.ts` kiểm 31 trường hợp **không lặp các bài READ của PR #67 hoặc ký số của #66**: 10 kiểu actor × 3 thao tác, cộng 1 immutable UPDATE denied. Fixtures tách target cho từng phép DELETE/UPDATE để kết quả không phụ thuộc thử nghiệm trước. Phân loại DENY thật khác với ERROR expression-limit.

- Negative: foreign Firebase Auth admin/role; legacy `admins/{uid}`; email mismatch; CUSTOMER; chưa email verified; LOCKED; demoted stale token; staff.
- Positive: MIG admin đúng UID + Auth/email binding, update/login delete và audit delete phải được cho phép theo policy hiện hành.
- Bất biến audit: UPDATE luôn DENY, kể cả MIG admin.
- Dùng `demo-mig-rules` chạy `firebase emulators:exec --only firestore`; không dùng project thật.

`.github/workflows/mig-security-logs-shared-auth.yml`: dedicated suite → full `bun run lint`, `bun run build`, `npm --prefix functions run build`, `bun run test:rules`, `bun run test:grant`; lưu JSON và log của CI. Ghi GREEN **chỉ sau khi thật sự đọc logs ở đúng SHA**.

## Điều kiện phát hành / rủi ro

**PR #68 đang xếp tầng**, không merge độc lập vào main. Chuỗi quyền #50/#61/#63/#64/#65/#66/#67 phải được hợp nhất/test integration cùng các PR #52/#56/#57/#58/#59; nếu có conflicts đặc biệt ở `firestore.rules`, tổng hợp bản mới trên branch riêng rồi chạy lại tất cả Emulator và audit rule lookup. **Không overwrite** file Rules của security fixes khác.

Owner phải phê duyệt riêng: (1) admin MIG đúng UID tiếp tục được xóa audit log? (nên đổi sang append-only immutable ở PR khác sau đánh giá compliance), (2) mapping tài khoản admin legacy chưa có canonical UID/verified email, (3) regression trên staging và kế hoạch release.

### Phương án triển khai (ghi chú, KHÔNG chạy)

1. Lấy `main` đã được phê duyệt; reconcile tất cả PR theo thứ tự và xác minh Firebase Emulator E2E, tài khoản thật/mapping/staging UAT. Ghi chính xác source SHA, ruleset mới, các giới hạn quyền và tên MIG named DB.
2. Operator snapshot **live rules release + ruleset + nguồn** của named DB `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`, trên shared GCP project `leafy-summer-428518-c1`.
3. Chỉ sau owner approve, operator dùng **Rules API target riêng đúng MIG named DB**, không chạy `firebase deploy` hay `--only firestore:rules`, không đụng `(default)` hoặc bucket khác. Không cần deploy IAM/Functions/Storage cho riêng lát này.
4. Quy tắc Rules API có thể trả 503 dù apply; phải kiểm release thực sự trước retry. Chờ ~4 phút trước smoke test có phê duyệt: admin chuẩn còn được DELETE/UPDATE theo chính sách, foreign admin và UID/Customer/Locked sai đều DENY.
5. **Rollback:** operator so sánh effective release với snapshot; nếu sự cố đã xác minh, khôi phục **duy nhất named MIG DB Rules release** trước đó bằng Rules API operator/rollback script, rồi xác minh lại effective release. Vì phiên bản cũ có lỗ hổng, quyết định rollback phải được owner phê duyệt và kèm biện pháp giám sát/bù đắp; không âm thầm mở lại quyền sai. Không rollback app khác trong shared project.

## Những việc không thuộc PR

Không đổi Production, seed, IAM, secrets, Cloud Functions, UI, website publish. Không khẳng định toàn bộ global admin trust đã được sửa; còn nhiều collections sử dụng `isAdmin()`/`isInternalStaff()` từ Firebase Auth chung và cần review từng đường riêng.
