/**
 * Phần Thông tư 99/2025/TT-BTC khác Thông tư 200 về hệ thống tài khoản. Danh mục Thông tư 200 nằm ở chartOfAccounts.ts.
 * Tên lấy từ bảng tài khoản Thông tư 99 tra ngày 02/01/2027. Pháp nhân đổi được tên ở màn Hệ thống tài khoản.
 */
export const TT99_ADDED: readonly (readonly [string, string])[] = [
  ['1383', 'Thuế tiêu thụ đặc biệt của hàng nhập khẩu'],
  ['215', 'Tài sản sinh học'],
  ['2151', 'Súc vật nuôi cho sản phẩm định kỳ'],
  ['21511', 'Súc vật nuôi cho sản phẩm định kỳ chưa đạt đến giai đoạn trưởng thành'],
  ['21512', 'Súc vật nuôi cho sản phẩm định kỳ đạt đến giai đoạn trưởng thành'],
  ['2152', 'Súc vật nuôi lấy sản phẩm một lần'],
  ['2153', 'Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần'],
  ['2295', 'Dự phòng tổn thất tài sản sinh học'],
  ['2414', 'Nâng cấp, cải tạo tài sản cố định'],
  ['332', 'Phải trả cổ tức, lợi nhuận'],
  ['3525', 'Dự phòng phải trả khác'],
  ['6275', 'Thuế, phí, lệ phí'],
  ['82111', 'Chi phí thuế thu nhập doanh nghiệp hiện hành theo quy định của Luật thuế thu nhập doanh nghiệp'],
  ['82112', 'Chi phí thuế thu nhập doanh nghiệp bổ sung theo quy định về thuế tối thiểu toàn cầu']
];

/** Bỏ theo Thông tư 99: vẫn đọc được trên chứng từ cũ, không chọn được cho chứng từ từ năm 2026 trừ khi pháp nhân tự mở. */
export const TT99_DROPPED: ReadonlySet<string> = new Set([
  '1113', '1123', '1385', '161', '1611', '1612', '3385', '3524', '417', '441', '461', '466', '611', '631'
]);

export const TT99_RENAMED: Readonly<Record<string, string>> = {
  '112': 'Tiền gửi không kỳ hạn',
  '155': 'Sản phẩm',
  '158': 'Nguyên liệu, vật tư tại kho bảo thuế',
  '2413': 'Sửa chữa, bảo dưỡng định kỳ tài sản cố định',
  '242': 'Chi phí chờ phân bổ',
  '244': 'Ký quỹ, ký cược',
  '337': 'Thanh toán theo tiến độ hợp đồng xây dựng',
  '3387': 'Doanh thu chờ phân bổ',
  '4112': 'Thặng dư vốn',
  '419': 'Cổ phiếu mua lại của chính mình',
  '4211': 'Lợi nhuận sau thuế chưa phân phối lũy kế đến cuối năm trước',
  '6415': 'Thuế, phí, lệ phí'
};
