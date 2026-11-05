# P0 QA — `erp_payment_requests` GET/LIST, shared Firebase Auth

**Scope:** Quyền **đọc GET/LIST** đề nghị thanh toán, PR #73 (Draft, stacked trên PR #72), không bao gồm CREATE/UPDATE (#72), DELETE (#70), phê duyệt, số tiền/chứng từ đã khóa. **Không có thay đổi dữ liệu/Rules Production.**

## Nguồn / Điều phối

- 05/11/2026, `main@497eb9fc737ccc5e0f3263dbb6e865478bab9897`; [Issue #48](https://github.com/caoanh104/MIG/issues/48), [#49](https://github.com/caoanh104/MIG/issues/49). Claim phạm vi này: [#48 comment 6656293519](https://github.com/caoanh104/MIG/issues/48#issuecomment-6656293519).
- Base nhánh là [Draft #72](https://github.com/caoanh104/MIG/pull/72), `f411888144`. PR #73 **không thể** được nhập thẳng vào `main`; chưa giải quyết các phụ thuộc #50/#61/#63–#68/#70/#71/#72, chưa reconcile cùng #52/#56/#57/#58/#59.
- Trước sửa, trong `firestore.rules` có `allow read: if mayRead()`, mà `mayRead/isInternalStaff` coi token/project-wide `admins/{uid}` là nhân sự MIG và không ràng buộc pháp nhân khi GET/LIST.

## Bằng chứng test-first RED

[GitHub Actions #42015632738](https://github.com/caoanh104/MIG/actions/runs/42015632738), chỉ test mới tại test-only HEAD `b59bc257`, dùng Firebase Emulator `demo-mig-rules`, trực tiếp Firestore SDK:

**33 probes, 12 PASS, 21 wrong-ALLOW, 0 expression ERROR.**

Các trường hợp RED có *actual ALLOW trái phép* gồm:
- token `admin:true`/`role:SUPREME_ADMIN` từ ứng dụng khác, `admins/{uid}` không có hồ sơ nhân viên MIG;
- UID profile email không trùng Auth verified email, CUSTOMER vẫn mang admin/staff metadata, email chưa xác minh;
- nhân viên MVN xem đề nghị MIG, nhân viên MIG xem MVN, nhân viên MVN đã demote nhưng token còn admin;
- truy vấn LIST không lọc pháp nhân của nhân viên thông thường và legacy account.

Các ca ALLOW hợp lệ vẫn được kiểm: quản trị MIG canonical, nhân viên MIG đúng pháp nhân, nhân viên MVN đúng pháp nhân, legacy MIG email-linked, LIST có `where('entity','==',entity)`. Hành vi customer portal luôn DENY đối với đề nghị thanh toán (không kế thừa quyền hợp đồng). Mỗi LIST dương phải thực sự chứa fixture synthetic, không tính query rỗng là PASS.

**Không có bằng chứng lỗ hổng được khai thác trên hệ thống thật.**

## Bản vá hẹp

Ở `match /erp_payment_requests/{docId}`:

- `allow get` chuyển thành `commercialVerifiedStaffSees(resource == null ? {} : resource.data)`.
- `allow list` chuyển thành `commercialVerifiedStaffLists(resource.data)`.
- Hai helper **đã tồn tại** từ PR #71: tra persisted `erp_users/{uid}` (hoặc index email legacy), ACTIVE non-CUSTOMER, Auth email verified và **bằng** persisted email, entity hợp lệ; GET chấp nhận bản cũ thiếu entity theo `profileSees`; LIST buộc query giới hạn entity trừ role rộng được ghi trên hồ sơ hiện hành.
- Không sửa hàm `isAdmin/isInternalStaff/mayRead` chung; không đổi WRITE, Functions, Storage, IAM, Auth hoặc UI.

### Uncached Rules `get()/exists()` budget

| Đường | `exists` | `get` | Tổng tối đa |
| --- | ---: | ---: | ---: |
| Token admin app khác, không có UID/index | UID 1 + index 1 | 0 | **2** |
| Nhân viên canonical UID ACTIVE (GET hoặc LIST) | UID 1 | hồ sơ UID 1 | **2** |
| Nhân viên legacy hợp lệ email-linked | UID 1 + index 1 | index 1 + lookup trong `linkedProfile` index 1 + profile 1 | **5** |
| Bad UID/email mismatch (không fallback) | UID 1 | UID 1 | **2** |
| Khách/LOCKED với canonical profile | UID 1 | UID 1 | **2** |

Tổng lớn nhất **5 ≤ 7** nếu tính tất cả `get/exists` lần lượt, không nhờ cache. Không có `getAfter`/Storage document lookup trong hai guard này. Các READ kiểu khác hoặc WRITE không nằm trong tuyên bố budget này.

## Verification

- RED: [#42015632738](https://github.com/caoanh104/MIG/actions/runs/42015632738).
- GREEN: kiểm chính xác [workflows trên PR #73](https://github.com/caoanh104/MIG/pull/73/checks). Chỉ ghi `GREEN` khi đã đọc log 33/33 + không ERROR; GitHub Action status một mình chưa đủ.
- Full regression: `bun install --frozen-lockfile`, `bun run lint`, `bun run build`, `npm --prefix functions ci`, `npm --prefix functions run build`, `bun run test:rules`, `bun run test:grant`. Kết quả do CI tại HEAD thực tế xác nhận; không coi Unit/Emulator = staging E2E.

## Release và rollback (CHƯA THỰC HIỆN)

1. Owner duyệt semantics quyền: nhân viên chỉ xem đề nghị thanh toán cùng pháp nhân; Ban TGĐ/admin canonical được xem toàn bộ; legacy GET thiếu `entity` vẫn có xử lý đặc biệt, LIST phải lọc. Kiểm tra truy vấn UI thực tế và index `entity`.
2. Phải reconcile tất cả các PR stacked và các changes song song, review conflict và negative tests cả chuỗi trên staging. Không merge/cherry-pick/deploy theo PR này riêng lẻ.
3. Nếu owner duyệt triển khai, người vận hành MIG **sao lưu Rules release hiện live** và dùng operator **Rules API áp dụng riêng cho named MIG Firestore DB**, không dùng `firebase deploy` trần hoặc `--only firestore:rules`. Tách các rules/buckets của ứng dụng dùng chung. Chờ đồng bộ rules ~4 phút, smoke test bản ghi MIG/MVN/MSG và role/customer/legacy.
4. Nếu hồi quy, người vận hành dùng **operator rollback tới release ID đã sao lưu trước đó**, xác nhận ID live qua API kể cả khi trả 503, chờ đồng bộ và smoke test lại. Không thay IAM, không ghi data, không seed, không gỡ quyền bằng client hoặc token.
5. Nếu owner chưa xác nhận hoặc không thể kiểm thử môi trường staging, **dừng tại Draft**; không triển khai hoặc nhận là đã sửa trên Production.

## Rủi ro còn lại

Các `erp_annexes`, `erp_acceptances`, `erp_liquidations` và WRITE quotes/contracts vẫn có nơi dùng `isAdmin`/`isInternalStaff` global; yêu cầu kiểm thử **riêng** theo từng collection/operation. Bộ quy tắc GET/LIST hiện tại không xác lập row-level assignment theo từng nhân viên hoặc vùng chi tiết dữ liệu ngoài pháp nhân; owner phải quyết định trước khi mở rộng.
