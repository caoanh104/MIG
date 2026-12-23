/**
 * Xác nhận tiền về gồm hai việc: cộng tiền vào hợp đồng, rồi lập hoa hồng tự động.
 * Việc thứ hai lỗi thì tiền vẫn đã ghi nhận; câu này báo đúng như vậy để người dùng không tưởng phiếu chưa được xác nhận.
 */
export function receiptCommissionNote(receiptCode: string): string {
  return `Đã xác nhận tiền về cho phiếu ${receiptCode} và cộng vào hợp đồng. Riêng hoa hồng của phiếu này chưa lưu được: Kế toán lập tay ở mục KPI & Hoa hồng, hoặc báo quản trị.`;
}
