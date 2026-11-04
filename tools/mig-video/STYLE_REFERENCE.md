# MIG – Video style / reference audit – họp 06/11/2026

**Tình trạng tham chiếu:** Chưa tìm được file gốc các video hướng dẫn MIG số 01, 02, 03, 05 và 08 trong repo hoặc Drive hiện có. Có kiểm tra vài clip do Grok tạo trong thư viện người dùng nhưng đó là **MV nhạc**, không phải bản hướng dẫn MIG; **không được mô tả là đã tái dựng đúng phong cách tutorial của Grok**.

## Những đặc điểm có thể học từ các clip Grok (tham chiếu chuyển động, không sao chép nội dung)

- Chuyển động camera chậm, có hướng, rõ chủ thể; không giật hoặc zoom liên tục.
- Lớp sáng/bóng và chiều sâu hình ảnh; giữ một điểm nhìn mỗi cảnh.
- Chuyển cảnh tiết chế, có đoạn giữ khung đủ lâu sau thao tác.
- Nhạc nền không át phần chính; với video nghiệp vụ, voice và số liệu rõ ràng quan trọng hơn thẩm mỹ điện ảnh.
- Các clip quan sát được chủ yếu là **dọc** và nội dung MV; MIG trình chiếu nội bộ cần **ngang 16:9**, theo trực quan giao diện MIG, không dùng footage tình cảm/nhân vật.

## Quy chuẩn dựng MIG

- **Nguồn hình:** Trang MIG thật trên môi trường demo/emulator hoặc ảnh chụp đã che mọi tài khoản, khách hàng, giá trị tiền thật. Giao diện vẽ minh họa phải có nhãn rõ.
- **Văn phong:** Đào tạo nội bộ, rõ điều kiện/đầu vào/thao tác/kết quả/đơn vị phụ trách; không hứa tính năng chưa triển khai.
- **Màu, chữ:** Lấy token từ giao diện MIG (nền trắng/slate, xanh indigo, cảnh báo amber/red, chữ sans rõ); không bê nguyên màu vàng hoài cổ từ MV.
- **Chuyển động:** màn hình hero đẩy nhẹ 1–2%, focus card/callout và chuyển cảnh hợp lý; mỗi cảnh tối đa một hiệu ứng chính.
- **Phụ đề:** tiếng Việt Unicode, đọc được trên máy chiếu 1080p; nên dùng 38–48 px ở frame 1920×1080, nền mờ vừa đủ tương phản.
- **Thời lượng:** mỗi clip hướng dẫn 01/02/03/05/08 khoảng 45–90s, bản giới thiệu tổng hợp 3–5 phút (phụ thuộc số thao tác thật).
- **Giọng:** ưu tiên `vi-VN-HoaiMyNeural`, tạo qua `edge-tts==7.3.1` không dùng khóa API. **Đã chạy CI thành công**: [run 41887405442](https://github.com/caoanh104/MIG/actions/runs/41887405442). Không tự coi endpoint TTS miễn phí là giấy phép thương mại cho mọi tình huống.
- **Âm thanh:** tự sáng tác loop ambient/instrumental và hiệu ứng giao diện nhẹ, tránh nhạc có bản quyền chưa cấp phép; duck BGM khi có voice.
- **Công cụ:** `video-shotcraft` (nguồn https://github.com/Vincentwei1021/video-shotcraft), Remotion shot card cho chuyển động và dựng; xuất MP4 H.264 + phụ đề SRT + phiên bản không nhạc để dễ chỉnh.
- **Giấy phép:** video-shotcraft Apache-2.0; Remotion có điều kiện cấp phép riêng với doanh nghiệp từ 4 người trở lên. Không mặc định toàn bộ pipeline thương mại là miễn phí.

## Kịch bản video ưu tiên trước cuộc họp

| Clip | Chức năng nguồn | Diễn giải demo |
|---|---|---|
| 01 | `01_DIEU_HANH` | Tổng quan đơn hàng, việc chờ duyệt, theo dõi tiến độ |
| 02 | `KD01` | Khách hàng, hoạt động kinh doanh, cơ hội và người phụ trách |
| 03 | `KD05`, `KD06`, `19_CONG_VIEC_PHE_DUYET` | Báo giá → hợp đồng → tờ trình phê duyệt |
| 05 | `09_KHO_TRUY_XUAT`, `11_THUC_HIEN_SX`, `12_CHAT_LUONG` | Nhập kho, lô/serial, 11 công đoạn, kiểm soát lỗi |
| 08 | `KD11`, `14_DICH_VU_BAO_HANH` | Bảo hành theo serial, xử lý hỗ trợ/SLA |

**Không quay trực tiếp khách hàng/nhân sự có dữ liệu thật.** Người thật/role trong lời dẫn phải được xác minh theo Issue #48 trước khi sử dụng.

## Cổng nghiệm thu phong cách

Khi tìm được **video hướng dẫn MIG cũ**, ưu tiên xem tối thiểu 2 video và ghi:
1. Màu, font, opening/closing, watermark.
2. Bố cục con trỏ/callout, tốc độ zoom, thời gian một cảnh.
3. Nhạc, tiếng click/transition, độ lớn lời đọc, cách đọc tên menu.
4. Nhịp phụ đề, thời lượng intro/outro, cấu trúc nội dung.
5. Dựng lại một video cùng format để so sánh trước khi nhân bản.

**Không tuyên bố “giống video Grok” cho tới khi có đúng file tham chiếu MIG.**
