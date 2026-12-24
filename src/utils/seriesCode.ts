/**
 * Mã hiển thị đánh số nối tiếp: báo giá, cơ hội, hoạt động, khảo sát, khách hàng, biên bản nghiệm thu / bàn giao.
 * Số mới = số lớn nhất đang có cộng một, không dựa vào số lượng bản ghi: xóa một bản ghi, hoặc hai màn hình cộng lệch nhau,
 * không còn sinh lại mã đã dùng. Hàm thuần; chỉ biết các bản ghi người lập đang nhìn thấy.
 */
import { vietnamYear } from './vietnamYear';

type Code = string | null | undefined;

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function seriesPattern(prefix: string, suffix: string): RegExp {
  return new RegExp(`^${escapeRe(prefix)}(\\d{1,9})${escapeRe(suffix)}$`, 'i');
}

export interface SeriesOptions {
  /** Phần sau số, ví dụ "/MIG". */
  suffix?: string;
  /** Số nhỏ nhất được cấp. */
  floor?: number;
  /** Thêm số 0 phía trước cho đủ độ dài này. */
  pad?: number;
}

/** Số kế tiếp của dãy `prefix + số + suffix`. Mã có số 0 đứng trước (0105) tính là 105. */
export function nextSeriesNumber(codes: readonly Code[], prefix: string, options: SeriesOptions = {}): number {
  const pattern = seriesPattern(prefix, options.suffix || '');
  let highest = 0;
  for (const code of codes) {
    const found = pattern.exec(String(code || '').trim());
    if (found) highest = Math.max(highest, Number(found[1]));
  }
  return Math.max(options.floor || 1, highest + 1);
}

export function nextSeriesCode(codes: readonly Code[], prefix: string, options: SeriesOptions = {}): string {
  const number = String(nextSeriesNumber(codes, prefix, options)).padStart(options.pad || 0, '0');
  return `${prefix}${number}${options.suffix || ''}`;
}

/** Cấp liền nhiều mã (nhập khách hàng từ Excel): mã sau không trùng mã trước trong cùng lần nhập. */
export function nextSeriesCodes(codes: readonly Code[], prefix: string, count: number, options: SeriesOptions = {}): string[] {
  const taken: Code[] = [...codes];
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const code = nextSeriesCode(taken, prefix, options);
    taken.push(code);
    out.push(code);
  }
  return out;
}

// ---------------- Biên bản nghiệm thu, bàn giao ----------------

type AcceptanceType = 'ACCEPTANCE' | 'HANDOVER';

interface AcceptanceLike {
  id?: string;
  code?: string;
}

interface ContractLike {
  id: string;
  code?: string;
  acceptances?: AcceptanceLike[];
}

const sameCode = (a: Code, b: Code) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/**
 * Số biên bản gợi ý: nối tiếp số lớn nhất trong năm của pháp nhân, tính trên mọi hợp đồng, ví dụ BBNT-07/2027/MVN.
 * Nghiệm thu (BBNT) và bàn giao (BBBG) đánh số riêng.
 */
export function nextAcceptanceCode(
  type: AcceptanceType,
  entity: string,
  contracts: readonly ContractLike[],
  now: Date = new Date()
): string {
  const prefix = type === 'HANDOVER' ? 'BBBG-' : 'BBNT-';
  const codes = contracts.flatMap((contract) => (contract.acceptances || []).map((item) => item.code));
  return nextSeriesCode(codes, prefix, { suffix: `/${vietnamYear(now)}/${entity}`, pad: 2 });
}

/** Số hợp đồng đang dùng số biên bản này cho một biên bản khác, null nếu chưa ai dùng. */
export function acceptanceCodeOwner(code: string, acceptanceId: string, contracts: readonly ContractLike[]): string | null {
  if (!code.trim()) return null;
  for (const contract of contracts) {
    if ((contract.acceptances || []).some((item) => item.id !== acceptanceId && sameCode(item.code, code))) {
      return contract.code || contract.id;
    }
  }
  return null;
}
