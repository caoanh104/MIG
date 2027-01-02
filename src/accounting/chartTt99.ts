/**
 * Phần Thông tư 99/2025/TT-BTC khác Thông tư 200 về hệ thống tài khoản. Danh mục Thông tư 200 nằm ở chartOfAccounts.ts.
 *
 * Tên tài khoản mới chỉ ghi khi có trong tài liệu đã đối chiếu. Mã nào chưa có tên thì ghi rõ "tên chờ đối chiếu":
 * 2151, 2152, 2153, 1383, 2414, 3525, 6275, 82111, 82112. TK 6415 đã đổi tên nhưng chưa có tên mới nên giữ tên cũ.
 * TK 3431, 3432, 3433 giữ tên đang dùng, chờ văn bản gốc. Pháp nhân đổi được tên ở màn Hệ thống tài khoản.
 */
const waiting = (group: string, code: string) => `${group}, chi tiết ${code} (tên chờ đối chiếu Thông tư 99)`;

export const TT99_ADDED: readonly (readonly [string, string])[] = [
  ['1383', waiting('Phải thu khác', '1383')],
  ['215', 'Tài sản sinh học'],
  ['2151', waiting('Tài sản sinh học', '2151')],
  ['2152', waiting('Tài sản sinh học', '2152')],
  ['2153', waiting('Tài sản sinh học', '2153')],
  ['2295', 'Dự phòng tổn thất tài sản sinh học'],
  ['2414', waiting('Xây dựng cơ bản dở dang', '2414')],
  ['332', 'Phải trả cổ tức, lợi nhuận'],
  ['3525', waiting('Dự phòng phải trả', '3525')],
  ['6275', waiting('Chi phí sản xuất chung', '6275')],
  ['82111', waiting('Chi phí thuế thu nhập doanh nghiệp hiện hành', '82111')],
  ['82112', waiting('Chi phí thuế thu nhập doanh nghiệp hiện hành', '82112')]
];

/** Bỏ theo Thông tư 99: vẫn đọc được trên chứng từ cũ, không chọn được cho chứng từ từ năm 2026 trừ khi pháp nhân tự mở. */
export const TT99_DROPPED: ReadonlySet<string> = new Set([
  '1113', '1123', '1385', '161', '1611', '1612', '3385', '3524', '417', '441', '461', '466', '611', '631'
]);

export const TT99_RENAMED: Readonly<Record<string, string>> = {
  '112': 'Tiền gửi không kỳ hạn',
  '155': 'Sản phẩm',
  '158': 'Nguyên liệu, vật tư tại kho bảo thuế',
  '242': 'Chi phí chờ phân bổ',
  '244': 'Ký quỹ, ký cược',
  '2413': 'Sửa chữa, bảo dưỡng định kỳ tài sản cố định',
  '3387': 'Doanh thu chờ phân bổ',
  '4112': 'Thặng dư vốn',
  '419': 'Cổ phiếu mua lại của chính mình'
};
