import type { Branch1User } from '../../../utils/branch1';

export type ChainUser = Branch1User & { fullName?: string };
export type AnyRecord = { id?: string; recordKind?: string; status?: string } & Record<string, unknown>;

/** Dùng chung cho các khối trong màn luồng sản phẩm tự phát triển. */
export interface DevCtx {
  user: ChainUser | null;
  actor: string;
  uid: () => string;
  busy: boolean;
  canRun: boolean;
  records: AnyRecord[];
  today: string;
  /** Lưu vào erp_ecn và ghi nhật ký. false nếu lỗi (đã báo). */
  save: <T extends { id: string; code: string }>(record: T, summary: string, action: string) => Promise<boolean>;
  /** Mở mục chờ quyết định trong hộp phê duyệt (phân hệ 19). */
  openApproval: (record: { id: string; entity: string; history: unknown[] }, title: string) => Promise<void>;
  /** Đóng mục hộp phê duyệt sau khi đã quyết định ngay trên màn này. */
  closeApproval: (recordId: string, approved: boolean, comment: string) => Promise<void>;
  toast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const fmtVnd = (value: number) => `${Math.round(value || 0).toLocaleString('vi-VN')} ₫`;
export const fmtDay = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('vi-VN') : '—');
