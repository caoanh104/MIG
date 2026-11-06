# Giới hạn biên dịch Firestore rules (06/11/2026)

## Hiện tượng

Khi phát hành #85, Rules API trả `503 The service is currently unavailable` cho cả `rulesets.create` lẫn `projects:test` với `firestore.rules`. Storage rules qua bình thường.

## Đo trên project thật (chỉ gọi `:test`, không tạo, không đổi release)

| Bộ rules | Kích thước | Qua / số lần |
|---|---|---|
| `main` đang chạy (497eb9f) | 121 KB | 6/7 |
| #85 đầy đủ (803569b) | 164 KB | 0/15 |
| #85 bỏ hết chú thích | 143 KB | 0/3 |
| #85 sau `slim-firestore-rules.py` | 155 KB | 2/8 |

Bỏ chú thích không giúp gì. Lỗi đi theo độ phức tạp sau khi máy chủ nhúng (inline) các hàm, không theo số byte. Mỗi lần biên dịch hỏng không tạo ruleset nào.

## Cách xử lý đã dùng

1. `scripts/slim-firestore-rules.py firestore.rules out.rules` tạo bản phát hành tương đương:
   - xóa hàm không ai gọi;
   - nhúng hàm chỉ có `return expr;`, không `let`, được gọi đúng một lần;
   - không nhúng khi phải nhân bản một đối số phức tạp, để không vượt giới hạn 1000 biểu thức mỗi yêu cầu.
2. Chạy `npm run test:rules` và `npm run test:security` trên bản đã thu gọn (đặt tạm vào `firestore.rules`): đều đạt.
3. Script phát hành tạo ruleset lặp lại tối đa 40 lần nếu gặp 503.

`firestore.rules` trong repo vẫn là bản đọc được. Chỉ bản phát hành là bản đã thu gọn.

## Việc còn lại

Rules đã sát ngưỡng biên dịch. Thêm rules mới sẽ còn dễ 503 hơn. Cần gộp các nhóm hàm trùng nhau (`isInternalStaff`, `subsystemActor`, `linkedProfile`, ...), xem đây là việc nợ kỹ thuật ưu tiên cao.
