/** Danh sách hợp đồng để lập phiếu thu theo pháp nhân đang xem. */
interface ReceiptContract {
  id: string;
  entity?: string;
}

/**
 * Hợp đồng cũ chưa ghi pháp nhân là của MIG. Chế độ toàn tập đoàn hiện hết. Xem một pháp nhân thì chỉ hiện hợp đồng của pháp nhân đó,
 * cộng hợp đồng `keepId` của bản nháp vừa khôi phục để không âm thầm đổi sang hợp đồng khác.
 */
export function receiptContractChoices<T extends ReceiptContract>(
  contracts: readonly T[],
  selectedEntity: string,
  keepId = ''
): T[] {
  if (selectedEntity === 'ALL') return [...contracts];
  return contracts.filter((contract) => (contract.entity || 'MIG') === selectedEntity || (keepId !== '' && contract.id === keepId));
}

/** Hợp đồng đang chọn, hoặc hợp đồng đầu tiên trong danh sách đang hiện. */
export function pickReceiptContract<T extends ReceiptContract>(choices: readonly T[], id: string): T | undefined {
  return choices.find((contract) => contract.id === id) || choices[0];
}
