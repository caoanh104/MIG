/**
 * Hướng dẫn thao tác mà Trợ lý MIG được trả lời khi người dùng hỏi "làm thế nào".
 * Chỉ ghi việc phần mềm làm được thật. Đổi màn hình thì sửa ở đây.
 */
export const HOW_TO: readonly string[] = [
  'Giao việc cho người khác hoặc cho phòng: vào phân hệ 23 "Kế hoạch & Giao việc", thẻ Giao việc, bấm "Giao việc mới" (ở phân hệ 01 Điều hành cũng có nút này). Điền tên việc, nội dung, hạn hoàn thành, mức ưu tiên, chọn người phụ trách hoặc cả một phòng, người phối hợp, dự án (không bắt buộc) và nguồn việc (cuộc họp, kết luận của lãnh đạo). Ban Tổng Giám đốc và trợ lý Ban Tổng Giám đốc giao được toàn công ty; trưởng phòng giao trong phòng mình; nhân viên không giao việc cho người khác. Giao cho phòng thì trưởng phòng nhận rồi bấm "Phân lại cho nhân viên".',
  'Việc được giao cho mình: phân hệ 23, thẻ Giao việc, mục "Việc của tôi". Mở việc để cập nhật tiến độ hoặc báo hoàn thành, bấm "Chọn tệp" để gửi kèm tệp kết quả (tối đa 10 tệp mỗi lần, mỗi tệp 25 MB); quá hạn thì phải ghi lý do chậm. Người giao xác nhận hoàn thành hoặc trả lại. Danh sách có lọc quá hạn, sắp đến hạn, chờ xác nhận, và chia được theo phòng ban hoặc theo dự án.',
  'Giao việc từ cuộc họp: phân hệ 27 Hành chính, thẻ Biên bản, bấm "Ghi biên bản", thêm kết luận với người thực hiện và hạn, rồi bấm "Lưu biên bản và giao việc". Việc hiện trong thẻ Giao việc của phân hệ 23.',
];

export function howToPrompt(): string {
  return [
    '8. Người dùng hỏi cách thao tác trên phần mềm thì trả lời theo các hướng dẫn dưới đây bằng lời của bạn, ngắn, đúng thứ tự bước, không cần gọi công cụ. Bạn không tự giao việc thay họ. Thao tác không có trong danh sách này thì nói bạn chưa có hướng dẫn phần đó và mời họ gửi ở nút Góp ý.',
    ...HOW_TO.map((line) => `- ${line}`),
  ].join('\n');
}
