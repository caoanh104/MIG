/**
 * Báo cáo tài chính B01-DN, B02-DN, B03-DN (phương pháp trực tiếp). Chỉ tiêu trong tệp này theo Thông tư 200/2014/TT-BTC;
 * chỉ tiêu Thông tư 99/2025/TT-BTC (năm tài chính từ 2026) ở statementsTt99.ts, chọn chế độ ở reportSetup.ts.
 *
 * Mọi lựa chọn chưa được Kế toán trưởng chốt nằm trong `ReportConfig` (đổi được, không sửa công thức):
 *  - TK 242 (chi phí trả trước) mặc định trình bày dài hạn (mã 261) vì chi phí R&D / khuôn mẫu phân bổ trên 12 tháng.
 *  - TK 341 (vay) mặc định ngắn hạn (mã 320). Tài khoản con có chữ ngắn hạn / dài hạn trong tên thì tách (reportSetup.ts). TK 1281/1282/1288 mặc định ngắn hạn (mã 123).
 *  - Chưa kết chuyển 911 cuối kỳ: B01 tạm tính lãi lỗ kỳ này vào mã 421b để bảng cân đối khớp, có cảnh báo.
 *  - Chi phí sản xuất còn nằm ở 621, 622, 623, 627 (chưa chuyển sang 154) tạm trình bày ở hàng tồn kho mã 141, không tính là lỗ.
 *  - B03 trực tiếp: phân loại theo TK đối ứng với tiền (111, 112, 113), khớp tiền tố dài nhất.
 */
import { splitSupplierPayments, type SupplierPaymentDoubt } from './cashFlowCapital';
import { chartAccount } from './chartOfAccounts';
import {
  computeBalances,
  netOf,
  turnover,
  isCashAccount,
  type Balances,
  type GeneralLedger,
  type JournalLine,
  type LedgerIssue,
  type NodeTotals,
  type StoredJournalLine
} from './generalLedger';
import { TT99_DROPPED } from './chartTt99';
import type { Regime } from './regime';
import type { DateRange } from './types';

/** D: dư Nợ; C: dư Có; NC: dư Có trừ dư Nợ (có thể âm); ND: dư Nợ trừ dư Có; -C / -D: trình bày số âm. */
export type SourceSide = 'D' | 'C' | 'NC' | 'ND' | '-C' | '-D';

export interface LineSource {
  side: SourceSide;
  prefixes: readonly string[];
  exclude?: readonly string[];
  /** Ghi thẳng vào TK cấp 1 khi đáng lẽ ghi TK chi tiết: nhận đúng mã này, không nhận các TK con. */
  exact?: readonly string[];
}

export interface StatementItem {
  code: string;
  label: string;
  /** Chỉ tiêu tổng: cộng các mã con (mã có dấu '-' đứng trước thì trừ). */
  sum?: readonly string[];
  sources?: readonly LineSource[];
  bold?: boolean;
  /** Mã 421b: cộng lãi lỗ tạm tính khi chưa kết chuyển 911. */
  provisionalResult?: boolean;
  /** Mã 141: cộng chi phí sản xuất chưa kết chuyển sang 154. */
  provisionalWip?: boolean;
  /** Dòng "trong đó" (411a, 411b): số đã nằm ở dòng trên, không cộng vào tổng. */
  memo?: boolean;
}

export const D = (...prefixes: string[]): LineSource => ({ side: 'D', prefixes });
export const C = (...prefixes: string[]): LineSource => ({ side: 'C', prefixes });
export const NC = (prefixes: string[], exclude?: string[]): LineSource => ({ side: 'NC', prefixes, exclude });
export const NEG_C = (...prefixes: string[]): LineSource => ({ side: '-C', prefixes });

/** B01-DN: chỉ tiêu và nguồn số liệu. Thứ tự là thứ tự trình bày. */
export const B01_ITEMS: readonly StatementItem[] = [
  { code: '100', label: 'A. TÀI SẢN NGẮN HẠN', sum: ['110', '120', '130', '140', '150'], bold: true },
  { code: '110', label: 'I. Tiền và các khoản tương đương tiền', sum: ['111', '112'], bold: true },
  // Lấy số dư thuần: số dư đầu kỳ ghi ở 1121 mà chi qua 11211 thì hai mã phải bù nhau, khớp mã 70 của B03.
  { code: '111', label: '1. Tiền', sources: [{ side: 'ND', prefixes: ['111', '112', '113'] }] },
  { code: '112', label: '2. Các khoản tương đương tiền', sources: [] },
  { code: '120', label: 'II. Đầu tư tài chính ngắn hạn', sum: ['121', '122', '123'], bold: true },
  { code: '121', label: '1. Chứng khoán kinh doanh', sources: [D('121')] },
  { code: '122', label: '2. Dự phòng giảm giá chứng khoán kinh doanh', sources: [NEG_C('2291')] },
  { code: '123', label: '3. Đầu tư nắm giữ đến ngày đáo hạn', sources: [{ ...D('1281', '1282', '1288'), exact: ['128'] }] },
  { code: '130', label: 'III. Các khoản phải thu ngắn hạn', sum: ['131', '132', '133', '134', '135', '136', '137', '139'], bold: true },
  { code: '131', label: '1. Phải thu ngắn hạn của khách hàng', sources: [D('131')] },
  { code: '132', label: '2. Trả trước cho người bán ngắn hạn', sources: [D('331')] },
  { code: '133', label: '3. Phải thu nội bộ ngắn hạn', sources: [{ ...D('1362', '1363', '1368'), exact: ['136'] }] },
  { code: '134', label: '4. Phải thu theo tiến độ kế hoạch hợp đồng xây dựng', sources: [D('337')] },
  { code: '135', label: '5. Phải thu về cho vay ngắn hạn', sources: [D('1283')] },
  { code: '136', label: '6. Phải thu ngắn hạn khác', sources: [{ ...D('1385', '1388', '334', '338', '141', '244'), exact: ['138'] }] },
  { code: '137', label: '7. Dự phòng phải thu ngắn hạn khó đòi', sources: [NEG_C('2293')] },
  { code: '139', label: '8. Tài sản thiếu chờ xử lý', sources: [D('1381')] },
  { code: '140', label: 'IV. Hàng tồn kho', sum: ['141', '149'], bold: true },
  { code: '141', label: '1. Hàng tồn kho', sources: [D('151', '152', '153', '154', '155', '156', '157', '158')], provisionalWip: true },
  { code: '149', label: '2. Dự phòng giảm giá hàng tồn kho', sources: [NEG_C('2294')] },
  { code: '150', label: 'V. Tài sản ngắn hạn khác', sum: ['151', '152', '153', '154', '155'], bold: true },
  { code: '151', label: '1. Chi phí trả trước ngắn hạn', sources: [] },
  { code: '152', label: '2. Thuế GTGT được khấu trừ', sources: [D('133')] },
  { code: '153', label: '3. Thuế và các khoản khác phải thu Nhà nước', sources: [D('333')] },
  { code: '154', label: '4. Giao dịch mua bán lại trái phiếu Chính phủ', sources: [D('171')] },
  { code: '155', label: '5. Tài sản ngắn hạn khác', sources: [] },
  { code: '200', label: 'B. TÀI SẢN DÀI HẠN', sum: ['210', '220', '230', '240', '250', '260'], bold: true },
  { code: '210', label: 'I. Các khoản phải thu dài hạn', sum: ['211', '212', '213', '214', '215', '216', '219'], bold: true },
  { code: '211', label: '1. Phải thu dài hạn của khách hàng', sources: [] },
  { code: '212', label: '2. Trả trước cho người bán dài hạn', sources: [] },
  { code: '213', label: '3. Vốn kinh doanh ở đơn vị trực thuộc', sources: [D('1361')] },
  { code: '214', label: '4. Phải thu nội bộ dài hạn', sources: [] },
  { code: '215', label: '5. Phải thu về cho vay dài hạn', sources: [] },
  { code: '216', label: '6. Phải thu dài hạn khác', sources: [] },
  { code: '219', label: '7. Dự phòng phải thu dài hạn khó đòi', sources: [] },
  { code: '220', label: 'II. Tài sản cố định', sum: ['221', '224', '227'], bold: true },
  { code: '221', label: '1. Tài sản cố định hữu hình', sum: ['222', '223'] },
  { code: '222', label: '- Nguyên giá', sources: [D('211')] },
  { code: '223', label: '- Giá trị hao mòn lũy kế', sources: [{ ...NEG_C('2141'), exact: ['214'] }] },
  { code: '224', label: '2. Tài sản cố định thuê tài chính', sum: ['225', '226'] },
  { code: '225', label: '- Nguyên giá', sources: [D('212')] },
  { code: '226', label: '- Giá trị hao mòn lũy kế', sources: [NEG_C('2142')] },
  { code: '227', label: '3. Tài sản cố định vô hình', sum: ['228', '229'] },
  { code: '228', label: '- Nguyên giá', sources: [D('213')] },
  { code: '229', label: '- Giá trị hao mòn lũy kế', sources: [NEG_C('2143')] },
  { code: '230', label: 'III. Bất động sản đầu tư', sum: ['231', '232'], bold: true },
  { code: '231', label: '- Nguyên giá', sources: [D('217')] },
  { code: '232', label: '- Giá trị hao mòn lũy kế', sources: [NEG_C('2147')] },
  { code: '240', label: 'IV. Tài sản dở dang dài hạn', sum: ['241', '242'], bold: true },
  { code: '241', label: '1. Chi phí sản xuất, kinh doanh dở dang dài hạn', sources: [] },
  { code: '242', label: '2. Chi phí xây dựng cơ bản dở dang', sources: [D('241')] },
  { code: '250', label: 'V. Đầu tư tài chính dài hạn', sum: ['251', '252', '253', '254', '255'], bold: true },
  { code: '251', label: '1. Đầu tư vào công ty con', sources: [D('221')] },
  { code: '252', label: '2. Đầu tư vào công ty liên doanh, liên kết', sources: [D('222')] },
  { code: '253', label: '3. Đầu tư góp vốn vào đơn vị khác', sources: [D('2281')] },
  { code: '254', label: '4. Dự phòng đầu tư tài chính dài hạn', sources: [NEG_C('2292')] },
  { code: '255', label: '5. Đầu tư nắm giữ đến ngày đáo hạn', sources: [] },
  { code: '260', label: 'VI. Tài sản dài hạn khác', sum: ['261', '262', '263', '268'], bold: true },
  { code: '261', label: '1. Chi phí trả trước dài hạn', sources: [D('242')] },
  { code: '262', label: '2. Tài sản thuế thu nhập hoãn lại', sources: [D('243')] },
  { code: '263', label: '3. Thiết bị, vật tư, phụ tùng thay thế dài hạn', sources: [] },
  { code: '268', label: '4. Tài sản dài hạn khác', sources: [D('2288')] },
  { code: '270', label: 'TỔNG CỘNG TÀI SẢN (270 = 100 + 200)', sum: ['100', '200'], bold: true },
  { code: '300', label: 'C. NỢ PHẢI TRẢ', sum: ['310', '330'], bold: true },
  { code: '310', label: 'I. Nợ ngắn hạn', sum: ['311', '312', '313', '314', '315', '316', '317', '318', '319', '320', '321', '322', '323', '324'], bold: true },
  { code: '311', label: '1. Phải trả người bán ngắn hạn', sources: [C('331')] },
  { code: '312', label: '2. Người mua trả tiền trước ngắn hạn', sources: [C('131')] },
  { code: '313', label: '3. Thuế và các khoản phải nộp Nhà nước', sources: [C('333')] },
  { code: '314', label: '4. Phải trả người lao động', sources: [C('334')] },
  { code: '315', label: '5. Chi phí phải trả ngắn hạn', sources: [C('335')] },
  { code: '316', label: '6. Phải trả nội bộ ngắn hạn', sources: [{ ...C('3362', '3363', '3368'), exact: ['336'] }] },
  { code: '317', label: '7. Phải trả theo tiến độ kế hoạch hợp đồng xây dựng', sources: [C('337')] },
  { code: '318', label: '8. Doanh thu chưa thực hiện ngắn hạn', sources: [C('3387')] },
  {
    code: '319',
    label: '9. Phải trả ngắn hạn khác',
    sources: [{ side: 'C', prefixes: ['338', '138', '141', '344'], exclude: ['3387'] }]
  },
  // Trái phiếu thường lấy số thuần: mệnh giá trừ chiết khấu cộng phụ trội.
  { code: '320', label: '10. Vay và nợ thuê tài chính ngắn hạn', sources: [{ side: 'C', prefixes: ['341', '343'], exclude: ['3432'] }] },
  { code: '321', label: '11. Dự phòng phải trả ngắn hạn', sources: [C('352')] },
  { code: '322', label: '12. Quỹ khen thưởng, phúc lợi', sources: [C('353')] },
  { code: '323', label: '13. Quỹ bình ổn giá', sources: [C('357')] },
  { code: '324', label: '14. Giao dịch mua bán lại trái phiếu Chính phủ', sources: [C('171')] },
  { code: '330', label: 'II. Nợ dài hạn', sum: ['331', '332', '333', '334', '335', '336', '337', '338', '339', '340', '341', '342', '343'], bold: true },
  { code: '331', label: '1. Phải trả người bán dài hạn', sources: [] },
  { code: '332', label: '2. Người mua trả tiền trước dài hạn', sources: [] },
  { code: '333', label: '3. Chi phí phải trả dài hạn', sources: [] },
  { code: '334', label: '4. Phải trả nội bộ về vốn kinh doanh', sources: [C('3361')] },
  { code: '335', label: '5. Phải trả nội bộ dài hạn', sources: [] },
  { code: '336', label: '6. Doanh thu chưa thực hiện dài hạn', sources: [] },
  { code: '337', label: '7. Phải trả dài hạn khác', sources: [] },
  { code: '338', label: '8. Vay và nợ thuê tài chính dài hạn', sources: [] },
  { code: '339', label: '9. Trái phiếu chuyển đổi', sources: [C('3432')] },
  { code: '340', label: '10. Cổ phiếu ưu đãi', sources: [] },
  { code: '341', label: '11. Thuế thu nhập hoãn lại phải trả', sources: [C('347')] },
  { code: '342', label: '12. Dự phòng phải trả dài hạn', sources: [] },
  { code: '343', label: '13. Quỹ phát triển khoa học và công nghệ', sources: [C('356')] },
  { code: '400', label: 'D. VỐN CHỦ SỞ HỮU', sum: ['410', '430'], bold: true },
  { code: '410', label: 'I. Vốn chủ sở hữu', sum: ['411', '412', '413', '414', '415', '416', '417', '418', '419', '420', '421', '422'], bold: true },
  { code: '411', label: '1. Vốn góp của chủ sở hữu', sources: [NC(['411'], ['4112', '4113', '4118'])] },
  { code: '412', label: '2. Thặng dư vốn cổ phần', sources: [NC(['4112'])] },
  { code: '413', label: '3. Quyền chọn chuyển đổi trái phiếu', sources: [NC(['4113'])] },
  { code: '414', label: '4. Vốn khác của chủ sở hữu', sources: [NC(['4118'])] },
  { code: '415', label: '5. Cổ phiếu quỹ', sources: [{ side: '-D', prefixes: ['419'] }] },
  { code: '416', label: '6. Chênh lệch đánh giá lại tài sản', sources: [NC(['412'])] },
  { code: '417', label: '7. Chênh lệch tỷ giá hối đoái', sources: [NC(['413'])] },
  { code: '418', label: '8. Quỹ đầu tư phát triển', sources: [NC(['414'])] },
  { code: '419', label: '9. Quỹ hỗ trợ sắp xếp doanh nghiệp', sources: [NC(['417'])] },
  { code: '420', label: '10. Quỹ khác thuộc vốn chủ sở hữu', sources: [NC(['418'])] },
  { code: '421', label: '11. Lợi nhuận sau thuế chưa phân phối', sum: ['421a', '421b'] },
  { code: '421a', label: '- LNST chưa phân phối lũy kế đến cuối kỳ trước', sources: [NC(['421'], ['4212'])] },
  { code: '421b', label: '- LNST chưa phân phối kỳ này', sources: [NC(['4212'])], provisionalResult: true },
  { code: '422', label: '12. Nguồn vốn đầu tư XDCB', sources: [NC(['441'])] },
  { code: '430', label: 'II. Nguồn kinh phí và quỹ khác', sum: ['431', '432'], bold: true },
  { code: '431', label: '1. Nguồn kinh phí', sources: [NC(['461']), { side: '-D', prefixes: ['161'] }] },
  { code: '432', label: '2. Nguồn kinh phí đã hình thành TSCĐ', sources: [NC(['466'])] },
  { code: '440', label: 'TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)', sum: ['300', '400'], bold: true }
];

/** Nhóm TK kết quả (đầu 5–9): cuối kỳ phải kết chuyển hết về 911 → 421. */
export const RESULT_CLASS_DIGITS: readonly string[] = ['5', '6', '7', '8', '9'];

/** Chi phí sản xuất: kết chuyển về 154 khi tính giá thành, không kết chuyển thẳng về 911. */
export const PRODUCTION_PREFIXES: readonly string[] = ['621', '622', '623', '627'];

/** Mã chỉ tiêu khác nhau giữa hai chế độ kế toán. */
export interface StatementCodes {
  totalAssets: string;
  /** Lợi nhuận lũy kế đến cuối kỳ trước / kỳ này. */
  retainedPrior: string;
  retainedCurrent: string;
  prepaidShort: string;
  prepaidLong: string;
  loanShort: string;
  loanLong: string;
  /** B02: chi phí tài chính và phần lãi vay trong đó. */
  financeCost: string;
  interest: string;
}

export type StatementLabels = ReadonlyArray<readonly [string, string, boolean]>;

export interface ReportConfig {
  regime: Regime;
  b01Title: string;
  b01: readonly StatementItem[];
  b02: StatementLabels;
  b03: StatementLabels;
  codes: StatementCodes;
  /** Thông tư 99, mã 21 của B02: TK con ghi doanh thu và giá vốn bán, thanh lý bất động sản đầu tư. Trống: mã 21 bằng 0. */
  propertySale: { revenue: readonly string[]; cost: readonly string[] };
  /** Năm tài chính bắt đầu tháng mấy (cột "Số đầu năm" của B01, "Lũy kế" của B02/B03). */
  fiscalYearStartMonth: number;
  cashFlow: CashFlowConfig;
  /** Tài khoản chi phí lãi vay (tách mã 23 của B02). Trống: không tách được. */
  interestExpensePrefixes: readonly string[];
}

export interface StatementRow {
  code: string;
  label: string;
  bold: boolean;
  current: number;
  compare: number;
}

/** TK có số dư hai bên theo từng TK cấp 2 (từng loại thuế, từng khoản phải thu, phải trả): không bù trừ giữa các TK cấp 2. */
const SPLIT_BY_LEVEL_2: readonly string[] = ['333', '334', '136', '336', '138', '338'];

/**
 * Nhóm các mã của cùng một tài khoản: số dư đầu kỳ ghi ở 152 mà xuất ở 1521, đầu kỳ ghi 3331 mà nộp ở 33311
 * thì phải bù nhau trước khi xét dư Nợ hay dư Có.
 */
function accountGroup(code: string, prefix: string): string {
  const length = SPLIT_BY_LEVEL_2.includes(code.slice(0, 3)) ? Math.max(4, prefix.length) : prefix.length;
  return code.slice(0, length);
}

/**
 * Phần ghi thẳng vào TK cấp 1 (333, 338…) chưa rõ TK cấp 2: bù với TK con ngược dấu của cùng đối tượng,
 * hoặc TK con không theo dõi đối tượng (3383…). Không bù với 3387 vì doanh thu chưa thực hiện có chỉ tiêu riêng.
 */
function offsetParent(groups: Map<string, Map<string, number>>) {
  for (const head of SPLIT_BY_LEVEL_2) {
    const parent = groups.get(head);
    if (!parent) continue;
    const children = [...groups].filter(([key]) => key !== head && key.startsWith(head) && !key.startsWith('3387')).sort(([a], [b]) => a.localeCompare(b));
    // Cùng tên đối tượng bù trước, phần không ghi tên bù sau; xếp theo mã để kết quả không phụ thuộc thứ tự ghi sổ.
    for (const named of [true, false]) {
      for (const [, group] of children) {
        for (const partner of [...group.keys()].filter((name) => Boolean(name) === named).sort()) {
          for (const from of named ? [partner] : [...parent.keys()].sort()) {
            const value = group.get(partner) || 0;
            const rest = parent.get(from) || 0;
            if (rest * value >= 0) continue;
            const moved = Math.sign(rest) * Math.min(Math.abs(rest), Math.abs(value));
            parent.set(from, rest - moved);
            group.set(partner, value + moved);
          }
        }
      }
    }
  }
}

function matchedPrefix(code: string, source: LineSource): string {
  if (source.exact?.includes(code)) return code;
  if (source.exclude?.some((p) => code.startsWith(p))) return '';
  return source.prefixes.filter((p) => code.startsWith(p)).sort((a, b) => b.length - a.length)[0] || '';
}

function sideValue(leaves: Iterable<NodeTotals>, source: LineSource): number {
  const groups = new Map<string, Map<string, number>>();
  for (const n of leaves) {
    const prefix = matchedPrefix(n.code, source);
    if (!prefix) continue;
    const key = accountGroup(n.code, prefix);
    const group = groups.get(key) || new Map<string, number>();
    groups.set(key, group);
    // Phần số dư không gắn đối tượng nằm trong khóa ''.
    const parts = n.partnerClosing && n.partnerClosing.size ? n.partnerClosing : new Map([['', n.closing]]);
    for (const [partner, value] of parts) group.set(partner, (group.get(partner) || 0) + value);
  }
  offsetParent(groups);
  let debit = 0;
  let credit = 0;
  for (const group of groups.values()) {
    for (const value of group.values()) {
      if (value > 0) debit += value;
      else credit -= value;
    }
  }
  switch (source.side) {
    case 'D':
      return debit;
    case 'C':
      return credit;
    case 'NC':
      return credit - debit;
    case 'ND':
      return debit - credit;
    case '-C':
      return -credit || 0;
    case '-D':
      return -debit || 0;
  }
}

/** Lãi (+) / lỗ (−) còn nằm trên các TK đầu 5–9 chưa kết chuyển, tính đến cuối kỳ. Không gồm chi phí sản xuất. */
export function unclosedResult(balances: Balances): number {
  let net = 0;
  for (const n of balances.leaves.values()) {
    if (PRODUCTION_PREFIXES.some((p) => n.code.startsWith(p))) continue;
    if (RESULT_CLASS_DIGITS.includes(n.code.charAt(0))) net += n.closing;
  }
  return -net || 0;
}

function evaluate(items: readonly StatementItem[], leaf: (item: StatementItem) => number): Map<string, number> {
  const values = new Map<string, number>();
  const byCode = new Map(items.map((item) => [item.code, item]));
  const calc = (code: string, depth = 0): number => {
    if (values.has(code)) return values.get(code)!;
    const item = byCode.get(code);
    if (!item || depth > 20) return 0;
    let value = 0;
    if (item.sum) {
      for (const part of item.sum) value += part.startsWith('-') ? -calc(part.slice(1), depth + 1) : calc(part, depth + 1);
    } else value = leaf(item);
    values.set(code, value);
    return value;
  };
  for (const item of items) calc(item.code);
  return values;
}

export interface BalanceSheet {
  rows: StatementRow[];
  /** Lãi lỗ tạm tính đưa vào 421b (cuối kỳ / đầu năm). */
  provisional: { current: number; compare: number };
  /** Chi phí sản xuất (621, 622, 623, 627) chưa kết chuyển, tạm đưa vào mã 141. */
  production: { current: number; compare: number };
  difference: { current: number; compare: number };
  unmapped: Array<{ code: string; balance: number }>;
  /** TK có phần số dư ngược tính chất, không lên chỉ tiêu nào (ví dụ 152 dư Có). `balance` có dấu: âm là dư Có. */
  reversed: Array<{ code: string; balance: number }>;
}

function balanceValues(balances: Balances, items: readonly StatementItem[], provisional: number, production: number): Map<string, number> {
  return evaluate(items, (item) => {
    let value = 0;
    for (const source of item.sources || []) value += sideValue(balances.leaves.values(), source);
    if (item.provisionalResult) value += provisional;
    if (item.provisionalWip) value += production;
    return value;
  });
}

/** Số dư cuối kỳ không lên chỉ tiêu nào của B01: TK chưa có chỉ tiêu, hoặc dư ngược tính chất. */
function uncovered(balances: Balances, items: readonly StatementItem[]): Pick<BalanceSheet, 'unmapped' | 'reversed'> {
  const sources = items.filter((item) => !item.memo).flatMap((item) => (item.sources || []).map((source) => ({ source, sign: Number(item.code.charAt(0)) <= 2 ? 1 : -1 })));
  const groups = new Map<string, { mapped: boolean; leaves: NodeTotals[] }>();
  for (const n of balances.leaves.values()) {
    if (RESULT_CLASS_DIGITS.includes(n.code.charAt(0))) continue;
    const prefix = sources.map(({ source }) => matchedPrefix(n.code, source)).sort((a, b) => b.length - a.length)[0] || '';
    const head = n.code.slice(0, 3);
    const key = !prefix ? n.code : SPLIT_BY_LEVEL_2.includes(head) ? head : accountGroup(n.code, prefix);
    const group = groups.get(key) || { mapped: Boolean(prefix), leaves: [] };
    group.leaves.push(n);
    groups.set(key, group);
  }
  const unmapped: BalanceSheet['unmapped'] = [];
  const reversed: BalanceSheet['reversed'] = [];
  for (const [code, group] of groups) {
    const shown = sources.reduce((sum, { source, sign }) => sum + sign * sideValue(group.leaves, source), 0);
    const missing = group.leaves.reduce((sum, n) => sum + n.closing, 0) - shown;
    if (missing) (group.mapped ? reversed : unmapped).push({ code, balance: missing });
  }
  return { unmapped, reversed };
}

/** B01-DN tại cuối kỳ và đầu năm tài chính. */
export function buildBalanceSheet(ledger: GeneralLedger, period: DateRange, config: ReportConfig = DEFAULT_REPORT_CONFIG): BalanceSheet {
  const yearStart = fiscalYearStart(period.to, config.fiscalYearStartMonth);
  const closing = computeBalances(ledger, period);
  const atYearStart = computeBalances(ledger, { from: yearStart, to: yearStart });
  // Số đầu năm = số dư trước ngày đầu năm = cột "opening" của kỳ một ngày tại ngày đầu năm.
  const openingAsClosing: Balances = {
    period: atYearStart.period,
    leaves: new Map(
      [...atYearStart.leaves].map(([code, n]) => [code, { ...n, closing: n.opening, partnerClosing: n.partnerOpening }])
    )
  };
  const provisional = { current: unclosedResult(closing), compare: unclosedResult(openingAsClosing) };
  const production = { current: netOf(closing, PRODUCTION_PREFIXES), compare: netOf(openingAsClosing, PRODUCTION_PREFIXES) };
  const current = balanceValues(closing, config.b01, provisional.current, production.current);
  const compare = balanceValues(openingAsClosing, config.b01, provisional.compare, production.compare);
  const rows = config.b01.map((item) => ({
    code: item.code,
    label: item.label,
    bold: Boolean(item.bold),
    current: current.get(item.code) || 0,
    compare: compare.get(item.code) || 0
  }));
  return {
    rows,
    provisional,
    production,
    difference: {
      current: (current.get(config.codes.totalAssets) || 0) - (current.get('440') || 0),
      compare: (compare.get(config.codes.totalAssets) || 0) - (compare.get('440') || 0)
    },
    ...uncovered(closing, config.b01)
  };
}

export function fiscalYearStart(isoDay: string, startMonth: number): string {
  const year = Number(isoDay.slice(0, 4));
  const month = Number(isoDay.slice(5, 7));
  const m = Math.min(12, Math.max(1, Math.round(startMonth) || 1));
  const startYear = month >= m ? year : year - 1;
  return `${startYear}-${String(m).padStart(2, '0')}-01`;
}

/** Ngày liền trước (YYYY-MM-DD). */
function dayBefore(iso: string): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * Cột so sánh của B02, B03. Báo cáo năm so với năm trước (mẫu B02-DN, B03-DN); báo cáo tháng, quý lấy lũy kế từ đầu năm.
 */
export function comparePeriod(period: DateRange, startMonth: number): { range: DateRange; label: string } {
  const start = fiscalYearStart(period.to, startMonth);
  const shift = (iso: string, years: number) => `${Number(iso.slice(0, 4)) + years}${iso.slice(4)}`;
  if (period.from === start && period.to === dayBefore(shift(start, 1))) {
    return { range: { from: shift(start, -1), to: dayBefore(start) }, label: 'Năm trước' };
  }
  return { range: { from: start, to: period.to }, label: 'Lũy kế từ đầu năm' };
}

// ---------------------------------------------------------------------------
// B02-DN
// ---------------------------------------------------------------------------

const CLOSE = ['911'];

export function buildIncomeValues(ledger: GeneralLedger, period: DateRange, config: ReportConfig = DEFAULT_REPORT_CONFIG): Map<string, number> {
  const t = (prefixes: string[], options: Parameters<typeof turnover>[3] = {}) => turnover(ledger, period, prefixes, options);
  const netCredit = (prefixes: string[]) => {
    const x = t(prefixes, { excludeContra: CLOSE });
    return x.credit - x.debit;
  };
  const netDebit = (prefixes: string[]) => {
    const x = t(prefixes, { excludeContra: CLOSE });
    return x.debit - x.credit;
  };
  const v = new Map<string, number>();
  // 01: phát sinh Có 511 (trừ kết chuyển 911). 02: Nợ 511 không qua 521 + 521 thuần (không tính 521 → 511 để khỏi trùng).
  const sales = t(['511'], { excludeContra: CLOSE });
  const directDeductions = t(['511'], { excludeContra: ['911', '521'] });
  const d521 = t(['521'], { excludeContra: ['911', '511'] });
  const tt99 = config.regime === 'TT99';
  // Bán, thanh lý bất động sản đầu tư trình bày số thuần ở mã 21 (Thông tư 99), không nằm trong 01, 02, 11.
  const property = tt99 ? t([...config.propertySale.revenue], { excludeContra: ['911', '521'] }) : { debit: 0, credit: 0 };
  const propertyCost = tt99 ? netDebit([...config.propertySale.cost]) : 0;
  v.set('01', sales.credit - property.credit);
  v.set('02', directDeductions.debit - property.debit + d521.debit - d521.credit);
  v.set('10', v.get('01')! - v.get('02')!);
  v.set('11', netDebit(['632']) - propertyCost);
  v.set('20', v.get('10')! - v.get('11')!);
  const financeIncome = netCredit(['515']);
  const financeCost = netDebit(['635']);
  const interest = config.interestExpensePrefixes.length ? netDebit([...config.interestExpensePrefixes]) : 0;
  v.set('25', netDebit(['641']));
  v.set('26', netDebit(['642']));
  if (tt99) {
    v.set('21', property.credit - property.debit - propertyCost);
    v.set('22', financeIncome);
    v.set('23', financeCost);
    v.set('24', interest);
    v.set('30', v.get('20')! + v.get('21')! + v.get('22')! - (v.get('23')! + v.get('25')! + v.get('26')!));
  } else {
    v.set('21', financeIncome);
    v.set('22', financeCost);
    v.set('23', interest);
    v.set('24', 0);
    v.set('30', v.get('20')! + v.get('21')! - v.get('22')! + v.get('24')! - v.get('25')! - v.get('26')!);
  }
  v.set('31', netCredit(['711']));
  v.set('32', netDebit(['811']));
  v.set('40', v.get('31')! - v.get('32')!);
  v.set('50', v.get('30')! + v.get('40')!);
  const tax = t(['821'], { excludeContra: CLOSE });
  const deferred = t(['8212'], { excludeContra: CLOSE });
  v.set('52', deferred.debit - deferred.credit);
  v.set('51', tax.debit - tax.credit - v.get('52')!);
  v.set('60', v.get('50')! - v.get('51')! - v.get('52')!);
  return v;
}

export const B02_LABELS: StatementLabels = [
  ['01', '1. Doanh thu bán hàng và cung cấp dịch vụ', false],
  ['02', '2. Các khoản giảm trừ doanh thu', false],
  ['10', '3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 - 02)', true],
  ['11', '4. Giá vốn hàng bán', false],
  ['20', '5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)', true],
  ['21', '6. Doanh thu hoạt động tài chính', false],
  ['22', '7. Chi phí tài chính', false],
  ['23', '- Trong đó: Chi phí lãi vay', false],
  ['24', '8. Phần lãi hoặc lỗ trong công ty liên doanh, liên kết', false],
  ['25', '9. Chi phí bán hàng', false],
  ['26', '10. Chi phí quản lý doanh nghiệp', false],
  ['30', '11. Lợi nhuận thuần từ hoạt động kinh doanh (30 = 20 + (21 - 22) + 24 - (25 + 26))', true],
  ['31', '12. Thu nhập khác', false],
  ['32', '13. Chi phí khác', false],
  ['40', '14. Lợi nhuận khác (40 = 31 - 32)', true],
  ['50', '15. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)', true],
  ['51', '16. Chi phí thuế TNDN hiện hành', false],
  ['52', '17. Chi phí thuế TNDN hoãn lại', false],
  ['60', '18. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51 - 52)', true]
];

export function buildIncomeStatement(ledger: GeneralLedger, period: DateRange, config: ReportConfig = DEFAULT_REPORT_CONFIG): StatementRow[] {
  const current = buildIncomeValues(ledger, period, config);
  const compare = buildIncomeValues(ledger, comparePeriod(period, config.fiscalYearStartMonth).range, config);
  return config.b02.map(([code, label, bold]) => ({ code, label, bold, current: current.get(code) || 0, compare: compare.get(code) || 0 }));
}

// ---------------------------------------------------------------------------
// B03-DN phương pháp trực tiếp
// ---------------------------------------------------------------------------

export interface CashFlowConfig {
  /** TK đối ứng khi tiền vào → mã chỉ tiêu. Khớp tiền tố dài nhất. */
  inflow: Readonly<Record<string, string>>;
  /** TK đối ứng khi tiền ra → mã chỉ tiêu. */
  outflow: Readonly<Record<string, string>>;
  /** Không khớp tiền tố nào. */
  defaultInflow: string;
  defaultOutflow: string;
}

export const DEFAULT_CASH_FLOW: CashFlowConfig = {
  inflow: {
    '511': '01', '131': '01', '3331': '01', '3387': '01', '121': '01',
    '515': '27',
    '1281': '24', '1282': '24', '1283': '24', '1288': '24',
    '221': '26', '222': '26', '228': '26',
    '411': '31',
    '341': '33', '3411': '33',
    '413': '61'
  },
  outflow: {
    '331': '02', '151': '02', '152': '02', '153': '02', '154': '02', '155': '02', '156': '02', '157': '02',
    '133': '02', '242': '02', '621': '02', '627': '02', '632': '02', '641': '02', '642': '02', '121': '02',
    '334': '03', '622': '03',
    '635': '04',
    '3334': '05',
    '211': '21', '212': '21', '213': '21', '217': '21', '241': '21',
    '1281': '23', '1282': '23', '1283': '23', '1288': '23',
    '221': '25', '222': '25', '228': '25',
    '411': '32', '419': '32',
    '341': '34', '3411': '34', '3412': '35',
    '421': '36', '332': '36',
    '413': '61'
  },
  defaultInflow: '06',
  defaultOutflow: '07'
};

export const B03_LABELS: StatementLabels = [
  ['I', 'I. Lưu chuyển tiền từ hoạt động kinh doanh', true],
  ['01', '1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác', false],
  ['02', '2. Tiền chi trả cho người cung cấp hàng hóa và dịch vụ', false],
  ['03', '3. Tiền chi trả cho người lao động', false],
  ['04', '4. Tiền lãi vay đã trả', false],
  ['05', '5. Thuế thu nhập doanh nghiệp đã nộp', false],
  ['06', '6. Tiền thu khác từ hoạt động kinh doanh', false],
  ['07', '7. Tiền chi khác cho hoạt động kinh doanh', false],
  ['20', 'Lưu chuyển tiền thuần từ hoạt động kinh doanh', true],
  ['II', 'II. Lưu chuyển tiền từ hoạt động đầu tư', true],
  ['21', '1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác', false],
  ['22', '2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác', false],
  ['23', '3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác', false],
  ['24', '4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác', false],
  ['25', '5. Tiền chi đầu tư góp vốn vào đơn vị khác', false],
  ['26', '6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác', false],
  ['27', '7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia', false],
  ['30', 'Lưu chuyển tiền thuần từ hoạt động đầu tư', true],
  ['III', 'III. Lưu chuyển tiền từ hoạt động tài chính', true],
  ['31', '1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu', false],
  ['32', '2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu', false],
  ['33', '3. Tiền thu từ đi vay', false],
  ['34', '4. Tiền trả nợ gốc vay', false],
  ['35', '5. Tiền trả nợ gốc thuê tài chính', false],
  ['36', '6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu', false],
  ['40', 'Lưu chuyển tiền thuần từ hoạt động tài chính', true],
  ['50', 'Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)', true],
  ['60', 'Tiền và tương đương tiền đầu kỳ', true],
  ['61', 'Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ', false],
  ['70', 'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)', true]
];

function longestMatch(map: Readonly<Record<string, string>>, code: string): string | null {
  let best: string | null = null;
  let bestLen = 0;
  for (const prefix of Object.keys(map)) {
    if (code.startsWith(prefix) && prefix.length > bestLen) {
      best = map[prefix];
      bestLen = prefix.length;
    }
  }
  return best;
}

export interface CashFlowResult {
  values: Map<string, number>;
  /** Dòng tiền không khớp quy tắc nào, đã đưa vào mã 06 / 07. */
  unclassified: JournalLine[];
  /** Tiền trả nhà cung cấp có bán TSCĐ nhưng chưa chắc trả cho khoản nào: còn để ở mã 02. */
  supplierDoubts: SupplierPaymentDoubt[];
  /** Tiền cuối kỳ theo B03 khác số dư TK tiền cuối kỳ. */
  difference: number;
}

export function buildCashFlowValues(ledger: GeneralLedger, period: DateRange, config: CashFlowConfig = DEFAULT_CASH_FLOW): CashFlowResult {
  const values = new Map<string, number>();
  const add = (code: string, amount: number) => values.set(code, (values.get(code) || 0) + amount);
  const unclassified: JournalLine[] = [];
  const start = ledger.opening?.date || '';
  const suppliers = splitSupplierPayments(ledger, period);
  for (const line of ledger.lines) {
    if (line.date < period.from || line.date > period.to) continue;
    if (start && line.date < start) continue;
    const debitCash = isCashAccount(line.debitAccount);
    const creditCash = isCashAccount(line.creditAccount);
    if (debitCash === creditCash) continue;
    if (debitCash) {
      const code = longestMatch(config.inflow, line.creditAccount);
      if (!code) unclassified.push(line);
      add(code || config.defaultInflow, line.amount);
    } else {
      const code = longestMatch(config.outflow, line.debitAccount);
      if (!code) unclassified.push(line);
      // Phần trả tiền mua TSCĐ đi qua 331 là tiền chi đầu tư, không phải trả nhà cung cấp hàng hóa.
      const capital = suppliers.capital.get(line) || 0;
      if (capital) add('21', -capital);
      if (line.amount - capital) add(code || config.defaultOutflow, -(line.amount - capital));
    }
  }
  const v = (code: string) => values.get(code) || 0;
  values.set('20', ['01', '02', '03', '04', '05', '06', '07'].reduce((s, c) => s + v(c), 0));
  values.set('30', ['21', '22', '23', '24', '25', '26', '27'].reduce((s, c) => s + v(c), 0));
  values.set('40', ['31', '32', '33', '34', '35', '36'].reduce((s, c) => s + v(c), 0));
  values.set('50', v('20') + v('30') + v('40'));
  const balances = computeBalances(ledger, period);
  const cash = ['111', '112', '113'];
  values.set('60', netOf(balances, cash, 'opening'));
  values.set('70', v('50') + v('60') + v('61'));
  return { values, unclassified, supplierDoubts: suppliers.doubts, difference: v('70') - netOf(balances, cash, 'closing') };
}

export function buildCashFlowStatement(
  ledger: GeneralLedger,
  period: DateRange,
  config: ReportConfig = DEFAULT_REPORT_CONFIG
): { rows: StatementRow[]; current: CashFlowResult } {
  const current = buildCashFlowValues(ledger, period, config.cashFlow);
  const compare = buildCashFlowValues(ledger, comparePeriod(period, config.fiscalYearStartMonth).range, config.cashFlow);
  const rows = config.b03.map(([code, label, bold]) => ({
    code: /^[IV]+$/.test(code) ? '' : code,
    label,
    bold,
    current: current.values.get(code) || 0,
    compare: compare.values.get(code) || 0
  }));
  return { rows, current };
}

/** Mẫu theo Thông tư 200. Báo cáo cho người dùng lấy cấu hình từ `reportConfigFor` (reportSetup.ts). */
export const DEFAULT_REPORT_CONFIG: ReportConfig = {
  regime: 'TT200',
  b01Title: 'BẢNG CÂN ĐỐI KẾ TOÁN',
  b01: B01_ITEMS,
  b02: B02_LABELS,
  b03: B03_LABELS,
  codes: {
    totalAssets: '270',
    retainedPrior: '421a',
    retainedCurrent: '421b',
    prepaidShort: '151',
    prepaidLong: '261',
    loanShort: '320',
    loanLong: '338',
    financeCost: '22',
    interest: '23'
  },
  propertySale: { revenue: [], cost: [] },
  fiscalYearStartMonth: 1,
  cashFlow: DEFAULT_CASH_FLOW,
  interestExpensePrefixes: []
};

// ---------------------------------------------------------------------------
// Kết chuyển cuối kỳ (911 → 421)
// ---------------------------------------------------------------------------

export const CLOSING_PURPOSE = 'CLOSING_911';

/**
 * Bút toán kết chuyển cuối kỳ từ số dư cuối kỳ của TK đầu 5–8:
 *   521 → 511; doanh thu, thu nhập (Nợ 5xx, 7xx / Có 911); chi phí (Nợ 911 / Có 6xx, 8xx); lãi Nợ 911 / Có 4212, lỗ ngược lại.
 * Các TK chi phí sản xuất 621, 622, 623, 627 không kết chuyển ở đây (kết chuyển về 154 khi tính giá thành).
 */
export function buildClosingLines(ledger: GeneralLedger, period: DateRange, retainedAccount = '4212'): {
  lines: StoredJournalLine[];
  result: number;
  skippedProduction: Array<{ code: string; balance: number }>;
} {
  const balances = computeBalances(ledger, period);
  const lines: StoredJournalLine[] = [];
  const skippedProduction: Array<{ code: string; balance: number }> = [];
  const leaves = [...balances.leaves.values()].sort((a, b) => a.code.localeCompare(b.code));
  const balance = new Map(leaves.map((n) => [n.code, n.closing]));
  // 521 → 511 trước (TT200): ghi vào TK 511 chi tiết có dư Có lớn nhất.
  const revenueLeaf =
    leaves.filter((n) => n.code.startsWith('511')).sort((a, b) => a.closing - b.closing)[0]?.code || '511';
  for (const n of leaves) {
    if (!n.code.startsWith('521') || !(n.closing > 0)) continue;
    lines.push({ debitAccount: revenueLeaf, creditAccount: n.code, amount: n.closing, note: `Kết chuyển giảm trừ doanh thu ${n.code}` });
    balance.set(revenueLeaf, (balance.get(revenueLeaf) || 0) + n.closing);
    balance.set(n.code, 0);
  }
  let result = 0;
  const codes = [...balance.keys()].sort((a, b) => a.localeCompare(b));
  for (const code of codes) {
    if (!['5', '6', '7', '8'].includes(code.charAt(0))) continue;
    const value = balance.get(code) || 0;
    if (PRODUCTION_PREFIXES.some((p) => code.startsWith(p))) {
      if (value) skippedProduction.push({ code, balance: value });
      continue;
    }
    if (!value) continue;
    if (value < 0) lines.push({ debitAccount: code, creditAccount: '911', amount: -value, note: `Kết chuyển ${code}` });
    else lines.push({ debitAccount: '911', creditAccount: code, amount: value, note: `Kết chuyển ${code}` });
    result -= value;
  }
  const existing911 = balances.leaves.get('911')?.closing || 0;
  result -= existing911;
  if (result > 0) lines.push({ debitAccount: '911', creditAccount: retainedAccount, amount: result, note: 'Kết chuyển lãi' });
  else if (result < 0) lines.push({ debitAccount: retainedAccount, creditAccount: '911', amount: -result, note: 'Kết chuyển lỗ' });
  return { lines, result, skippedProduction };
}

/** Nhắc kiểm tra riêng cho báo cáo. */
export function reportIssues(
  sheet: BalanceSheet,
  income: StatementRow[],
  cash: CashFlowResult,
  config: ReportConfig = DEFAULT_REPORT_CONFIG
): LedgerIssue[] {
  const issues: LedgerIssue[] = [];
  const fmt = (n: number) => n.toLocaleString('vi-VN');
  if (sheet.difference.current) {
    issues.push({ level: 'error', code: 'B01_DIFF', message: `Tổng tài sản lệch tổng nguồn vốn ${fmt(sheet.difference.current)} đ. ${
        sheet.reversed.length || sheet.unmapped.length ? 'Xem các tài khoản nêu ngay dưới đây.' : 'Kiểm tra số dư đầu kỳ.'
      }`, amount: sheet.difference.current });
  }
  if (sheet.provisional.current) {
    issues.push({
      level: 'warning',
      code: 'NOT_CLOSED',
      message: `Chưa kết chuyển cuối kỳ: ${fmt(sheet.provisional.current)} đ lãi lỗ tạm tính đã đưa vào mã ${config.codes.retainedCurrent}.`,
      amount: sheet.provisional.current
    });
  }
  for (const item of sheet.unmapped) {
    issues.push({
      level: 'error',
      code: 'UNMAPPED',
      message: `TK ${item.code} có số dư ${fmt(item.balance)} đ nhưng chưa thuộc chỉ tiêu nào của B01. ${
        config.regime === 'TT99' && (TT99_DROPPED.has(item.code) || TT99_DROPPED.has(item.code.slice(0, 3)))
          ? 'Thông tư 99 đã bỏ tài khoản này, cần chuyển số dư sang tài khoản khác.'
          : 'Nếu đang ghi vào tài khoản tổng hợp thì chuyển sang tài khoản chi tiết của nó.'
      }`,
      amount: item.balance
    });
  }
  for (const item of sheet.reversed) {
    const credit = item.balance < 0;
    issues.push({
      level: 'error',
      code: 'REVERSED',
      message: `TK ${item.code} dư ${credit ? 'Có' : 'Nợ'} ${fmt(Math.abs(item.balance))} đ, ngược tính chất nên không lên B01. Kiểm tra chứng từ còn thiếu (ví dụ nhập kho, nhận tiền vay chưa ghi sổ) hoặc ghi ngược bên.`,
      amount: item.balance
    });
  }
  if (sheet.production.current) {
    issues.push({
      level: 'warning',
      code: 'PRODUCTION_OPEN',
      message: `Chi phí sản xuất (TK 621, 622, 623, 627) còn ${fmt(sheet.production.current)} đ chưa kết chuyển sang 154, tạm trình bày ở hàng tồn kho mã 141. Vào màn Giá thành (TK 154) để kết chuyển.`,
      amount: sheet.production.current
    });
  }
  if (cash.supplierDoubts.length) {
    const total = cash.supplierDoubts.reduce((sum, item) => sum + item.amount, 0);
    issues.push({
      level: 'warning',
      code: 'CF_SUPPLIER',
      message: `Trả ${fmt(total)} đ cho nhà cung cấp có bán tài sản cố định (${cash.supplierDoubts
        .slice(0, 5)
        .map((item) => item.partner || 'không ghi tên')
        .join(', ')}) đang để ở mã 02 của B03 vì không chắc trả cho khoản nào. Phần trả tiền mua tài sản cố định phải ở mã 21: ghi nợ mua tài sản bằng một đối tượng riêng thì phần mềm tự xếp đúng.`,
      amount: total
    });
  }
  if (cash.unclassified.length) {
    issues.push({
      level: 'info',
      code: 'CF_DEFAULT',
      message: `${cash.unclassified.length} dòng tiền chưa có quy tắc phân loại, đã đưa vào mã 06 / 07.`,
      count: cash.unclassified.length
    });
  }
  if (cash.difference) {
    issues.push({ level: 'error', code: 'B03_DIFF', message: `Tiền cuối kỳ trên B03 lệch số dư TK tiền ${fmt(cash.difference)} đ.` });
  }
  const revenue = income.find((r) => r.code === '01');
  if (revenue && !revenue.current) {
    issues.push({
      level: 'info',
      code: 'NO_REVENUE',
      message: 'Kỳ này chưa có bút toán ghi nhận doanh thu (Có 511). Phiếu thu chỉ giảm công nợ 131, chưa phải doanh thu.'
    });
  }
  return issues;
}

export function accountName(code: string): string {
  return chartAccount(code)?.name || '';
}
