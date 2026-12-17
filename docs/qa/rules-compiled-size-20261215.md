# Giới hạn kích thước quy tắc Firestore sau biên dịch (15/12/2026)

## Hiện tượng

Phát hành `main` sau #137, #144, #146, #147, #148: tạo ruleset thành công, nhưng chuyển CSDL MIG sang ruleset mới bị từ chối:

```
400 Total size of compiled executables must be smaller than 256000 bytes (actual: 399358 bytes).
```

Lệnh phát hành cũ không in lỗi của bước chuyển nên trông như "thử lại 20 lần không được". Đây không phải lỗi 503 hay giới hạn thời gian biên dịch.

## Đo trên project thật

Đo bằng một điểm phát hành phụ (`claude-do-kich-thuoc`, xóa ngay sau khi đo), không đụng CSDL MIG. Script: `scripts/rules-release/do-kich-thuoc.py`.

| Bộ rules | Sau biên dịch |
|---|---:|
| Bản đang chạy trước đó (98cfdc1, #143) | dưới 256.000 |
| + #137 Sổ lao động | 259.569 |
| + #144 Tài sản văn phòng | 272.869 |
| + #146 Công văn & Con dấu | 289.042 |
| + #147 Chấm công | 305.913 |
| + #148 Họp, xe, công tác (`main`) | 330.622 |
| `main` bỏ khoảng trắng đầu dòng | 330.622 |
| `main` sau `slim-firestore-rules.py` | 327.239 |
| `main` sau `rules-release/minify.py` (đổi tên) | 288.776 |
| như trên, bỏ khối erp_office_admin + erp_attendance | dưới 256.000 (đang chạy từ 15/12) |

Bỏ từng khối khỏi `main`: erp_approvals −27.3K, erp_office_admin −21.6K, nhóm erp_employee* −19.9K, erp_office_registers −16.2K, erp_attendance −14.7K, erp_asset_office −10.4K.

## Google tính kích thước thế nào (thử bằng tệp mẫu)

- Khoảng trắng và ghi chú không tính.
- Hàm **không** bị chép vào mỗi chỗ gọi: gọi một hàm 10 lần chỉ thêm khoảng 500 byte.
- Mỗi định danh và mỗi chuỗi bị tính theo số ký tự, ở mọi chỗ xuất hiện. `request.resource.data.get('x','')` tốn khoảng 34 byte hơn `f().get('x','')`.
- Kích thước gần như tỉ lệ với số nút cú pháp. `scripts/rules-release/estimate.py` ước lượng theo công thức hồi quy, sai số tối đa khoảng 1.700 byte.

## Cái bẫy: giới hạn 1.000 phép tính mỗi lần kiểm tra

Bọc biểu thức vào hàm (`request.auth.uid` thành `_u()`, chuỗi thành hàm hằng, đường dẫn thành hàm dựng đường dẫn) làm bản biên dịch nhỏ hơn 8–15K, nhưng **làm hỏng test thật**: `chief writes cost price`, `nhan vien trinh duyet` bị chặn vì vượt 1.000 phép tính. Vì vậy công cụ phát hành **không bọc thêm hàm**. Nó chỉ làm các bước không thêm phép tính khi chạy (17/12/2026):

- nhúng hàm `return expr;` chỉ được gọi một chỗ (bớt một lời gọi), bỏ qua khi thân hàm dùng tên trùng tham số/let của hàm chứa chỗ gọi hoặc tên hàm bị định nghĩa hai lần;
- đổi tên hàm, tham số, biến `let` và biến đường dẫn `{docId}`, `{database}`... thành tên 1–2 ký tự chưa xuất hiện ở đâu trong mã (kể cả tên trường).

Ước lượng trên `main` f16aeb5: chỉ đổi tên kiểu cũ 254.565; đổi tên ngắn hơn + biến đường dẫn 246.649; thêm nhúng hàm 242.317.
Trên `main` 3b45002 (#181): công cụ cũ 254.798, công cụ mới 242.547, cộng rút gọn trong `firestore.rules` (`in [...]`, `x != ''`) 237.984.

## Quy trình phát hành

1. `python3 scripts/rules-release/minify.py firestore.rules out.rules`
2. `python3 scripts/rules-release/estimate.py out.rules` (vượt 250.000 thì dừng).
3. `bash scripts/rules-release/test-release.sh out.rules`: toàn bộ test rules và bộ bảo mật trên bản phát hành.
4. Người vận hành chạy `phat-hanh.py` trong Cloud Shell (đặt `out.rules` thành `firestore.rules` cạnh script). Script giờ in lỗi bước chuyển và dừng ngay khi Google trả 400.

## Việc còn lại

`main` đầy đủ vượt khoảng 33.000 byte. Phân hệ 24 (Chấm công) và 27 (Họp, xe, công tác) đang ẩn (`src/config/heldSubsystems.ts`). Mỗi phân hệ mới có rules riêng đều tốn 10–25K, nên cần chuyển phần kiểm tra ghi của các phân hệ nhiều quy tắc sang Cloud Functions, hoặc viết lại rules gọn hơn mà không thêm lời gọi hàm.
