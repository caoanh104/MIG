import { addMonthsToViDate, parseViDate } from './viDate';

export interface SerialContractRef {
  id?: string;
  code?: string;
  partnerName?: string;
  customerId?: string;
  entity?: string;
  warrantyMonths?: number;
  acceptances?: Array<{
    date?: string;
    location?: string;
    items?: Array<{ name?: string; serialRange?: string }>;
  }>;
}

export interface SerialAssetRef {
  serialNumber?: string;
  name?: string;
  assetCode?: string;
  entity?: string;
  purchaseDate?: string;
  warrantyUntil?: string;
  holderName?: string;
  location?: string;
}

export interface SerialCustomerRef {
  id: string;
  name: string;
  email?: string;
  entity?: string;
}

export interface SerialOwner {
  serialNumber: string;
  customerId: string;
  customerName: string;
  customerEmail?: string;
  contractId: string;
  contractCode: string;
  entity: 'MIG' | 'MVN' | 'MSG';
  productName: string;
  handoverDate: string;
  warrantyExpireDate: string;
  warrantyActive: boolean;
  warrantyKnown: boolean;
  warrantyMonthsAssumed: boolean;
  installationSite: string;
  source: 'contract' | 'asset';
}

const ENTITIES = new Set(['MIG', 'MVN', 'MSG']);

function asEntity(value: string | undefined): 'MIG' | 'MVN' | 'MSG' {
  return value && ENTITIES.has(value) ? (value as 'MIG' | 'MVN' | 'MSG') : 'MIG';
}

/** Serial nằm trong một mã đơn hoặc dải "A → B", kể cả dải dài hơn 200 mã. */
export function serialInSpec(serial: string, spec: string): boolean {
  const target = serial.trim();
  const text = String(spec || '').trim();
  if (!target || !text) return false;
  if (text === target) return true;
  const parts = text.split(/\s*(?:→|->|đến)\s*/i);
  if (parts.length !== 2) return false;
  const startMatch = parts[0].match(/^(.*?)(\d+)$/);
  const endMatch = parts[1].match(/^(.*?)(\d+)$/);
  const targetMatch = target.match(/^(.*?)(\d+)$/);
  if (!startMatch || !endMatch || !targetMatch) return false;
  if (startMatch[1] !== endMatch[1] || startMatch[1] !== targetMatch[1]) return false;
  const start = Number(startMatch[2]);
  const end = Number(endMatch[2]);
  const value = Number(targetMatch[2]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(value) || end < start) {
    return false;
  }
  // Dải SN-9 → SN-10 tăng thêm chữ số: số dài hơn vẫn hợp lệ nếu không phải do thêm số 0 ở đầu.
  const wider = targetMatch[2].length > startMatch[2].length && !targetMatch[2].startsWith('0');
  if (targetMatch[2].length !== startMatch[2].length && !wider) return false;
  return value >= start && value <= end;
}

function customerForContract(contract: SerialContractRef, customers: SerialCustomerRef[]) {
  if (contract.customerId) {
    const byId = customers.find((item) => item.id === contract.customerId);
    if (byId) return byId;
  }
  const name = (contract.partnerName || '').trim();
  if (!name) return undefined;
  return customers.find((item) => item.name.trim() === name);
}

function isActive(expire: string, today: Date): boolean {
  const end = parseViDate(expire);
  if (!end) return false;
  const endOfDay = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999);
  return today.getTime() <= endOfDay.getTime();
}

/**
 * Khách hàng của một serial lấy từ biên bản nghiệm thu / tài sản.
 * Không bao giờ lấy hợp đồng đầu danh sách khi serial không khớp.
 */
export function findSerialOwner(
  serial: string,
  sources: {
    contracts?: SerialContractRef[];
    assets?: SerialAssetRef[];
    customers?: SerialCustomerRef[];
    today?: Date;
  }
): SerialOwner | null {
  const target = serial.trim();
  if (!target) return null;
  const today = sources.today ?? new Date();
  const customers = sources.customers || [];
  let best: { at: number; owner: SerialOwner } | null = null;

  for (const contract of sources.contracts || []) {
    for (const acceptance of contract.acceptances || []) {
      for (const item of acceptance.items || []) {
        if (!serialInSpec(target, item.serialRange || '')) continue;
        const customer = customerForContract(contract, customers);
        const handoverDate = (acceptance.date || '').trim();
        const rawMonths = Number(contract.warrantyMonths);
        const hasMonths = Number.isFinite(rawMonths) && rawMonths > 0;
        const warrantyMonthsAssumed = !hasMonths && !!handoverDate;
        const warrantyExpireDate = handoverDate
          ? addMonthsToViDate(handoverDate, hasMonths ? rawMonths : 12)
          : '';
        const warrantyKnown = !!warrantyExpireDate;
        const at = parseViDate(handoverDate)?.getTime() ?? -1;
        if (best && at < best.at) continue;
        best = {
          at,
          owner: {
            serialNumber: target,
            customerId: customer?.id || contract.customerId || '',
            customerName: customer?.name || contract.partnerName || 'Chưa gắn khách hàng',
            customerEmail: customer?.email,
            contractId: contract.id || '',
            contractCode: contract.code || '',
            entity: asEntity(contract.entity || customer?.entity),
            productName: item.name || 'Thiết bị theo hợp đồng',
            handoverDate,
            warrantyExpireDate,
            warrantyActive: warrantyKnown ? isActive(warrantyExpireDate, today) : false,
            warrantyKnown,
            warrantyMonthsAssumed,
            installationSite: acceptance.location || '',
            source: 'contract'
          }
        };
      }
    }
  }
  if (best) return best.owner;

  const asset = (sources.assets || []).find(
    (item) => (item.serialNumber || '').trim() === target
  );
  if (!asset) return null;
  const handoverDate = (asset.purchaseDate || '').trim();
  const statedEnd = (asset.warrantyUntil || '').trim();
  const warrantyMonthsAssumed = !statedEnd && !!handoverDate;
  const warrantyExpireDate = statedEnd || (warrantyMonthsAssumed ? addMonthsToViDate(handoverDate, 12) : '');
  const warrantyKnown = !!warrantyExpireDate;
  return {
    serialNumber: target,
    customerId: '',
    customerName: asset.holderName || 'Thiết bị nội bộ',
    contractId: '',
    contractCode: '',
    entity: asEntity(asset.entity),
    productName: asset.name || 'Tài sản',
    handoverDate,
    warrantyExpireDate,
    warrantyActive: warrantyKnown ? isActive(warrantyExpireDate, today) : false,
    warrantyKnown,
    warrantyMonthsAssumed,
    installationSite: asset.location || '',
    source: 'asset'
  };
}
