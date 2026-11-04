# MIG Video Style Reference — Grok B4.04 (đã xem video gốc)

**Nguồn đối chiếu:** file **`MIG_B4_04_Du_an_KPI_San_xuat.mp4` do chủ dự án gửi ngày 05/11/2026**. Đã mở file tại môi trường làm việc, kiểm tra metadata và 12 ảnh mẫu trải đều theo thời lượng; đây **đúng là video hướng dẫn MIG**, không phải các video ca nhạc Grok trước đó.

- Độ dài **208,30 giây (3 phút 28 giây)**.
- Video nguồn **H.264 910×512, tỷ lệ gần 16:9, ~30 fps**; âm thanh AAC.
- Nội dung thực: luồng **Phần 7 – Khởi tạo dự án, vai trò & KPI** (bước 7.1–7.4) → **Phần 8 – Sản xuất, kho & chất lượng** (bước 8.1–8.4).
- Video có thao tác trên **giao diện MIG Platform** thật trong bản quay; không được suy ra mọi chức năng đang hoạt động trên bản Production hiện tại.

## 1. Những yếu tố nhận diện bắt buộc giữ

| Thành phần | Quan sát trực tiếp | Quy chuẩn cho video mới |
|---|---|---|
| Nhạc mở/slide chương | Nền **xanh navy → tím** chuyển sắc, viền sáng mờ; tiêu đề trắng ở giữa và nhãn `PHẦN 7/8` nhỏ phía trên | Khung intro chapter 1,5–3s; navy/tím; tiêu đề lớn, phụ đề nghiệp vụ. |
| Bố cục màn hình thao tác | Màn hình phần mềm chiếm **~75–80% chiều ngang** bên phải; panel tối ở trái hiển thị **NGƯỜI THAO TÁC**, avatar, tên và **PHẦN 7 — LUỒNG CÔNG VIỆC** với các bước đánh số | Giữ panel trái cố định, bước hiện tại highlight xanh; vùng demo dùng ảnh/chụp thao tác thật hoặc bản minh họa có nhãn. |
| Nhãn vai trò/nhân sự | Badge nền trắng avatar tròn, tên và chức danh, ví dụ video hiển thị `Nguyễn Văn Hải — Trưởng phòng Kinh doanh`, đoạn khác hiển thị vai trò sản xuất | **KHÔNG sao chép tên không còn đúng.** Chỉ gắn tên đã xác minh từ bảng giao quyền #48 hoặc role chung khi chưa được xác nhận. |
| Nhãn bước | Dải **lower-third** cao ~80px, ô màu xanh ở góc trái ghi `BƯỚC 7.3`, bên cạnh tiêu đề trắng to và mô tả nhỏ | Dải bước chạy xuyên suốt cảnh; số chương/bước đúng thứ tự 01,02,03,05,08. |
| Phụ đề lời dẫn | Sub tiếng Việt **trắng trên nền đen mờ**, neo gần đáy cửa sổ demo; câu ngắn theo lời thuyết minh | Tự tạo SRT để đồng bộ; sub không được che nút chính, tránh hai khối chữ chồng nhau. |
| Cách nhấn thao tác | Giao diện demo có nút, bảng, hộp thoại; con trỏ/điểm thao tác ở vùng demo, thay đổi màn hình theo trình tự | Focus nhẹ tại ô/nút hoặc highlight box, giữ 1 hành động/cảnh; không trình bày luồng giả như đã ghi Production. |
| Chuyển chương | Chương kết thúc rồi hiện card navy/tím, tiếp tục mô phỏng tác vụ theo panel | Chuyển cảnh tiết chế, ưu tiên fade/cut sạch; không dùng hiệu ứng MV ảnh người mẫu. |
| Tương phản | Màn hình app trắng sáng, panel + lower-third navy tối, điểm nhấn electric blue và tím | Dùng hệ màu sản phẩm, không đổi thành hoạt hình/3D. |

## 2. Bố cục video shotcraft đề xuất (khung xuất 1920×1080)

- **Canvas:** 16:9 (1920×1080, 30fps), footage gốc 910×512 upscaling dùng Lanczos nếu cần. Tránh zoom vào chữ gốc quá mức vì hạn chế độ phân giải.
- **Panel trái:** từ x=0 đến ~380px, y=0..865, nền #0e1935/#192652; nhãn NGƯỜI THAO TÁC ở đầu, card avatar trắng, danh sách bước được highlight xanh.
- **Vùng minh họa chính:** x≈390..1900, y≈0..860, bo góc nhẹ, nền trắng của app.
- **Lower third:** y≈865..1080, nền #0c1736; box bước x≈0..180 màu #1c48af; cạnh phải tên bước chữ trắng, mô tả màu slate.
- **Subtitles:** đặt nằm ở khu vực demo, trên dải lower-third một khoảng an toàn; mặc định 38–45px tại 1080p.
- **Khung chapter:** không dùng screenshot, chỉ gradient navy–indigo–purple, `PHẦN NN`, tiêu đề lớn và phụ đề một dòng.
- **Motion:** pan/scale nhẹ trên screenshot, highlight con trỏ/nút; scene 5–12s với một hành động rõ, cân theo kịch bản thật.
- **Audio:** giọng nữ `vi-VN-HoaiMyNeural` bằng Edge TTS; nhạc instrumental nhẹ giảm âm dưới lời, click/transition nhẹ, không lấn át người đọc. Tool/API giọng không cần key nhưng bản quyền sử dụng cuối cùng phải được rà theo chính sách nguồn.
- **Xuất:** MP4 H.264 + audio AAC + file SRT + kịch bản .md/.json + bản không nhạc tùy chọn.

## 3. Mẫu timeline tái hiện từ video tham chiếu

1. Card intro `PHẦN 7 — Khởi tạo dự án, vai trò & KPI`.
2. Panel người thao tác + demo **7.1 Khởi tạo dự án từ hợp đồng**.
3. **7.2 Lãi lỗ dự án**.
4. **7.3 Phân vai trò trong dự án**.
5. **7.4 Giao nhiệm vụ & KPI**.
6. Card intro `PHẦN 8 — Sản xuất, kho & chất lượng`.
7. **8.1 Kế hoạch sản xuất MRP**.
8. **8.2 MES 11 công đoạn & QA/QC**.
9. **8.3 Kho & truy xuất serial**.
10. **8.4 Giao việc sản xuất ở phân hệ 13**.

Đây là **bố cục tham chiếu**, không có nghĩa video 01/02/03/05/08 phải có cùng số lượng cảnh. Script phải diễn giải hành vi phần mềm hiện có trong `main`. Mọi chức năng thuộc PR #47 chưa merge phải hiện nhãn *Đang phát triển*.

## 4. Source, kiểm chứng và rủi ro

- Tệp nguồn do owner cung cấp, **không** lưu trong GitHub do tệp video lớn (~118 MiB). Đã trích ảnh mẫu trực tiếp trong phiên làm việc để đối chiếu; không dùng stock footage.
- CI [41887405442](https://github.com/caoanh104/MIG/actions/runs/41887405442): cài `video-shotcraft` và tạo mẫu MP3 giọng Hoài Mỹ thành công; **chưa dựng 5 video mới**.
- `video-shotcraft` được dùng làm công cụ dựng; cần kiểm license của Remotion khi áp dụng thương mại, không mặc định toàn pipeline miễn phí.
- Việc dựng bản chính thức cần 5 luồng nghiệp vụ và ảnh demo không chứa thông tin khách hàng/nhân sự nhạy cảm. Không gán chức danh từ video cũ cho nhân sự hiện tại nếu chưa được xác minh.

**Kết luận:** Bây giờ đã có đúng mẫu Grok MIG. Các video mới phải theo **giao diện thao tác thật + panel nhân sự/phân bước bên trái + lower-third xanh + phụ đề tiếng Việt + card navy/tím**, thay vì phong cách MV.


## 5. Video Ban Giám đốc 01 — tham chiếu mới 05/11

Nguồn được chủ dự án cung cấp trực tiếp trên [Google Drive](https://drive.google.com/file/d/1PWZV9P8ANep2MS50qbAdxr45rwDMHTx0/view?usp=drivesdk), tệp `01_ban-giam-doc.mp4`. Đã đọc **video thực**, không chỉ tên tệp.

- **H.264, 1920×1080, 30 fps, AAC stereo**, dài **184,37 giây**.
- **Mở đầu:** Logo MIG ở góc trên trái, `VIDEO HƯỚNG DẪN SỬ DỤNG — SỐ 01`, đối tượng `Ban Giám đốc`; hai phần `01 · Điều hành & Tổng quan` và `19 · Công việc & Phê duyệt`.
- **Chương thao tác:** Top bar xanh navy hiển thị MIG Enterprise Platform và Phần 1/2; màn hình MIG thật phía trái chiếm phần lớn chiều rộng. Panel giải thích bên phải với nhãn `PHẦN 1`, `01`, `BƯỚC 2/8`, mô tả theo bước và dải tick vàng/cam tiến độ bên dưới.
- **Tập trung thao tác:** Màn hình tối nhẹ, một nút hoặc thẻ KPI được viền cam sáng với con trỏ gần điểm nhấn. Phụ đề đặt trên dải navy/đen sát đáy.
- **Kết thúc:** Card navy `Cảm ơn anh chị đã theo dõi` và gợi ý dùng `Góp ý & Hỗ trợ`; không tiếp tục phô diễn dashboard.
- **Ứng dụng vào video mới:** Dùng riêng layout 01 cho cảnh lãnh đạo và khâu phê duyệt; kết hợp B4 panel người thao tác bên trái/lower-third cho video tác vụ. Đọc tiếng Việt nữ Hoài Mỹ thay lời dẫn gốc nếu dựng bản mới, không thay đổi sự thật nghiệp vụ.

### Bản họp dựng trên máy làm việc

Đã tạo **5 MP4 1920×1080**, tổng hợp 188,52 giây, giọng `vi-VN-HoaiMyNeural`, SRT, nhạc ambient tự tổng hợp. Hình từ video Grok được trích vào bài 01 và 05; bài 02/03/08 sử dụng **giao diện mô phỏng có gắn nhãn**, không phải thao tác thực Production.

**Lưu ý công nghệ:** Bản video họp được dựng bằng PIL + FFmpeg theo nguyên tắc shot/card của video-shotcraft, **không sử dụng Remotion trong bản xuất đó**. Repo video-shotcraft đã cài và kiểm thử qua [CI #41887405442](https://github.com/caoanh104/MIG/actions/runs/41887405442); lời đọc Hoài Mỹ được tổng hợp từ Edge TTS qua [CI #41889601014](https://github.com/caoanh104/MIG/actions/runs/41889601014). Tệp MP4 giao ở cuộc trò chuyện ChatGPT, không commit video nguồn hoặc thông tin nhạy cảm vào GitHub.
