/**
 * Chọn mẫu báo cáo theo năm tài chính và tách chỉ tiêu theo tài khoản con do pháp nhân tự mở.
 *
 * Tài khoản con được nhận theo TÊN trong Hệ thống tài khoản, không suy từ số liệu:
 *  - 242 có chữ "ngắn hạn": chi phí chờ phân bổ ngắn hạn. 341, 3431 có chữ "dài hạn": vay, trái phiếu dài hạn.
 *  - 635 có chữ "lãi vay" hoặc "đi vay": phần lãi vay của B02, mã 04 của B03.
 *  - 711, 811 có chữ "thanh lý" hoặc "nhượng bán": mã 22 của B03.
 *  - 511, 632 có chữ "bán" hoặc "thanh lý" bất động sản đầu tư: mã 21 của B02 theo Thông tư 99.
 */
import { foldAccountText } from './chartCatalogue';
import { DEFAULT_REPORT_CONFIG, fiscalYearStart, D, type ReportConfig, type StatementItem } from './financialStatements';
import { netOf, computeBalances, type GeneralLedger, type LedgerIssue } from './generalLedger';
import { regimeOfDay } from './regime';
import { TT99_REPORT_CONFIG } from './statementsTt99';
import type { ChartAccount, DateRange } from './types';

type Term = 'short' | 'long' | '';

/** Các TK con của `parent` có tên khớp, bỏ mã đã nằm dưới một mã khớp khác. */
function childrenNamed(chart: readonly ChartAccount[], parent: string, match: (name: string) => boolean): string[] {
  const codes = chart
    .filter((a) => a.code.startsWith(parent) && a.code.length > parent.length && match(foldAccountText(a.name)))
    .map((a) => a.code);
  return codes.filter((code) => !codes.some((other) => other !== code && code.startsWith(other)));
}

/** "Vay dài hạn đến hạn trả" là nợ ngắn hạn. Tên có cả hai chữ thì không kết luận. */
function termOf(name: string): Term {
  const long = name.includes('dai han');
  const short = name.includes('ngan han');
  if (long && /den han/.test(name)) return 'short';
  return long === short ? '' : long ? 'long' : 'short';
}

interface TermSplit {
  codes: string[];
  /** Mã nằm dưới `codes` nhưng tên ghi kỳ hạn ngược lại. */
  opposite: string[];
  /** Mã nằm dưới `opposite` mà tên lại ghi đúng kỳ hạn của `codes`. */
  nested: string[];
}

/** TK con thuộc kỳ hạn `term`. Mã không ghi kỳ hạn thì theo mã cha gần nhất có ghi. */
function splitTerm(chart: readonly ChartAccount[], parent: string, term: Term): TermSplit {
  const codes = childrenNamed(chart, parent, (name) => termOf(name) === term);
  const own = (code: string): Term => {
    const named = chart
      .filter((b) => code.startsWith(b.code) && b.code.length > parent.length && termOf(foldAccountText(b.name)))
      .sort((x, y) => y.code.length - x.code.length)[0];
    return named ? termOf(foldAccountText(named.name)) : '';
  };
  const under = chart.map((a) => a.code).filter((code) => codes.some((top) => code.startsWith(top)));
  const opposite = under.filter((code) => own(code) !== term);
  const nested = under.filter((code) => own(code) === term && opposite.some((other) => code.startsWith(other)));
  return { codes, opposite, nested };
}

/** Chuyển phần TK con sang chỉ tiêu kia. `target` nhận các mã con, `main` bỏ các mã đó. */
function moveTerm(
  items: readonly StatementItem[],
  split: TermSplit,
  main: string,
  target: string,
  side: 'D' | 'C'
): readonly StatementItem[] {
  if (!split.codes.length) return items;
  return items.map((item) => {
    if (item.code === target) return { ...item, sources: [...(item.sources || []), { ...D(...split.codes), side, exclude: split.opposite, exact: split.nested }] };
    if (item.code !== main) return item;
    return {
      ...item,
      sources: (item.sources || []).map((source) => ({
        ...source,
        exclude: [...(source.exclude || []), ...split.codes],
        exact: [...(source.exact || []), ...split.opposite]
      }))
    };
  });
}

export interface ReportSetup {
  config: ReportConfig;
  prepaidShort: string[];
  loanLong: string[];
  disposal: string[];
}

/** Mẫu báo cáo của kỳ. Cả cột kỳ này lẫn cột so sánh đều theo chế độ của năm tài chính đang báo cáo. */
export function reportConfigFor(period: DateRange, chart: readonly ChartAccount[], base?: ReportConfig): ReportSetup {
  const start = fiscalYearStart(period.to, base?.fiscalYearStartMonth ?? DEFAULT_REPORT_CONFIG.fiscalYearStartMonth);
  const config = base || (regimeOfDay(start) === 'TT99' ? TT99_REPORT_CONFIG : DEFAULT_REPORT_CONFIG);
  const prepaid = splitTerm(chart, '242', 'short');
  // Trái phiếu thường (343, trừ trái phiếu chuyển đổi 3432) cùng chỉ tiêu với vay, tách kỳ hạn cùng cách.
  const [borrowed, bonds] = [splitTerm(chart, '341', 'long'), splitTerm(chart.filter((a) => !a.code.startsWith('3432')), '343', 'long')];
  const loan: TermSplit = {
    codes: [...borrowed.codes, ...bonds.codes],
    opposite: [...borrowed.opposite, ...bonds.opposite],
    nested: [...borrowed.nested, ...bonds.nested]
  };
  const interest = config.interestExpensePrefixes.length
    ? [...config.interestExpensePrefixes]
    : childrenNamed(chart, '635', (name) => /lai (tien )?vay|di vay/.test(name));
  const disposal = (parent: string) => childrenNamed(chart, parent, (name) => /\b(thanh ly|nhuong ban)\b/.test(name));
  const property = (parent: string) => childrenNamed(chart, parent, (name) => /\b(ban|thanh ly)\b.*\bbat dong san dau tu\b/.test(name));
  const inflow = { ...config.cashFlow.inflow, ...Object.fromEntries(disposal('711').map((code) => [code, '22'])) };
  const outflow = {
    ...config.cashFlow.outflow,
    ...(interest.length ? { '635': '07', ...Object.fromEntries(interest.map((code) => [code, '04'])) } : {}),
    ...Object.fromEntries(disposal('811').map((code) => [code, '22']))
  };
  const { codes } = config;
  return {
    config: {
      ...config,
      b01: moveTerm(moveTerm(config.b01, prepaid, codes.prepaidLong, codes.prepaidShort, 'D'), loan, codes.loanShort, codes.loanLong, 'C'),
      interestExpensePrefixes: interest,
      propertySale: { revenue: property('511'), cost: property('632') },
      cashFlow: { ...config.cashFlow, inflow, outflow }
    },
    prepaidShort: prepaid.codes,
    loanLong: loan.codes,
    disposal: disposal('711')
  };
}

/** Dòng chú thích dưới từng báo cáo: đang xếp số liệu vào đâu và cách đổi. */
export function reportNotes(ledger: GeneralLedger, period: DateRange, setup: ReportSetup): { b01: string[]; b02: string[]; b03: string[] } {
  const { config, prepaidShort, loanLong } = setup;
  const { codes } = config;
  const balances = computeBalances(ledger, period);
  const b01: string[] = [];
  const list = (items: string[]) => items.join(', ');
  const loans = netOf(balances, ['3431']) ? '341, 3431' : '341';
  if (prepaidShort.length) b01.push(`TK ${list(prepaidShort)} lên mã ${codes.prepaidShort} (ngắn hạn), phần còn lại của TK 242 lên mã ${codes.prepaidLong} (dài hạn).`);
  else if (netOf(balances, ['242'])) {
    b01.push(`TK 242 đang xếp hết vào dài hạn (mã ${codes.prepaidLong}). Muốn tách phần ngắn hạn: mở tài khoản con của 242 có chữ "ngắn hạn" trong tên.`);
  }
  if (loanLong.length) b01.push(`TK ${list(loanLong)} lên mã ${codes.loanLong} (dài hạn), phần còn lại của TK ${loans} lên mã ${codes.loanShort} (ngắn hạn).`);
  else if (netOf(balances, ['341', '3431'])) {
    b01.push(`TK ${loans} đang xếp hết vào ngắn hạn (mã ${codes.loanShort}). Muốn tách phần dài hạn: mở tài khoản con có chữ "dài hạn" trong tên.`);
  }
  if (config.regime === 'TT99' && netOf(balances, ['4111']) && !netOf(balances, ['41111', '41112'])) {
    b01.push('Mã 411a, 411b chỉ có số khi công ty cổ phần ghi vốn góp vào tài khoản con 41111 (phổ thông), 41112 (ưu đãi).');
  }
  const b02: string[] = [];
  if (config.regime === 'TT99') {
    b02.push(
      config.propertySale.revenue.length || config.propertySale.cost.length
        ? `Mã 21 lấy từ TK ${list([...config.propertySale.revenue, ...config.propertySale.cost])}.`
        : 'Mã 21 đang để 0. Khi bán, thanh lý bất động sản đầu tư: mở tài khoản con của 5117 và 632 có chữ "thanh lý bất động sản đầu tư" trong tên rồi ghi doanh thu, giá vốn vào đó.'
    );
  }
  return { b01, b02, b03: [] };
}

/** Có ghi giảm tài sản cố định mà mã 22 của B03 bằng 0: tiền thanh lý có thể đang nằm ở mã khác. */
export function disposalIssue(ledger: GeneralLedger, period: DateRange, disposalCash: number): LedgerIssue | null {
  if (disposalCash) return null;
  const sold = ledger.lines.some(
    (line) =>
      line.date >= period.from &&
      line.date <= period.to &&
      /^21[13]/.test(line.creditAccount) &&
      /^(214|811)/.test(line.debitAccount)
  );
  if (!sold) return null;
  return {
    level: 'warning',
    code: 'CF_DISPOSAL',
    message:
      'Trong kỳ có ghi giảm tài sản cố định nhưng mã 22 của B03 bằng 0. Nếu đã thu tiền thanh lý thì số đó đang nằm ở mã 01 hoặc 06. Mở tài khoản con của 711 có chữ "thanh lý" trong tên rồi ghi phiếu thu vào đó để lên đúng mã 22.'
  };
}
