import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, FileSpreadsheet, Plus } from 'lucide-react';
import {
  accountMatches,
  addSubAccount,
  applyChartImport,
  importWriteCounts,
  chartCatalogueDocuments,
  chartTree,
  diffChartImport,
  effectiveChart,
  normalizeCompanyChart,
  renameAccount,
  setAccountActive,
  validateCompanyChart,
  type ChartDiffRow,
  type ChartImportDiff,
  type ChartTreeNode,
  type CompanyChartAccount
} from '../../../accounting/chartCatalogue';
import type { ChartAccount, CompanyEntity, LedgerEntry } from '../../../accounting/types';
import type { LegalEntityId } from '../../../types/mig';
import { Modal } from '../../common/Modal';

interface ChartOfAccountsPanelProps {
  selectedEntity: LegalEntityId;
  /** Mở từ phiếu thiếu tài khoản: bắt đầu ở pháp nhân của phiếu, không theo pháp nhân đang xem. */
  startEntity?: CompanyEntity | null;
  entries: readonly LedgerEntry[];
  ledgerReady: boolean;
  ledgerFailed?: boolean;
  canEdit: boolean;
  actorName: string;
  onSave: (entity: CompanyEntity, rows: CompanyChartAccount[], expectedUpdatedAt: string) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const COMPANIES: CompanyEntity[] = ['MIG', 'MVN', 'MSG'];
const NATURES = ['Dư Nợ', 'Dư Có', 'Lưỡng tính', 'Không có số dư'];

type EditorState =
  | { kind: 'add'; parent: string; parentName: string; code: string; name: string; nameEn: string; nature: string; revision: string }
  | { kind: 'rename'; code: string; name: string; nameEn: string; nature: string; revision: string };

function asEntity(value: string): CompanyEntity | null {
  return value === 'MIG' || value === 'MVN' || value === 'MSG' ? value : null;
}

function auditOf(actorName: string) {
  return { at: new Date().toISOString(), by: actorName.trim() || 'Kế toán' };
}

export default function ChartOfAccountsPanel({
  selectedEntity,
  startEntity = null,
  entries,
  ledgerReady,
  ledgerFailed = false,
  canEdit,
  actorName,
  onSave,
  onShowToast
}: ChartOfAccountsPanelProps) {
  const locked = asEntity(selectedEntity);
  const [entity, setEntity] = useState<CompanyEntity>(startEntity || locked || 'MIG');
  const [query, setQuery] = useState('');
  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({});
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState<{ diff: ChartImportDiff; picked: Set<string>; revision: string } | null>(null);
  const [showPresent, setShowPresent] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (locked && !startEntity) setEntity(locked);
  }, [locked, startEntity]);

  useEffect(() => {
    setEditor(null);
    setPreview(null);
    setQuery('');
  }, [entity]);

  const catalogueStamp = () => chartCatalogueDocuments(entries, entity)[0]?.updatedAt || '';

  const loaded = useMemo(() => {
    const doc = chartCatalogueDocuments(entries, entity)[0];
    return normalizeCompanyChart(doc?.chartAccounts);
  }, [entries, entity]);
  const chart = useMemo(() => effectiveChart(loaded.rows), [loaded.rows]);
  const tree = useMemo(() => chartTree(chart), [chart]);
  const editable = canEdit && ledgerReady && !ledgerFailed;

  const persist = async (rows: CompanyChartAccount[], success: string, expectedUpdatedAt: string) => {
    const normalized = normalizeCompanyChart(rows);
    const error =
      rows.length > normalized.rows.length || normalized.dropped > 0 || normalized.rows.length !== rows.length
        ? validateCompanyChart(rows) || 'Có tài khoản không hợp lệ: mã phải là chữ số, không trùng, và tài khoản cha phải là tiền tố đang có.'
        : null;
    if (error) {
      onShowToast(error, 'error');
      return false;
    }
    setSaving(true);
    try {
      await onSave(entity, normalized.rows, expectedUpdatedAt);
      onShowToast(success, 'success');
      setEditor(null);
      return true;
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được hệ thống tài khoản.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submitEditor = async () => {
    if (!editor || !editable) return;
    const audit = auditOf(actorName);
    const result =
      editor.kind === 'add'
        ? addSubAccount(loaded.rows, editor, audit)
        : renameAccount(loaded.rows, editor, audit);
    if (!result.ok) {
      onShowToast(result.error, 'error');
      return;
    }
    const parentCode = editor.kind === 'add' ? editor.parent : '';
    const ok = await persist(
      result.rows,
      editor.kind === 'add' ? `Đã thêm tài khoản ${editor.code}.` : `Đã đổi tên tài khoản ${editor.code}.`,
      editor.revision
    );
    if (ok && parentCode) setManualOpen((current) => ({ ...current, [parentCode]: true }));
    if (ok && editor.kind === 'add' && !parentCode) setManualOpen((current) => ({ ...current, [editor.code]: true }));
  };

  const toggleActive = async (account: ChartAccount) => {
    if (!editable) return;
    const nextActive = account.active === false;
    const result = setAccountActive(loaded.rows, account.code, nextActive, auditOf(actorName));
    if (!result.ok) {
      onShowToast(result.error, 'error');
      return;
    }
    await persist(
      result.rows,
      nextActive ? `Đã dùng lại tài khoản ${account.code}.` : `Đã ngừng theo dõi tài khoản ${account.code}.`,
      catalogueStamp()
    );
  };

  const readExcel = async (file: File) => {
    const rowsAtRead = loaded.rows;
    const revisionAtRead = catalogueStamp();
    setReading(true);
    try {
      const { readXlsxMatrix, xlsxFailureMessage } = await import('../../../utils/xlsxExport');
      const matrix = await readXlsxMatrix(await file.arrayBuffer());
      const diff = diffChartImport(matrix, rowsAtRead);
      setShowPresent(false);
      setPreview({ diff, picked: new Set(), revision: revisionAtRead });
    } catch (error) {
      let message = error instanceof Error ? error.message : 'Không đọc được file Excel.';
      try {
        const { xlsxFailureMessage } = await import('../../../utils/xlsxExport');
        message = xlsxFailureMessage(error);
      } catch {
        // Giữ câu báo lỗi phía trên khi không tải được bộ đọc Excel.
      }
      onShowToast(message, 'error');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmImport = async () => {
    if (!preview || !editable) return;
    const next = applyChartImport(loaded.rows, preview.diff, preview.picked, auditOf(actorName));
    const written = importWriteCounts(loaded.rows, preview.diff, preview.picked);
    const ok = await persist(
      next,
      `Đã ghi ${written.added} tài khoản mới và ${written.renamed} tên đã chọn.`,
      preview.revision
    );
    if (ok) setPreview(null);
  };

  if (ledgerFailed) {
    return (
      <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl p-3">
        Không tải được sổ kế toán. Hệ thống tài khoản không mở để tránh ghi đè số liệu đang có. Tải lại trang rồi thử lại.
      </p>
    );
  }
  if (!ledgerReady) {
    return (
      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
        Đang tải sổ kế toán. Chưa sửa được hệ thống tài khoản cho đến khi sổ tải xong.
      </p>
    );
  }

  const newRows = preview?.diff.rows.filter((row) => row.status === 'new') || [];
  const writeCounts = preview ? importWriteCounts(loaded.rows, preview.diff, preview.picked) : { added: 0, renamed: 0 };
  const renameRows = preview?.diff.rows.filter((row) => row.status === 'rename') || [];
  const presentRows = preview?.diff.rows.filter((row) => row.status === 'present') || [];
  const invalidRows = preview?.diff.rows.filter((row) => row.status === 'invalid') || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Hệ thống tài khoản</h4>
          <p className="text-[11px] text-slate-500 mt-0.5 max-w-2xl">
            Danh mục theo Thông tư 99, áp dụng cho chứng từ từ 01/01/2026. Tài khoản chỉ có ở Thông tư 200 vẫn giữ để đọc chứng từ cũ, muốn ghi tiếp thì bấm Dùng lại.
            Pháp nhân {entity} thêm tài khoản cấp 1 (3 số), cấp 2 (4 số), cấp 3 (5 số) và cấp 4 (6 số) chưa có trong danh mục, hoặc đổi tên tài khoản có sẵn.
            Tài khoản cấp 2 phải có cấp 1 tương ứng. Tài khoản ngừng theo dõi không hiện khi định khoản, chứng từ cũ vẫn đọc được tên.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!locked &&
            COMPANIES.map((company) => (
              <button
                key={company}
                type="button"
                onClick={() => setEntity(company)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${entity === company ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                {company}
              </button>
            ))}
          {editable && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readExcel(file);
                }}
              />
              <button
                type="button"
                disabled={reading || saving}
                onClick={() => fileRef.current?.click()}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300 text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {reading ? 'Đang đọc...' : 'Nhập từ Excel'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  setEditor({
                    kind: 'add',
                    parent: '',
                    parentName: '',
                    code: '',
                    name: '',
                    nameEn: '',
                    nature: '',
                    revision: catalogueStamp()
                  })
                }
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300 text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm cấp 1
              </button>
            </>
          )}
        </div>
      </div>

      {!canEdit && (
        <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2">
          Bạn đang xem. Chỉ Kế toán trưởng, Ban Giám đốc hoặc quản trị viên được thêm, đổi tên hoặc ngừng theo dõi tài khoản.
        </p>
      )}
      {loaded.dropped > 0 && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
          {loaded.dropped} dòng trong danh mục không hợp lệ nên không được dùng. Lần lưu kế tiếp chỉ giữ các dòng hợp lệ.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Tìm mã, tên, tên tiếng Anh hoặc tính chất"
          className="flex-1 min-w-[16rem] p-2 bg-white border border-slate-300 rounded-lg text-xs"
        />
        <button
          type="button"
          onClick={() => setManualOpen(Object.fromEntries(chart.map((account) => [account.code, true])))}
          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
        >
          Mở tất cả
        </button>
        <button
          type="button"
          onClick={() => setManualOpen(Object.fromEntries(chart.map((account) => [account.code, false])))}
          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
        >
          Thu gọn
        </button>
      </div>

      {editor && (
        <form
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 border border-blue-200 bg-blue-50/40 rounded-xl text-xs"
          onSubmit={(event) => {
            event.preventDefault();
            void submitEditor();
          }}
        >
          <div className="sm:col-span-2 font-bold text-slate-800">
            {editor.kind === 'add'
              ? editor.parent
                ? `Thêm tài khoản con của ${editor.parent} — ${editor.parentName}`
                : 'Thêm tài khoản cấp 1'
              : `Đổi tên ${editor.code}`}
          </div>
          {editor.kind === 'add' && (
            <label className="block">
              <span className="font-semibold text-slate-700">Số tài khoản</span>
              <input
                required
                inputMode="numeric"
                value={editor.code}
                onChange={(event) => setEditor({ ...editor, code: event.target.value.replace(/\D/g, '').slice(0, 6) })}
                className="mt-1 w-full p-2 bg-white border border-slate-300 rounded-lg font-mono"
              />
              <span className="block mt-1 text-[10px] text-slate-500">
                {editor.parent
                  ? 'Mã 4 đến 6 số, bắt đầu bằng tài khoản cha. Giữ số 0 đầu nếu có.'
                  : 'Mã cấp 1 gồm 3 số, chưa có trong danh mục. Giữ số 0 đầu, ví dụ 002.'}
              </span>
            </label>
          )}
          <label className="block">
            <span className="font-semibold text-slate-700">Tên tài khoản</span>
            <input
              required
              value={editor.name}
              onChange={(event) => setEditor({ ...editor, name: event.target.value })}
              className="mt-1 w-full p-2 bg-white border border-slate-300 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-slate-700">Tên tiếng Anh</span>
            <input
              value={editor.nameEn}
              onChange={(event) => setEditor({ ...editor, nameEn: event.target.value })}
              className="mt-1 w-full p-2 bg-white border border-slate-300 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-slate-700">Tính chất</span>
            <input
              list="chart-nature"
              value={editor.nature}
              onChange={(event) => setEditor({ ...editor, nature: event.target.value })}
              className="mt-1 w-full p-2 bg-white border border-slate-300 rounded-lg"
            />
            <datalist id="chart-nature">
              {NATURES.map((nature) => (
                <option key={nature} value={nature} />
              ))}
            </datalist>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" disabled={saving} className="px-3 py-2 bg-blue-700 text-white rounded-lg font-bold disabled:opacity-60">
              {saving ? 'Đang lưu...' : 'Lưu'}
            </button>
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="px-3 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
            >
              Hủy
            </button>
          </div>
        </form>
      )}

      <div className="border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-3 py-2 bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
          <span>Tài khoản</span>
          <span>Nguồn</span>
        </div>
        {tree.length === 0 ? (
          <p className="p-3 text-xs text-slate-500">Chưa có tài khoản.</p>
        ) : (
          tree.map((node) => (
            <TreeBranch
              key={node.account.code}
              node={node}
              depth={0}
              query={query}
              manualOpen={manualOpen}
              editable={editable}
              saving={saving}
              onToggle={(code, open) => setManualOpen((current) => ({ ...current, [code]: open }))}
              onAdd={(account) => {
                setEditor({
                  kind: 'add',
                  parent: account.code,
                  parentName: account.name,
                  code: account.code,
                  name: '',
                  nameEn: '',
                  nature: account.nature || '',
                  revision: catalogueStamp()
                });
              }}
              onRename={(account) => {
                setEditor({
                  kind: 'rename',
                  code: account.code,
                  name: account.name,
                  nameEn: account.nameEn || '',
                  nature: account.nature || '',
                  revision: catalogueStamp()
                });
              }}
              onActive={(account) => void toggleActive(account)}
            />
          ))
        )}
      </div>

      {preview && (
        <Modal
          open
          onClose={() => setPreview(null)}
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="bg-slate-900 text-white px-5 py-3.5">
              <h4 className="text-sm font-bold">Xem trước trước khi ghi — {entity}</h4>
              <p className="text-[11px] text-slate-300 mt-0.5">Chưa ghi gì. Tài khoản mới sẽ được thêm. Tên khác danh mục chỉ đổi khi bạn chọn.</p>
            </div>
            <div className="p-4 space-y-4 text-xs">
              {renameRows.some((row) => row.notable) && (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-1">
                  <div className="font-bold">Khác nghĩa với Thông tư 200</div>
                  {renameRows
                    .filter((row) => row.notable)
                    .map((row) => (
                      <p key={row.code}>{row.notable}</p>
                    ))}
                </div>
              )}
              <DiffBlock title={`Tài khoản mới (${newRows.length})`} empty="Không có tài khoản mới hợp lệ.">
                {newRows.map((row) => (
                  <DiffLine key={`${row.line}-${row.code}`} row={row} />
                ))}
              </DiffBlock>
              <DiffBlock title={`Khác tên (${renameRows.length})`} empty="Không có tên khác với danh mục đang dùng.">
                {renameRows.map((row) => (
                  <label key={`${row.line}-${row.code}`} className={`flex gap-2 p-2 rounded-lg border ${row.notable ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={preview.picked.has(row.code)}
                      onChange={() =>
                        setPreview((current) => {
                          if (!current) return current;
                          const picked = new Set(current.picked);
                          if (picked.has(row.code)) picked.delete(row.code);
                          else picked.add(row.code);
                          return { ...current, picked };
                        })
                      }
                    />
                    <span>
                      <DiffLine row={row} />
                      <span className="block text-[11px] text-slate-600 mt-0.5">{row.reason}</span>
                    </span>
                  </label>
                ))}
              </DiffBlock>
              <div>
                <button type="button" onClick={() => setShowPresent((value) => !value)} className="font-bold text-slate-700">
                  Đã có, cùng tên ({presentRows.length}) {showPresent ? '— thu gọn' : '— xem'}
                </button>
                {showPresent && (
                  <div className="mt-2 space-y-1">
                    {presentRows.map((row) => (
                      <DiffLine key={`${row.line}-${row.code}`} row={row} />
                    ))}
                  </div>
                )}
              </div>
              <DiffBlock title={`Dòng không hợp lệ (${invalidRows.length})`} empty="Không có dòng lỗi.">
                {invalidRows.map((row) => (
                  <p key={`${row.line}-${row.code}-${row.reason}`} className="text-red-800">
                    Dòng {row.line}: {row.code || '(trống)'} {row.name ? `— ${row.name}` : ''} — {row.reason}
                  </p>
                ))}
              </DiffBlock>
              {preview.diff.ignored > 0 && (
                <p className="text-slate-500">Đã bỏ qua {preview.diff.ignored} dòng tổng hợp (ví dụ «Số dòng = …»).</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={saving || (writeCounts.added === 0 && writeCounts.renamed === 0)}
                  onClick={() => void confirmImport()}
                  className="px-4 py-2 bg-blue-700 text-white rounded-lg font-bold disabled:opacity-60"
                >
                  {saving ? 'Đang lưu...' : `Ghi ${writeCounts.added} tài khoản mới và ${writeCounts.renamed} tên đã chọn`}
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function DiffBlock({ title, empty, children }: { title: string; empty: string; children: React.ReactNode }) {
  const list = React.Children.toArray(children);
  return (
    <section className="space-y-1">
      <h5 className="font-bold text-slate-800">{title}</h5>
      {list.length === 0 ? <p className="text-slate-500">{empty}</p> : <div className="space-y-1">{children}</div>}
    </section>
  );
}

function DiffLine({ row }: { row: ChartDiffRow }) {
  return (
    <span className="block">
      <span className="font-mono font-bold">{row.code || '—'}</span> {row.name}
      {row.baseName && row.baseName !== row.name ? <span className="text-slate-600"> · Tên theo chế độ kế toán: {row.baseName}</span> : ''}
      {row.currentName && row.currentName !== row.name && row.currentName !== row.baseName ? (
        <span className="text-slate-600"> · Đang dùng: {row.currentName}</span>
      ) : ''}
      {row.nature ? <span className="text-slate-500"> · {row.nature}</span> : ''}
    </span>
  );
}

function hasMatch(node: ChartTreeNode, query: string): boolean {
  if (accountMatches(node.account, query)) return true;
  return node.children.some((child) => hasMatch(child, query));
}

function TreeBranch({
  node,
  depth,
  query,
  manualOpen,
  editable,
  saving,
  onToggle,
  onAdd,
  onRename,
  onActive
}: {
  node: ChartTreeNode;
  depth: number;
  query: string;
  manualOpen: Record<string, boolean>;
  editable: boolean;
  saving: boolean;
  onToggle: (code: string, open: boolean) => void;
  onAdd: (account: ChartAccount) => void;
  onRename: (account: ChartAccount) => void;
  onActive: (account: ChartAccount) => void;
}) {
  const needle = query.trim();
  if (needle && !hasMatch(node, needle)) return null;
  const account = node.account;
  const childHit = needle && node.children.some((child) => hasMatch(child, needle));
  const open = childHit || (account.code in manualOpen ? manualOpen[account.code] : account.level === 1);
  const inactive = account.active === false;
  const renamed = Boolean(account.baseName && account.baseName !== account.name);
  return (
    <div>
      <div
        className={`grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-start px-3 py-2 border-t border-slate-100 ${inactive ? 'bg-slate-50 text-slate-500' : 'bg-white'}`}
        style={{ paddingLeft: `${12 + depth * 16}px` }}
      >
        <div className="min-w-0">
          <div className="flex items-start gap-1">
            {node.children.length > 0 ? (
              <button
                type="button"
                aria-label={open ? 'Thu gọn' : 'Mở rộng'}
                onClick={() => onToggle(account.code, !open)}
                className="mt-0.5 text-slate-500"
              >
                {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <span className="w-3.5" />
            )}
            <div className="min-w-0">
              <div className="font-mono font-bold text-slate-900">
                {account.code} <span className="font-sans font-semibold">{account.name}</span>
              </div>
              <div className="text-[10px] text-slate-500">
                Cấp {account.level}
                {account.nature ? ` · ${account.nature}` : ''}
                {account.nameEn ? ` · ${account.nameEn}` : ''}
                {renamed ? ` · Tên theo chế độ kế toán: ${account.baseName}` : ''}
                {inactive ? (account.outside ? ' · Thông tư 99 đã bỏ, không chọn được cho chứng từ từ 2026' : ' · Ngừng theo dõi') : ''}
              </div>
              {editable && (
                <div className="mt-1 flex flex-wrap gap-2">
                  {account.level < 4 && account.code.length < 6 && (
                    <button type="button" disabled={saving} onClick={() => onAdd(account)} className="text-[10px] font-bold text-blue-700 inline-flex items-center gap-0.5">
                      <Plus className="w-3 h-3" /> Thêm cấp con
                    </button>
                  )}
                  <button type="button" disabled={saving} onClick={() => onRename(account)} className="text-[10px] font-bold text-slate-700">
                    Đổi tên
                  </button>
                  <button type="button" disabled={saving} onClick={() => onActive(account)} className="text-[10px] font-bold text-amber-800">
                    {inactive ? 'Dùng lại' : 'Ngừng theo dõi'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full h-fit ${account.origin === 'COMPANY' ? 'bg-blue-50 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
          {account.origin === 'COMPANY' ? 'Doanh nghiệp' : account.outside ? 'Chỉ Thông tư 200' : 'Thông tư 99'}
        </span>
      </div>
      {open &&
        node.children.map((child) => (
          <TreeBranch
            key={child.account.code}
            node={child}
            depth={depth + 1}
            query={query}
            manualOpen={manualOpen}
            editable={editable}
            saving={saving}
            onToggle={onToggle}
            onAdd={onAdd}
            onRename={onRename}
            onActive={onActive}
          />
        ))}
    </div>
  );
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
