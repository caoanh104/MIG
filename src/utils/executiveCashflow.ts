/**
 * Biểu đồ dòng tiền theo quý của phân hệ 01, tính từ hợp đồng, phiếu thu và phiếu chi thật.
 * Trước đây quý đang chạy lấy số thật cộng thêm 88 và 82 tỷ gõ sẵn, các quý khác là số gõ sẵn.
 */
import { isOperatingExpense } from '../accounting/posting';
import { isBookedExpense, isConfirmedReceipt } from './financeReceipt';
import { toIsoDay, vietnamTodayIso } from './receivables';

interface ContractRow { signDate?: string; value?: number }
interface PaymentRow { date?: string; amount?: number; paymentType?: string; status?: string; accountingStatus?: string }
interface ExpenseRow { id?: string; kind?: string; voucherKind?: string; date?: string; entryDate?: string; amount?: number; status?: string }

export interface QuarterFigures {
  quarter: string;
  /** Giá trị hợp đồng ký trong quý, tỷ đồng. */
  kyMoi: number;
  /** Phiếu thu kế toán đã xác nhận, trừ phiếu hoàn tiền, tỷ đồng. */
  thucThu: number;
  /** Phiếu chi đã duyệt, tỷ đồng. */
  chiPhi: number;
}

const quarterIndex = (iso: string): number => Number(iso.slice(0, 4)) * 4 + Math.floor((Number(iso.slice(5, 7)) - 1) / 3);
const billion = (vnd: number): number => Math.round(vnd / 1e6) / 1000;

export function quarterlyCashflow(input: {
  contracts: readonly ContractRow[];
  payments: readonly PaymentRow[];
  expenses: readonly ExpenseRow[];
  today?: string;
  quarters?: number;
}): QuarterFigures[] {
  const count = input.quarters || 6;
  const last = quarterIndex(input.today || vietnamTodayIso());
  const first = last - count + 1;
  const sums = Array.from({ length: count }, () => ({ kyMoi: 0, thucThu: 0, chiPhi: 0 }));
  const add = (day: string | undefined, key: 'kyMoi' | 'thucThu' | 'chiPhi', amount: number) => {
    const iso = toIsoDay(day || '');
    if (!iso) return;
    const slot = sums[quarterIndex(iso) - first];
    if (slot) slot[key] += Number(amount) || 0;
  };
  input.contracts.forEach((row) => add(row.signDate, 'kyMoi', row.value || 0));
  input.payments.filter(isConfirmedReceipt).forEach((row) =>
    add(row.date, 'thucThu', row.paymentType === 'REFUND' ? -Math.abs(row.amount || 0) : row.amount || 0));
  input.expenses.filter((row) => isOperatingExpense(row) && isBookedExpense(row)).forEach((row) => add(row.entryDate || row.date, 'chiPhi', row.amount || 0));
  return sums.map((row, i) => {
    const index = first + i;
    const name = `Q${(index % 4) + 1}/${Math.floor(index / 4)}`;
    return {
      quarter: index === last ? `${name} (đang chạy)` : name,
      kyMoi: billion(row.kyMoi),
      thucThu: billion(row.thucThu),
      chiPhi: billion(row.chiPhi)
    };
  });
}
