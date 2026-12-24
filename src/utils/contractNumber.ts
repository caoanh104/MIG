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

/**
 * Số hợp đồng khi chuyển từ báo giá, không trùng số hợp đồng nào người lập đang thấy (so sau khi cắt khoảng trắng).
 * Vẫn là ba chữ số ngẫu nhiên như trước; hết số ba chữ số thì lấy số kế tiếp.
 */
export function freeContractCodeFromQuote(
  contracts: ReadonlyArray<{ code?: string }>,
  entity: string | undefined,
  customerName: string,
  random: () => number = Math.random,
  now: Date = new Date()
): string {
  const taken = new Set(contracts.map((item) => (item.code || '').trim()));
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const code = contractCodeFromQuote(entity, customerName, Math.floor(100 + random() * 900), now);
    if (!taken.has(code)) return code;
  }
  let suffix = 100;
  while (taken.has(contractCodeFromQuote(entity, customerName, suffix, now))) suffix += 1;
  return contractCodeFromQuote(entity, customerName, suffix, now);
}
