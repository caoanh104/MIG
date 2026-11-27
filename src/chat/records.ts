// Thẻ hồ sơ (`kind: RECORD`) và khối AI: nhãn, kiểm tra hình dạng, đổi dữ liệu biểu đồ. Logic thuần.
import type { AiBlock, ChatRecordRef } from './types';
import { LIMITS } from './types';
import { clip } from './messageRules';

/** Loại hồ sơ gửi được qua tin nhắn. Thêm loại mới thì thêm vào đây. */
export const RECORD_KINDS: { collection: string; label: string }[] = [
  { collection: 'erp_customers', label: 'Khách hàng' },
  { collection: 'erp_leads', label: 'Cơ hội bán hàng' },
  { collection: 'erp_quotes', label: 'Báo giá' },
  { collection: 'erp_contracts', label: 'Hợp đồng' },
  { collection: 'erp_tasks', label: 'Công việc' },
];

export function recordKindLabel(collection: string): string {
  return RECORD_KINDS.find((k) => k.collection === collection)?.label || 'Hồ sơ';
}

type Loose = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Dựng thẻ hồ sơ từ bản ghi ERP: "Mã · tên/tiêu đề · khách". */
export function recordRefFrom(collection: string, item: Loose): ChatRecordRef | null {
  const id = str(item.id);
  if (!id) return null;
  const parts = [str(item.code), str(item.name) || str(item.title), str(item.customerName) || str(item.partnerName)]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i);
  return { collection, id, label: clip(parts.join(' · ') || id, LIMITS.name) };
}

/** Lỗi Firestore có phải do không đủ quyền không (để hiện "Hồ sơ không thuộc quyền xem của bạn"). */
export function isPermissionError(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code;
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /permission|insufficient/i.test(msg);
}

/** Tên tiếng Việt cho trường hay gặp khi xem nhanh hồ sơ. */
export const FIELD_LABELS: Record<string, string> = {
  code: 'Mã',
  name: 'Tên',
  title: 'Tiêu đề',
  customerName: 'Khách hàng',
  partnerName: 'Đối tác',
  status: 'Trạng thái',
  entity: 'Pháp nhân',
  phone: 'Điện thoại',
  email: 'Email',
  address: 'Địa chỉ',
  totalValue: 'Giá trị',
  value: 'Giá trị',
  assignee: 'Người phụ trách',
  dueDate: 'Hạn',
  createdAt: 'Ngày tạo',
  updatedAt: 'Cập nhật',
};

/** Lấy vài trường chữ/số đơn giản để xem nhanh hồ sơ. Bỏ trường kỹ thuật và token. */
export function recordSummaryFields(data: Loose, max = 12): [string, string][] {
  const skip = /token|secret|password|uid$|Uids$|^id$|signature|svg|base64/i;
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(data)) {
    if (out.length >= max) break;
    if (skip.test(k)) continue;
    if (typeof v === 'string' && v.trim() && !v.startsWith('data:')) out.push([k, clip(v, 160)]);
    else if (typeof v === 'number' && Number.isFinite(v)) out.push([k, v.toLocaleString('vi-VN')]);
  }
  return out;
}

/** Lọc khối AI sai hình dạng để giao diện không vỡ khi dữ liệu thiếu. */
export function validAiBlocks(blocks: unknown): AiBlock[] {
  if (!Array.isArray(blocks)) return [];
  return blocks.filter((b): b is AiBlock => {
    if (!b || typeof b !== 'object') return false;
    const x = b as Loose;
    switch (x.type) {
      case 'text':
        return typeof x.text === 'string';
      case 'table':
        return Array.isArray(x.columns) && Array.isArray(x.rows);
      case 'chart':
        return (x.chart === 'bar' || x.chart === 'line') && Array.isArray(x.labels) && Array.isArray(x.series);
      case 'image':
        return typeof x.path === 'string' && !!x.path;
      case 'record':
        return typeof x.collection === 'string' && typeof x.id === 'string';
      default:
        return false;
    }
  });
}

/** Đổi khối biểu đồ sang mảng hàng cho Recharts: [{ label, s0, s1, ... }]. */
export function chartRows(block: Extract<AiBlock, { type: 'chart' }>): { rows: Record<string, string | number>[]; keys: { key: string; name: string }[] } {
  const keys = block.series.map((s, i) => ({ key: 's' + i, name: s.name || `Chuỗi ${i + 1}` }));
  const rows = block.labels.map((label, li) => {
    const row: Record<string, string | number> = { label: String(label) };
    block.series.forEach((s, si) => {
      const v = Number(s.values?.[li]);
      row['s' + si] = Number.isFinite(v) ? v : 0;
    });
    return row;
  });
  return { rows, keys };
}
