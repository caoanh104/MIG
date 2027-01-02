/**
 * Hợp đồng đã phát sinh công nợ phải thu hay chưa. Hàm thuần.
 *
 * Phần mềm tạo hợp đồng ở trạng thái "pending" và không có bước nào tự chuyển sang "active" khi hai bên ký xong,
 * nên chỉ nhìn trạng thái thì hợp đồng đang thực hiện không bao giờ vào báo cáo công nợ. Ở đây xét thêm bằng chứng đã ký:
 * đủ chữ ký hai bên, có bản hợp đồng đã ký tải lên, hoặc Ban TGĐ đã duyệt và đã thu tiền / duyệt đề nghị thanh toán.
 */
type Signature = { signed?: boolean } | null;

export interface InForceContract {
  status?: string;
  approvalStatus?: string;
  paidAmount?: number;
  partyASignature?: Signature;
  partyBSignature?: Signature;
  signedCopyAttachment?: string;
  contractFiles?: ReadonlyArray<{ kind?: string }> | null;
  paymentRequests?: ReadonlyArray<{ status?: string }> | null;
}

export function contractInForce(contract: InForceContract): boolean {
  if (contract.approvalStatus === 'REJECTED') return false;
  if (contract.status !== 'pending') return true;
  if (contract.signedCopyAttachment || (contract.contractFiles || []).some((file) => file?.kind === 'SIGNED')) return true;
  const moving =
    Number(contract.paidAmount) > 0 ||
    (contract.paymentRequests || []).some((request) => request?.status === 'APPROVED' || request?.status === 'PAID');
  // Chuyển từ báo giá sang có thể chép sẵn chữ ký hai bên của báo giá: còn chờ Ban TGĐ duyệt thì chưa tính.
  const signed = Boolean(contract.partyASignature?.signed && contract.partyBSignature?.signed);
  if (signed && (contract.approvalStatus !== 'PENDING' || moving)) return true;
  return contract.approvalStatus === 'APPROVED' && moving;
}
