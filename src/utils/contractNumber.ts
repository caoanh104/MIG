/** Số hợp đồng gợi ý, theo pháp nhân ký. Người lập vẫn sửa được; hợp đồng đã có giữ nguyên số. */
import { customerCodeSlug } from './vietnamese';
import { vietnamYear } from './vietnamYear';

type ContractEntity = 'MIG' | 'MVN' | 'MSG';

function entityCode(entity: string | undefined): ContractEntity {
  return entity === 'MVN' || entity === 'MSG' ? entity : 'MIG';
}

/** Số điền sẵn ở form lập hợp đồng mới. */
export function suggestedContractCode(entity: string | undefined, now: Date = new Date()): string {
  return `09/${vietnamYear(now)}/HĐKT/${entityCode(entity)}-B2B`;
}

/** Đổi số điền sẵn theo pháp nhân đang chọn và năm hiện tại (kể cả bản nháp lưu từ năm trước). Số tự gõ thì giữ nguyên. */
export function contractCodeForEntity(current: string, entity: string | undefined, now: Date = new Date()): string {
  const untouched = /^09\/\d{4}\/HĐKT\/(MIG|MVN|MSG)-B2B$/.test(current.trim());
  return untouched ? suggestedContractCode(entity, now) : current;
}

/** Số hợp đồng khi chuyển từ báo giá. */
export function contractCodeFromQuote(entity: string | undefined, customerName: string, suffix: number, now: Date = new Date()): string {
  return `${suffix}/${vietnamYear(now)}/HĐKT/${entityCode(entity)}-${customerCodeSlug(customerName)}`;
}
