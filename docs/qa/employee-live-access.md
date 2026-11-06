# Hồ sơ nhân sự/lương: live-profile ACL — PR #56

## Phạm vi và bằng chứng

Tách từ `main@7bf96720`, chỉ đổi GET/LIST/CREATE/UPDATE `erp_employees`.
Không sửa `canReadPayroll`, `isAdmin`, helper dùng chung, UI, schema,
Functions, Storage hoặc quyền Auth. Không sửa nhánh #47/#15/#50.

RED: [41937253117](https://github.com/caoanh104/MIG/actions/runs/41937253117),
tests-only `f3d80031`, 35/55 PASS và 20 FAIL:

| Nhóm lỗi | Số ca | Kết quả sai trước sửa |
| --- | ---: | --- |
| Token Finance/HR cũ trên UID và email-linked đã chuyển phòng | 12 | GET/LIST/CREATE/UPDATE vẫn ALLOW |
| Profile CUSTOMER mang thông tin phòng HR | 2 | GET/CREATE vẫn ALLOW |
| UID LOCKED đồng thời có email-linked ACTIVE | 1 | CREATE vẫn ALLOW |
| Ban TGĐ có hồ sơ hợp lệ, không có department claim | 5 | GET/LIST/CREATE/UPDATE và LIST toàn bộ bị DENY |

Log cũ có lỗi giới hạn 1000 expressions. DENY ở một ca âm không chứng minh
đường đánh giá cũ lành mạnh. Bộ mở rộng phân loại expression/lookup-limit
errors thành ERROR, không chấp nhận chúng như DENY hợp lệ. Thông báo
`evaluation error` chung của Emulator khi từ chối vẫn cần đọc cùng log;
nó không phải lúc nào cũng là lỗi resource limit.

GREEN và kiểm thử kết hợp: xem nhật ký PR #56/#49, gắn đúng SHA/run;
không lấy kết quả CI của bản cũ làm bằng chứng cho HEAD mới.

## Chính sách và tương thích nghiệp vụ

| Actor hiện tại | Quyền |
| --- | --- |
| HR, Finance ACTIVE | Đọc/ghi trong phạm vi pháp nhân hiện có |
| Ban TGĐ ACTIVE | Đọc/ghi liên pháp nhân theo `profileSees` hiện có |
| Admin hợp lệ theo `isAdmin` hiện có | Giữ ngoại lệ đọc/ghi/chuyển pháp nhân |
| Sales có token HR/Finance cũ | Không được đọc/ghi hồ sơ/lương |
| CUSTOMER, LOCKED, DELETED, chưa verified, không có mapping hợp lệ | Không có quyền nhân sự từ profile |

Nguồn danh tính: UID profile ưu tiên tuyệt đối; nếu tồn tại mà LOCKED thì
không rơi xuống email. Khi không có UID, chỉ dùng email đã verified và chỉ mục
`erp_user_by_email` do admin quản lý; chỉ mục và profile phải tồn tại.
Không dùng email do client gửi trong form để nhận diện actor.

Giữ default MIG khi bản ghi nhân sự thiếu `entity`, `profileSees` cho entity
ALL, và danh sách query phải lọc entity đối với actor không có quyền rộng.
Staff thường không được đổi entity trên UPDATE. Các validation id, tên,
code, lương không âm giữ nguyên. DELETE giữ nguyên guard admin hiện có.
HR/Finance có persisted `entity: ALL` vẫn hưởng phạm vi rộng đã có; PR này
không cấp entity ALL mới. Cần UAT riêng cho ngoại lệ này trước phát hành.

Ban TGĐ không có claim phòng ban được nhận từ live profile đúng như chủ đích
của quyền hiện có, thay vì phụ thuộc chuỗi helper dài đang lỗi ở RED.
Người chỉ có department Auth claim mà chưa có live profile sẽ bị từ chối.
Đây là thay đổi tương thích cần đối soát trước release, không tự backfill.

## Trần get/exists — đếm tĩnh, không trông vào cache

`employeeAccessAllowed` tính `isAdmin` đúng một lần. Nếu không phải admin,
tải actor đúng một lần; scope/entity/department/update validation không lookup.

| Đường | Admin guard | Actor | Tổng tối đa |
| --- | ---: | ---: | ---: |
| UID staff thường | admins exists: 1 | UID exists+get: 2 | 3 |
| UID staff có admin claim lệch, không có admins row | UID exists+get + admins exists: 3 | UID exists+get: 2 | 5 |
| Legacy email-linked, không có admin claim | admins exists: 1 | UID miss 1 + index exists/get 2 + linked exists/get 2 | 6 |
| Token admin hợp lệ + UID profile hợp lệ | UID exists+get: 2 | Bỏ qua | 2 |
| Admin qua admins row + UID ACTIVE | admins exists + UID exists/get: 3 | Bỏ qua | 3 |
| Token admin lệch + admins row + UID ACTIVE | UID exists/get 2 + admins exists 1 + claimLive UID exists/get 2 | Bỏ qua | 5 |
| Token admin + admins row + UID LOCKED (DENY) | UID exists/get 2 + admins exists 1 + claimLive UID exists/get 2 | UID exists/get: 2 | **7** |

Không có đường actor vừa UID-hit vừa email-linked. UID-miss có admin token
được isAdmin hiện có xét theo quy tắc cũ và short-circuit; PR này không giải
quyết trust boundary shared-project admin. Vấn đề đó vẫn thuộc #15 và cần
thiết kế MIG app ownership riêng trước deploy chức năng quản lý Auth.

Bộ mở rộng có fixture cho nhánh 7 lookup, linked 6 lookup, UID/linked lệch,
broken mapping, stale admin, và revoke phòng ban trên cùng session.
Đây là chứng minh upper bound từ call graph cùng Emulator probes, không phải
bộ đo request billing hoặc lời khẳng định giới hạn riêng đã được Firebase đo.

## Kiểm thử và nghiệm thu

1. Employee workflow: demo Firestore, synthetic fixtures, không có production credentials.
2. Continuous QA: frozen Bun, frontend typecheck/build, Functions build,
   Rules/Storage và Auth/named Firestore/Functions integration.
3. Compatibility job: kết hợp #56 với đúng SHA #50 trên working tree CI tạm,
   kiểm guard tương đương #52 rồi chạy employee/Gap3/cash tests; không đẩy
   commit hoặc cập nhật bất kỳ branch nào. SHA mới cần evidence mới.
4. UAT còn chờ: HR/Finance/Ban TGĐ mỗi pháp nhân, query listeners, luồng thêm
   nhân viên không có baseSalary, hồ sơ cũ, cập nhật lương và thu hồi quyền.

Không đổi PASS của bất kỳ ca E2E/UAT trong bộ 125 nếu chưa thao tác thực tế.
Các ca âm token giả ở Rules Emulator mô phỏng claim cũ/sai, không chứng minh
khả năng người dùng ký JWT giả và không khẳng định Production từng bị khai thác.

## Phát hành và rollback (CHƯA THỰC HIỆN)

- Owner duyệt PR và duyệt riêng Rules release sau UAT và đối soát live profiles.
- Nếu #50/#52 được merge trước theo owner approval, merge main mới vào nhánh
  này, giữ các guard cash/module và chạy lại CI; không rebase/force-push.
- Chỉ operator dùng Rules API script với named MIG DB
  `ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156`, project
  `leafy-summer-428518-c1`; xác nhận target trước release.
- Lưu release name, ruleset id và source đang live để rollback. Không dùng
  Firebase CLI deploy rules chung, không đụng DB (default) hay bucket khác.
- Không cần Functions/IAM/Storage/seed cho thay đổi này. Không tự tạo dữ liệu
  Production để smoke. Khi được duyệt kiểm tra thật, chờ khoảng 4 phút sau
  release; nếu Rules API 503, đọc release hiện hành trước khi retry.
- Nếu HR hợp lệ bị chặn hoặc query regression, operator gắn release MIG trở
  về ruleset đã snapshot, xác minh target/release, chờ propagation và smoke
  theo quy trình đã duyệt. Không sửa role/dữ liệu để lách fail-closed.
