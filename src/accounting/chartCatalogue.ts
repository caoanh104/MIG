import { chartAccount, standardAccounts } from './chartOfAccounts';
import type { Regime } from './regime';
import type { ChartAccount, CompanyEntity } from './types';

/** Một chứng từ cấu hình trong `erp_finance_entries`, cùng kiểu với danh mục ngân hàng. */
export const CHART_CATALOGUE_KIND = 'CHART_CATALOGUE';

/** Khớp mức cắt mảng của sanitizeErpPayload, để không bị cắt cụt khi ghi. */
export const MAX_COMPANY_ACCOUNTS = 1000;

export type AccountLevel = 1 | 2 | 3 | 4;

export interface CompanyChartAccount {
  code: string;
  name: string;
  nameEn: string;
  nature: string;
  parent: string;
  level: AccountLevel;
  active: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ChartAudit {
  at: string;
  by: string;
}

export interface ChartSheetRow {
  line: number;
  code: string;
  name: string;
  nature: string;
  nameEn: string;
}

export type ChartDiffStatus = 'new' | 'present' | 'rename' | 'invalid';

export interface ChartDiffRow {
  line: number;
  code: string;
  name: string;
  nature: string;
  nameEn: string;
  level: AccountLevel | null;
  parent: string;
  status: ChartDiffStatus;
  reason: string;
  baseName: string;
  currentName: string;
  /** Cảnh báo khi mã Thông tư 200 bị file đặt nghĩa khác, nhất là 3431/3432. */
  notable: string;
}

export interface ChartImportDiff {
  rows: ChartDiffRow[];
  ignored: number;
  headerFound: boolean;
}

export interface ChartTreeNode {
  account: ChartAccount;
  children: ChartTreeNode[];
}

type ChartDoc = {
  id?: string;
  entity?: string;
  kind?: string;
  voucherKind?: string;
  updatedAt?: string;
  chartAccounts?: unknown;
};

const CODE_LEVELS: Readonly<Record<number, AccountLevel>> = { 3: 1, 4: 2, 5: 3, 6: 4 };

export function foldAccountText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
}

export function sameAccountName(left: string, right: string): boolean {
  return left.trim().replace(/\s+/g, ' ') === right.trim().replace(/\s+/g, ' ');
}

export function accountLevelOf(code: string): AccountLevel | null {
  if (!/^\d+$/.test(code)) return null;
  return CODE_LEVELS[code.length] ?? null;
}

/** Cha trực tiếp: tiền tố dài nhất đang có. Cấp 1 không có cha. */
export function parentCodeFor(code: string, known: ReadonlySet<string>): string | null {
  if (code.length <= 3) return null;
  for (let length = code.length - 1; length >= 3; length -= 1) {
    const prefix = code.slice(0, length);
    if (known.has(prefix)) return prefix;
  }
  return null;
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, max);
}

/**
 * 3431/3432 của MVN không cùng nghĩa với Thông tư 200.
 * Preview phải chỉ rõ hai tên, và không ghi đè tên Thông tư 200 nếu người dùng không chọn.
 */
export function notableNameGap(code: string, baseName: string, fileName: string): string {
  if (sameAccountName(baseName, fileName)) return '';
  if (code === '3431') {
    return `Mã 3431 theo Thông tư 200 là «${baseName}» (mệnh giá). MVN dùng mã này cho trái phiếu thường, không phải mệnh giá. File đang ghi «${fileName}». Giữ tên Thông tư 200 nếu không chọn dùng tên trong file.`;
  }
  if (code === '3432') {
    return `Mã 3432 theo Thông tư 200 là «${baseName}» (chiết khấu). MVN dùng mã này cho trái phiếu chuyển đổi, không phải chiết khấu. File đang ghi «${fileName}». Giữ tên Thông tư 200 nếu không chọn dùng tên trong file.`;
  }
  return '';
}

export function chartDocId(entity: CompanyEntity): string {
  return `chart-catalogue-${entity}`;
}

export function isChartCatalogueEntry(entry: { id?: string; kind?: string; voucherKind?: string }): boolean {
  return (
    entry.kind === CHART_CATALOGUE_KIND ||
    entry.voucherKind === CHART_CATALOGUE_KIND ||
    (entry.id || '').startsWith('chart-catalogue-')
  );
}

/** Đúng một chứng từ `chart-catalogue-{entity}`. Không lấy bản mới hơn có id khác. */
export function chartCatalogueDocuments(entries: readonly ChartDoc[], entity: CompanyEntity): ChartDoc[] {
  const id = chartDocId(entity);
  return entries.filter(
    (entry) =>
      entry.id === id &&
      entry.entity === entity &&
      (entry.kind === CHART_CATALOGUE_KIND || entry.voucherKind === CHART_CATALOGUE_KIND)
  );
}

export function parseCompanyChartAccount(raw: unknown): CompanyChartAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const code = typeof row.code === 'string' ? row.code.trim() : '';
  const level = accountLevelOf(code);
  if (!level) return null;
  const name = cleanText(row.name, 200);
  if (!name) return null;
  const base = chartAccount(code);
  let parent = cleanText(row.parent, 6);
  if (base) parent = base.parent || '';
  if (!base) {
    if (level === 1) parent = '';
    else if (parent && (parent === code || !code.startsWith(parent))) return null;
  }
  return {
    code,
    name,
    nameEn: cleanText(row.nameEn, 200),
    nature: cleanText(row.nature, 80),
    parent,
    level: base ? base.level : level,
    active: row.active !== false,
    createdAt: cleanText(row.createdAt, 40),
    createdBy: cleanText(row.createdBy, 120),
    updatedAt: cleanText(row.updatedAt, 40),
    updatedBy: cleanText(row.updatedBy, 120)
  };
}

/** Bỏ dòng hỏng. Tài khoản cha phải là tiền tố dài nhất đã có (danh mục chế độ kế toán hoặc dòng hợp lệ đứng trước). Cấp 1 tự thêm đứng riêng. */
export function normalizeCompanyChart(
  raw: unknown,
  options: { cap?: boolean } = {}
): { rows: CompanyChartAccount[]; dropped: number } {
  if (!Array.isArray(raw)) return { rows: [], dropped: 0 };
  const parsed: CompanyChartAccount[] = [];
  let dropped = 0;
  const seen = new Set<string>();
  for (const item of raw) {
    const row = parseCompanyChartAccount(item);
    if (!row || seen.has(row.code)) {
      dropped += 1;
      continue;
    }
    seen.add(row.code);
    parsed.push(row);
  }
  parsed.sort((a, b) => a.code.length - b.code.length || a.code.localeCompare(b.code));
  const known = new Set(standardAccounts().map((account) => account.code));
  const accepted: CompanyChartAccount[] = [];
  for (const row of parsed) {
    if (chartAccount(row.code)) {
      accepted.push(row);
      known.add(row.code);
      continue;
    }
    const level = accountLevelOf(row.code);
    if (!level) {
      dropped += 1;
      continue;
    }
    if (level === 1) {
      accepted.push({ ...row, parent: '', level });
      known.add(row.code);
      continue;
    }
    const parent = parentCodeFor(row.code, known);
    if (!parent) {
      dropped += 1;
      continue;
    }
    // Cha lưu trước đó có thể ngắn hơn tiền tố dài nhất vừa thêm. Gắn lại cha, không loại dòng.
    accepted.push({ ...row, parent, level });
    known.add(row.code);
  }
  if (options.cap !== false && accepted.length > MAX_COMPANY_ACCOUNTS) {
    dropped += accepted.length - MAX_COMPANY_ACCOUNTS;
    return { rows: accepted.slice(0, MAX_COMPANY_ACCOUNTS), dropped };
  }
  return { rows: accepted, dropped };
}

export function companyRowsFor(entries: readonly ChartDoc[], entity: CompanyEntity): CompanyChartAccount[] {
  const newest = chartCatalogueDocuments(entries, entity)[0];
  if (!newest) return [];
  return normalizeCompanyChart(newest.chartAccounts).rows;
}

/**
 * Danh mục hiệu lực = danh mục của chế độ kế toán + phần thêm/đổi tên/ngừng của pháp nhân. Cha của mã tự thêm tính lại
 * theo tiền tố dài nhất đang có. Mã không thuộc chế độ (`outside`) vẫn nằm trong danh mục để đọc chứng từ cũ nhưng
 * không chọn được, trừ khi pháp nhân đã lưu dòng riêng cho mã đó.
 */
export function effectiveChart(rows: readonly CompanyChartAccount[], regime: Regime = 'TT99'): ChartAccount[] {
  const byCode = new Map<string, ChartAccount>();
  for (const account of standardAccounts(regime)) {
    byCode.set(account.code, {
      code: account.code,
      name: account.name,
      level: account.level,
      parent: account.parent,
      active: !account.outside,
      origin: 'TT200',
      baseName: account.name,
      ...(account.outside ? { outside: true } : {})
    });
  }
  for (const row of rows) {
    const current = byCode.get(row.code);
    if (current?.origin === 'TT200') {
      byCode.set(row.code, {
        ...current,
        name: row.name,
        nameEn: row.nameEn,
        nature: row.nature,
        active: row.active,
        baseName: current.baseName || current.name
      });
      continue;
    }
    byCode.set(row.code, {
      code: row.code,
      name: row.name,
      level: row.level,
      parent: row.parent || undefined,
      nameEn: row.nameEn,
      nature: row.nature,
      active: row.active,
      origin: 'COMPANY'
    });
  }
  const known = new Set(byCode.keys());
  for (const account of byCode.values()) {
    if (account.origin !== 'COMPANY') continue;
    const parent = parentCodeFor(account.code, known);
    const level = accountLevelOf(account.code) || account.level;
    byCode.set(account.code, { ...account, parent: parent || undefined, level });
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/** `regime` theo ngày chứng từ hoặc kỳ báo cáo; mặc định là chế độ hiện hành. */
export function effectiveChartFor(entries: readonly ChartDoc[], entity: CompanyEntity, regime: Regime = 'TT99'): ChartAccount[] {
  return effectiveChart(companyRowsFor(entries, entity), regime);
}

export function openAccounts(accounts: readonly ChartAccount[]): ChartAccount[] {
  return accounts.filter((account) => account.active !== false);
}

export function knownCodes(rows: readonly CompanyChartAccount[]): Set<string> {
  const codes = new Set(standardAccounts().map((account) => account.code));
  for (const row of rows) codes.add(row.code);
  return codes;
}

export function validateCompanyChart(rows: readonly CompanyChartAccount[]): string | null {
  if (rows.length > MAX_COMPANY_ACCOUNTS) return `Mỗi pháp nhân chỉ lưu tối đa ${MAX_COMPANY_ACCOUNTS} tài khoản thêm hoặc đổi.`;
  const normalized = normalizeCompanyChart(rows);
  if (normalized.dropped > 0 || normalized.rows.length !== rows.length) {
    return 'Có tài khoản không hợp lệ: mã phải là chữ số, không trùng, và tài khoản cha phải là tiền tố đang có.';
  }
  return null;
}

function sortRows(rows: readonly CompanyChartAccount[]): CompanyChartAccount[] {
  return [...rows].sort((a, b) => a.code.localeCompare(b.code));
}

function withAudit(row: CompanyChartAccount, audit: ChartAudit, previous?: CompanyChartAccount): CompanyChartAccount {
  return {
    ...row,
    createdAt: previous?.createdAt || row.createdAt || audit.at,
    createdBy: previous?.createdBy || row.createdBy || audit.by,
    updatedAt: audit.at,
    updatedBy: audit.by
  };
}

export function addSubAccount(
  current: readonly CompanyChartAccount[],
  input: { code: string; name: string; nameEn?: string; nature?: string; parent: string },
  audit: ChartAudit
): { ok: true; rows: CompanyChartAccount[] } | { ok: false; error: string } {
  const code = input.code.trim();
  const name = cleanText(input.name, 200);
  const level = accountLevelOf(code);
  if (!level) return { ok: false, error: 'Số tài khoản chỉ gồm chữ số, dài 3 đến 6 số.' };
  if (!name) return { ok: false, error: 'Nhập tên tài khoản.' };
  if (knownCodes(current).has(code)) return { ok: false, error: `Mã ${code} đã có trong hệ thống tài khoản.` };
  const parent = parentCodeFor(code, knownCodes(current));
  if (level === 1) {
    if (input.parent.trim()) {
      return { ok: false, error: `Tài khoản cấp 1 ${code} đứng riêng, không gắn tài khoản cha.` };
    }
  } else {
    if (!parent) {
      return {
        ok: false,
        error:
          level === 2
            ? `Không có tài khoản cấp 1 cho mã ${code}. Hãy thêm tài khoản ${code.slice(0, 3)} trước.`
            : `Không có tài khoản cha cho mã ${code}. Mã phải bắt đầu bằng một tài khoản đang có.`
      };
    }
    const requested = input.parent.trim();
    if (requested && requested !== parent) {
      return { ok: false, error: `Tài khoản cha của ${code} là ${parent}, không phải ${requested}.` };
    }
  }
  const row = withAudit(
    {
      code,
      name,
      nameEn: cleanText(input.nameEn, 200),
      nature: cleanText(input.nature, 80),
      parent: parent || '',
      level,
      active: true,
      createdAt: audit.at,
      createdBy: audit.by,
      updatedAt: audit.at,
      updatedBy: audit.by
    },
    audit
  );
  const rows = sortRows([...current, row]);
  const error = validateCompanyChart(rows);
  if (error) return { ok: false, error };
  return { ok: true, rows: normalizeCompanyChart(rows).rows };
}

export function renameAccount(
  current: readonly CompanyChartAccount[],
  input: { code: string; name: string; nameEn?: string; nature?: string },
  audit: ChartAudit
): { ok: true; rows: CompanyChartAccount[] } | { ok: false; error: string } {
  const code = input.code.trim();
  const name = cleanText(input.name, 200);
  const base = chartAccount(code);
  const previous = current.find((row) => row.code === code);
  if (!base && !previous) return { ok: false, error: 'Không thấy tài khoản cần đổi tên.' };
  if (!name) return { ok: false, error: 'Nhập tên tài khoản.' };
  const nameEn = cleanText(input.nameEn, 200);
  const nature = cleanText(input.nature, 80);
  if (base && !base.outside && sameAccountName(name, base.name) && !nameEn && !nature && previous?.active !== false) {
    return { ok: true, rows: sortRows(current.filter((row) => row.code !== code)) };
  }
  const row = withAudit(
    {
      code,
      name,
      nameEn,
      nature,
      parent: base?.parent || previous?.parent || '',
      level: (base?.level || previous?.level || accountLevelOf(code) || 1) as AccountLevel,
      active: previous ? previous.active : !base?.outside,
      createdAt: '',
      createdBy: '',
      updatedAt: '',
      updatedBy: ''
    },
    audit,
    previous
  );
  const rows = sortRows([...current.filter((item) => item.code !== code), row]);
  const error = validateCompanyChart(rows);
  if (error) return { ok: false, error };
  return { ok: true, rows };
}

export function setAccountActive(
  current: readonly CompanyChartAccount[],
  code: string,
  active: boolean,
  audit: ChartAudit
): { ok: true; rows: CompanyChartAccount[] } | { ok: false; error: string } {
  const trimmed = code.trim();
  const base = chartAccount(trimmed);
  const previous = current.find((row) => row.code === trimmed);
  if (!base && !previous) return { ok: false, error: 'Không thấy tài khoản.' };
  const name = previous?.name || base?.name || '';
  const nameEn = previous?.nameEn || '';
  const nature = previous?.nature || '';
  // Mã chế độ đã bỏ mà pháp nhân mở lại thì phải lưu dòng riêng, không thì quay về trạng thái đã bỏ.
  if (base && !base.outside && active && sameAccountName(name, base.name) && !nameEn && !nature) {
    return { ok: true, rows: sortRows(current.filter((row) => row.code !== trimmed)) };
  }
  const row = withAudit(
    {
      code: trimmed,
      name,
      nameEn,
      nature,
      parent: base?.parent || previous?.parent || '',
      level: (base?.level || previous?.level || accountLevelOf(trimmed) || 1) as AccountLevel,
      active,
      createdAt: '',
      createdBy: '',
      updatedAt: '',
      updatedBy: ''
    },
    audit,
    previous
  );
  return { ok: true, rows: sortRows([...current.filter((item) => item.code !== trimmed), row]) };
}

export function chartTree(accounts: readonly ChartAccount[]): ChartTreeNode[] {
  const nodes = new Map<string, ChartTreeNode>();
  for (const account of accounts) nodes.set(account.code, { account, children: [] });
  const roots: ChartTreeNode[] = [];
  for (const account of accounts) {
    const node = nodes.get(account.code);
    if (!node) continue;
    const parent = account.parent ? nodes.get(account.parent) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export function accountMatches(account: ChartAccount, query: string): boolean {
  const needle = foldAccountText(query.trim());
  if (!needle) return true;
  return foldAccountText(`${account.code} ${account.name} ${account.nameEn || ''} ${account.nature || ''}`).includes(needle);
}

const HEADER_CODE = ['so tai khoan', 'ma tai khoan', 'so tk', 'ma tk'];
const HEADER_NAME = ['ten tai khoan', 'ten tk'];
const HEADER_NATURE = ['tinh chat'];
const HEADER_EN = ['ten tieng anh', 'english name', 'account name'];

function headerIndex(cells: readonly string[], aliases: readonly string[]): number {
  return cells.findIndex((cell) => {
    const folded = foldAccountText(cell);
    return aliases.some((alias) => folded === alias || folded.includes(alias));
  });
}

/** Giữ mã dạng chữ, kể cả số 0 đầu như 002. Không tự thêm số 0 cho ô 1–2 chữ số. */
export function importedAccountCode(raw: string): string {
  return raw.replace(/\.0$/, '').trim();
}

function isSummaryLine(cells: readonly string[], codeIndex: number): boolean {
  const code = importedAccountCode(cells[codeIndex] || cells[0] || '');
  if (/^\d{3,6}$/.test(code)) return false;
  const joined = foldAccountText(cells.join(' '));
  if (!joined) return true;
  if (joined.includes('so dong')) return true;
  if (joined.startsWith('tong')) return true;
  return false;
}

function blankDiff(partial: Omit<ChartDiffRow, 'reason' | 'baseName' | 'currentName' | 'notable' | 'parent' | 'level'> & {
  reason?: string;
  baseName?: string;
  currentName?: string;
  notable?: string;
  parent?: string;
  level?: AccountLevel | null;
}): ChartDiffRow {
  return {
    parent: '',
    level: null,
    reason: '',
    baseName: '',
    currentName: '',
    notable: '',
    ...partial
  };
}

/** Đọc bảng chữ của sheet đầu. Bỏ dòng tiêu đề và dòng tổng kiểu «Số dòng = 326». */
export function parseChartSheet(matrix: readonly (readonly string[])[]): { headerFound: boolean; ignored: number; rows: ChartSheetRow[] } {
  if (matrix.length === 0) return { headerFound: false, ignored: 0, rows: [] };
  const first = matrix[0].map((cell) => String(cell ?? '').trim());
  const codeHeader = headerIndex(first, HEADER_CODE);
  const nameHeader = headerIndex(first, HEADER_NAME);
  const headerFound = codeHeader >= 0 && nameHeader >= 0;
  const codeIndex = headerFound ? codeHeader : 0;
  const nameIndex = headerFound ? nameHeader : 1;
  const natureIndex = headerFound ? headerIndex(first, HEADER_NATURE) : 2;
  const enIndex = headerFound ? headerIndex(first, HEADER_EN) : 3;
  const body = headerFound ? matrix.slice(1) : matrix;
  const startLine = headerFound ? 2 : 1;
  let ignored = 0;
  const rows: ChartSheetRow[] = [];
  body.forEach((raw, index) => {
    const cells = raw.map((cell) => String(cell ?? '').trim());
    if (cells.every((cell) => cell === '')) return;
    if (isSummaryLine(cells, codeIndex)) {
      ignored += 1;
      return;
    }
    rows.push({
      line: startLine + index,
      code: importedAccountCode(cells[codeIndex] || ''),
      name: cleanText(cells[nameIndex] || '', 200),
      nature: natureIndex >= 0 ? cleanText(cells[natureIndex] || '', 80) : '',
      nameEn: enIndex >= 0 ? cleanText(cells[enIndex] || '', 200) : ''
    });
  });
  return { headerFound, ignored, rows };
}

export function diffChartImport(matrix: readonly (readonly string[])[], current: readonly CompanyChartAccount[]): ChartImportDiff {
  const parsed = parseChartSheet(matrix);
  if (matrix.length > 0) {
    const first = matrix[0].map((cell) => String(cell ?? ''));
    if (headerIndex(first, HEADER_CODE) >= 0 && headerIndex(first, HEADER_NAME) < 0) {
      return {
        headerFound: false,
        ignored: parsed.ignored,
        rows: [
          blankDiff({
            line: 1,
            code: '',
            name: '',
            nature: '',
            nameEn: '',
            status: 'invalid',
            reason: 'Không thấy cột Tên tài khoản. Cần các cột Số tài khoản, Tên tài khoản, Tính chất, Tên tiếng Anh.'
          })
        ]
      };
    }
  }
  const known = knownCodes(current);
  const seen = new Set<string>();
  const pending: ChartSheetRow[] = [];
  const rows: ChartDiffRow[] = [];
  for (const row of parsed.rows) {
    const level = accountLevelOf(row.code);
    if (!level) {
      rows.push(
        blankDiff({
          ...row,
          status: 'invalid',
          level: null,
          reason: 'Mã tài khoản phải là 3 đến 6 chữ số.'
        })
      );
      continue;
    }
    if (!row.name) {
      rows.push(blankDiff({ ...row, status: 'invalid', level, reason: 'Thiếu tên tài khoản.' }));
      continue;
    }
    if (seen.has(row.code)) {
      rows.push(blankDiff({ ...row, status: 'invalid', level, reason: 'Mã bị trùng trong file.' }));
      continue;
    }
    seen.add(row.code);
    pending.push(row);
  }
  pending.sort((a, b) => a.code.length - b.code.length || a.line - b.line);
  for (const row of pending) {
    const level = accountLevelOf(row.code)!;
    const base = chartAccount(row.code);
    const stored = current.find((item) => item.code === row.code);
    if (base || stored) {
      const baseName = base?.name || '';
      const currentName = stored?.name || baseName;
      const notable = base ? notableNameGap(row.code, base.name, row.name) : '';
      if (sameAccountName(row.name, currentName)) {
        rows.push(
          blankDiff({
            ...row,
            status: 'present',
            level,
            parent: base?.parent || stored?.parent || '',
            baseName,
            currentName,
            notable: base && !sameAccountName(row.name, base.name) ? notable : '',
            reason: 'Đã có, cùng tên đang dùng.'
          })
        );
        continue;
      }
      if (base && !sameAccountName(row.name, base.name)) {
        const keep = stored
          ? `Đang dùng «${currentName}». Không chọn thì giữ tên đang dùng, không ghi đè.`
          : 'Không chọn thì giữ tên theo chế độ kế toán.';
        rows.push(
          blankDiff({
            ...row,
            status: 'rename',
            level: base.level,
            parent: base.parent || '',
            baseName,
            currentName,
            notable,
            reason: `Tên trong file khác tên theo chế độ kế toán «${baseName}». ${keep}`
          })
        );
        continue;
      }
      rows.push(
        blankDiff({
          ...row,
          status: 'rename',
          level: stored?.level || level,
          parent: stored?.parent || '',
          baseName,
          currentName,
          reason: `Tên trong file khác tên đang lưu «${currentName}». Không chọn thì giữ tên đang lưu.`
        })
      );
      continue;
    }
    const parent = parentCodeFor(row.code, known);
    if (level === 1) {
      known.add(row.code);
      rows.push(
        blankDiff({
          ...row,
          status: 'new',
          level,
          parent: '',
          reason: 'Tài khoản mới, cấp 1.'
        })
      );
      continue;
    }
    if (!parent) {
      rows.push(
        blankDiff({
          ...row,
          status: 'invalid',
          level,
          reason:
            level === 2
              ? `Không có tài khoản cấp 1. Hãy thêm mã ${row.code.slice(0, 3)} trước hoặc cùng file.`
              : 'Không có tài khoản cha. Mã cấp 3 hoặc 4 phải bắt đầu bằng một mã đã có.'
        })
      );
      continue;
    }
    known.add(row.code);
    rows.push(
      blankDiff({
        ...row,
        status: 'new',
        level,
        parent,
        reason: `Tài khoản mới, cấp ${level}, cha ${parent}.`
      })
    );
  }
  rows.sort((a, b) => a.line - b.line);
  return { rows, ignored: parsed.ignored, headerFound: parsed.headerFound };
}

function rowFromDiff(row: ChartDiffRow, audit: ChartAudit, previous?: CompanyChartAccount): CompanyChartAccount {
  const base = chartAccount(row.code);
  return withAudit(
    {
      code: row.code,
      name: row.name,
      nameEn: row.nameEn || previous?.nameEn || '',
      nature: row.nature || previous?.nature || '',
      parent: base ? base.parent || '' : row.parent,
      level: (base ? base.level : row.level || accountLevelOf(row.code) || 1) as AccountLevel,
      active: previous ? previous.active : !base?.outside,
      createdAt: '',
      createdBy: '',
      updatedAt: '',
      updatedBy: ''
    },
    audit,
    previous
  );
}

/** Số dòng xem trước thực sự ghi được với danh mục hiện tại. Mã đã có không tính là mới. */
export function importWriteCounts(
  current: readonly CompanyChartAccount[],
  diff: ChartImportDiff,
  acceptedRenames: ReadonlySet<string>
): { added: number; renamed: number } {
  const names = new Map(current.map((row) => [row.code, row.name]));
  let added = 0;
  let renamed = 0;
  for (const row of diff.rows) {
    if (row.status === 'new' && !names.has(row.code) && !chartAccount(row.code)) added += 1;
    if (row.status === 'rename' && acceptedRenames.has(row.code)) {
      const previous = names.get(row.code);
      if (previous === undefined || !sameAccountName(previous, row.name)) renamed += 1;
    }
  }
  return { added, renamed };
}

/** Chỉ ghi tài khoản mới và những dòng khác tên mà người dùng đã chọn. */
export function applyChartImport(
  current: readonly CompanyChartAccount[],
  diff: ChartImportDiff,
  acceptedRenames: ReadonlySet<string>,
  audit: ChartAudit
): CompanyChartAccount[] {
  const byCode = new Map(current.map((row) => [row.code, row]));
  const ordered = [...diff.rows].sort((a, b) => (a.level || 0) - (b.level || 0) || a.line - b.line);
  for (const row of ordered) {
    if (row.status === 'new') {
      if (byCode.has(row.code) || chartAccount(row.code)) continue;
      byCode.set(row.code, rowFromDiff(row, audit));
      continue;
    }
    if (row.status === 'rename' && acceptedRenames.has(row.code)) {
      byCode.set(row.code, rowFromDiff(row, audit, byCode.get(row.code)));
    }
  }
  // Gắn lại cha, nhưng không cắt bớt khi vượt trần: persist phải từ chối cả lần ghi.
  return normalizeCompanyChart(sortRows([...byCode.values()]), { cap: false }).rows;
}

/** Rules chỉ cho id `chart-catalogue-{entity}`. Không tạo id khác. */
export function resolveChartCatalogueId(entity: CompanyEntity): string {
  return chartDocId(entity);
}

export function chartCataloguePayload(
  entity: CompanyEntity,
  rows: readonly CompanyChartAccount[],
  id = chartDocId(entity)
): {
  id: string;
  code: string;
  entryCode: string;
  amount: 0;
  status: 'PENDING';
  entity: CompanyEntity;
  kind: typeof CHART_CATALOGUE_KIND;
  voucherKind: typeof CHART_CATALOGUE_KIND;
  chartAccounts: CompanyChartAccount[];
  note: string;
} {
  const entityRows = rows.map((row) => ({ ...row }));
  return {
    id,
    code: `CHART-CAT-${entity}`,
    entryCode: `CHART-CAT-${entity}`,
    amount: 0,
    status: 'PENDING',
    entity,
    kind: CHART_CATALOGUE_KIND,
    voucherKind: CHART_CATALOGUE_KIND,
    chartAccounts: entityRows,
    note: 'Hệ thống tài khoản theo pháp nhân'
  };
}

export function accountNameInChart(code: string | undefined | null, accounts?: readonly Pick<ChartAccount, 'code' | 'name'>[]): string {
  const trimmed = String(code ?? '').trim();
  if (!trimmed) return '';
  const found = accounts ? accounts.find((account) => account.code === trimmed) : chartAccount(trimmed);
  return found ? found.name : 'Ngoài hệ thống tài khoản';
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
