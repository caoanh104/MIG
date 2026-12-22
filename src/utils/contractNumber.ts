/** Số hợp đồng gợi ý, theo pháp nhân ký. Người lập vẫn sửa được; hợp đồng đã có giữ nguyên số. */
import { customerCodeSlug } from './vietnamese';

type ContractEntity = 'MIG' | 'MVN' | 'MSG';

function entityCode(entity: string | undefined): ContractEntity {
  return entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';
}

/** Số điền sẵn ở form lập hợp đồng mới. */
export function suggestedContractCode(entity: string | undefined): string {
  return `09/2026/HĐKT/${entityCode(entity)}-B2B`;
}

/** Đổi số điền sẵn theo pháp nhân đang chọn. Số người dùng đã tự gõ thì giữ nguyên. */
export function contractCodeForEntity(current: string, entity: string | undefined): string {
  const untouched = (['MIG', 'MVN', 'MSG'] as const).some((item) => suggestedContractCode(item) === current.trim());
  return untouched ? suggestedContractCode(entity) : current;
}

/** Số hợp đồng khi chuyển từ báo giá. */
export function contractCodeFromQuote(entity: string | undefined, customerName: string, suffix: number): string {
  return `${suffix}/2026/HĐKT/${entityCode(entity)}-${customerCodeSlug(customerName)}`;
}
