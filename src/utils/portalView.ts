/**
 * Phần hiển thị của cổng khách hàng/đối tác: nhãn tiếng Việt và cách đọc hợp đồng an toàn.
 * Hợp đồng cũ có thể thiếu danh sách nghiệm thu, danh sách hạng mục hoặc giá trị; cổng vẫn phải mở được.
 */
import { viLabel } from '../lib/viLabels';

const PRIORITY_LABELS: Record<string, string> = {
  CRITICAL: 'Khẩn cấp',
  HIGH: 'Cao',
  MEDIUM: 'Trung bình',
  LOW: 'Thấp'
};

const TICKET_STATUS_LABELS: Record<string, string> = {
  NEW: 'Mới tiếp nhận',
  ASSIGNED: 'Đã phân công',
  WAITING_PART_OR_CUSTOMER: 'Chờ linh kiện hoặc phản hồi',
  REOPENED: 'Mở lại'
};

const CONTRACT_STATUS_LABELS: Record<string, string> = {
  active: 'Đang thực hiện',
  pending: 'Chờ thực hiện',
  extended: 'Đã gia hạn',
  completed: 'Đã hoàn thành',
  liquidated: 'Đã thanh lý',
  terminated: 'Đã chấm dứt'
};

export function ticketPriorityLabel(priority: unknown): string {
  const code = String(priority ?? '').trim();
  return PRIORITY_LABELS[code] || code || '—';
}

export function isUrgentPriority(priority: unknown): boolean {
  return priority === 'CRITICAL' || priority === 'HIGH';
}

export function ticketStatusLabel(ticket: { step?: unknown; status?: unknown }): string {
  const code = String(ticket.step || ticket.status || 'RECEIVED').trim();
  return TICKET_STATUS_LABELS[code] || viLabel(code);
}

export function contractStatusLabel(status: unknown): string {
  return CONTRACT_STATUS_LABELS[String(status ?? '')] || 'Đang thực hiện';
}

/** Giá trị hợp đồng kèm đơn vị. Hợp đồng cũ chưa ghi giá trị thì nói rõ, không hiện 0 VNĐ. */
export function contractValueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Chưa ghi giá trị';
  const amount = Number(value);
  return Number.isFinite(amount) ? `${amount.toLocaleString('vi-VN')} VNĐ` : 'Chưa ghi giá trị';
}

/**
 * Một dòng thiết bị có thể là cả dải serial ("MIG-0001 → MIG-0100"). Màn hình truy xuất tra từng serial,
 * nên lấy serial đầu của dải; serial đơn thì giữ nguyên.
 */
export function traceSerialFor(serialOrRange: unknown): string {
  const text = String(serialOrRange ?? '').trim();
  return text.split(/\s*(?:→|->|đến)\s*/i)[0].trim();
}

/**
 * Giá trị của một hợp đồng trên cổng. Hợp đồng được lưu cả `value` và `totalValue`;
 * hồ sơ cũ hoặc nhập từ nguồn khác có thể chỉ có `totalValue`.
 */
export function portalContractValueText(contract: { value?: unknown; totalValue?: unknown }): string {
  const hasValue = contract.value !== null && contract.value !== undefined && contract.value !== '';
  return contractValueText(hasValue ? contract.value : contract.totalValue);
}

export interface PortalDevice {
  key: string;
  serialNumber: string;
  productName: string;
  installationSite: string;
  warrantyExpireDate: string;
}

type PortalContractLike = {
  id?: string;
  period?: string;
  acceptances?: Array<{
    id?: string;
    location?: string;
    items?: Array<{ id?: string; name?: string; serialRange?: string }> | null;
  }> | null;
};

/** Thiết bị đã bàn giao, lấy từ các biên bản nghiệm thu/bàn giao của hợp đồng khách đọc được. */
export function portalDevices(contracts: readonly PortalContractLike[]): PortalDevice[] {
  const devices: PortalDevice[] = [];
  contracts.forEach((contract, contractIndex) => {
    (contract.acceptances || []).forEach((acceptance, acceptanceIndex) => {
      (acceptance?.items || []).forEach((item, itemIndex) => {
        devices.push({
          key: `${contract.id || contractIndex}:${acceptance.id || acceptanceIndex}:${item?.id || itemIndex}`,
          serialNumber: String(item?.serialRange || '').trim(),
          productName: String(item?.name || '').trim() || 'Thiết bị',
          installationSite: String(acceptance.location || '').trim() || 'Theo biên bản bàn giao',
          warrantyExpireDate: contract.period?.split('-').pop()?.trim() || 'Theo hợp đồng'
        });
      });
    });
  });
  return devices;
}
