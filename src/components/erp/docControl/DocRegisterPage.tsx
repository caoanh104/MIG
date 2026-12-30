import React, { useEffect, useMemo, useState } from 'react';
import { subscribeErpCollection } from '../../../lib/firebase';
import { useERP } from '../../../context/ERPContext';
import { viLabel } from '../../../lib/viLabels';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { stripVietnameseDiacritics } from '../../../utils/vietnamese';
import {
  formatViDate,
  hoChiMinhToday,
  isBroadUser,
  isDocBoard,
  listFilterStatus,
  ownerDisplay,
  type DocControlSettings,
  type DocEntity,
  type DocRegisterRecord,
  type DocRevisionRecord,
} from '../../../utils/docControl';
import type { LegalEntityId } from '../../../types/mig';
import { DocDetailPage } from './DocDetailPage';
import { DocApprovalsTab } from './DocApprovalsTab';
import { DocControlSettings as DocControlSettingsPanel } from './DocControlSettings';

const ENTITIES: DocEntity[] = ['MIG', 'MVN', 'MSG'];
const STATUS_FILTERS = ['', 'NO_REVISION', 'DRAFT', 'TRIAL', 'RELEASED', 'PENDING_EFFECTIVE', 'OBSOLETE'];

function readParams(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

function asEntity(value: string | null, fallback: DocEntity): DocEntity {
  return value === 'MIG' || value === 'MVN' || value === 'MSG' ? value : fallback;
}

export function DocRegisterPage({
  selectedEntity,
  onShowToast,
  onExportSubsystem,
}: {
  selectedEntity: LegalEntityId;
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
  onExportSubsystem?: () => void;
}) {
  const { currentUser } = useERP();
  const broad = isBroadUser(currentUser);
  const board = isDocBoard(currentUser);
  const preferred = ENTITIES.includes(selectedEntity as DocEntity)
    ? (selectedEntity as DocEntity)
    : currentUser?.entity === 'MVN' || currentUser?.entity === 'MSG' || currentUser?.entity === 'MIG'
      ? currentUser.entity
      : 'MIG';
  const initial = readParams();
  const [entity, setEntity] = useState<DocEntity>(asEntity(initial.get('entity'), preferred));
  const [query, setQuery] = useState(initial.get('q') || '');
  const [folder, setFolder] = useState(initial.get('folder') || '');
  const [status, setStatus] = useState(initial.get('status') || '');
  const [life, setLife] = useState(initial.get('life') || '');
  const [proposedOnly, setProposedOnly] = useState(initial.get('proposed') === '1');
  const [reviewDue, setReviewDue] = useState(initial.get('review') === '1');
  const [openCode, setOpenCode] = useState(initial.get('doc') || '');
  const [tab, setTab] = useState<'list' | 'approve' | 'settings'>(initial.get('tab') === 'settings' ? 'settings' : initial.get('tab') === 'approve' ? 'approve' : 'list');
  const [rows, setRows] = useState<DocRegisterRecord[]>([]);
  const [revisions, setRevisions] = useState<DocRevisionRecord[]>([]);
  const [settings, setSettings] = useState<DocControlSettings | null>(null);
  const [ready, setReady] = useState(false);
  const [extraOpen, setExtraOpen] = useState(() => Boolean(
    initial.get('life') ||
    initial.get('proposed') === '1' ||
    initial.get('review') === '1' ||
    (initial.get('entity') && initial.get('entity') !== preferred)
  ));

  useEffect(() => {
    setReady(false);
    const stopRegister = subscribeErpCollection<DocRegisterRecord>(
      'erp_doc_register',
      (items) => {
        setRows(items);
        setReady(true);
      },
      200,
      () => setReady(true),
      [{ field: 'entity', value: entity }]
    );
    const stopRevisions = subscribeErpCollection<DocRevisionRecord>(
      'erp_doc_revisions',
      setRevisions,
      500,
      undefined,
      [{ field: 'entity', value: entity }]
    );
    const stopSettings = subscribeErpCollection<DocControlSettings>(
      'erp_settings',
      (items) => setSettings(items.find((item) => item.kind === 'DOC_CONTROL') || null),
      20,
      undefined,
      [{ field: 'entity', value: entity }]
    );
    return () => {
      stopRegister();
      stopRevisions();
      stopSettings();
    };
  }, [entity]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('entity', entity);
    if (query.trim()) params.set('q', query.trim());
    if (folder) params.set('folder', folder);
    if (status) params.set('status', status);
    if (life) params.set('life', life);
    if (proposedOnly) params.set('proposed', '1');
    if (reviewDue) params.set('review', '1');
    if (openCode) params.set('doc', openCode);
    if (tab !== 'list') params.set('tab', tab);
    const next = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', next);
  }, [entity, query, folder, status, life, proposedOnly, reviewDue, openCode, tab]);

  const extraFilterCount = [life, proposedOnly, reviewDue, broad && entity !== preferred].filter(Boolean).length;
  const today = hoChiMinhToday();
  const folders = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) if (row.folderCode) set.add(row.folderCode);
    return [...set].sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = stripVietnameseDiacritics(query.trim()).toLowerCase();
    return rows.filter((row) => {
      if (folder && row.folderCode !== folder && !row.folderCode.startsWith(`${folder}.`) && row.folderGroup !== folder) return false;
      if (life && row.lifecycleClass !== life) return false;
      if (proposedOnly && !row.proposed) return false;
      if (reviewDue && (!row.nextReviewAt || row.nextReviewAt > today)) return false;
      const shown = listFilterStatus(row, revisions, today);
      if (status && shown !== status) return false;
      if (!needle) return true;
      const hay = stripVietnameseDiacritics(`${row.code} ${row.title}`).toLowerCase();
      return hay.includes(needle);
    }).sort((a, b) => a.code.localeCompare(b.code));
  }, [rows, revisions, query, folder, life, proposedOnly, reviewDue, status, today]);

  const opened = rows.find((row) => row.code.toLowerCase() === openCode.toLowerCase()) || null;

  const exportSheet = () => {
    void downloadXlsx(`tai-lieu-${entity}.xlsx`, [
      ['Mã', 'Tên', 'Thư mục', 'Phiên bản hiện hành', 'Trạng thái', 'Hiệu lực từ', 'Người phụ trách', 'Rà soát tiếp theo'],
      ...filtered.map((row) => {
        const current = revisions.find((rev) => rev.id === row.currentRevisionId);
        return [
          row.code,
          row.title,
          row.folderCode,
          row.currentRevLabel || '',
          viLabel(listFilterStatus(row, revisions, today)),
          current ? formatViDate(current.effectiveFrom) : '',
          ownerDisplay(settings, row.originalOwnerKey),
          formatViDate(row.nextReviewAt),
        ];
      }),
    ], { sheetName: 'Tài liệu' }).catch((error: unknown) => onShowToast?.(xlsxFailureMessage(error), 'error'));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Kiểm soát tài liệu kỹ thuật</h2>
          <p className="text-xs text-slate-500">Sổ đăng ký, phiên bản và tệp kỹ thuật theo pháp nhân.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" className={tabBtn(tab === 'list')} onClick={() => { setTab('list'); setOpenCode(''); }}>Danh mục</button>
          <button type="button" className={tabBtn(tab === 'approve')} onClick={() => setTab('approve')}>Chờ tôi duyệt</button>
          {board && <button type="button" className={tabBtn(tab === 'settings')} onClick={() => setTab('settings')}>Cài đặt</button>}
        </div>
      </div>

      {!settings && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Chưa cấu hình phân quyền tài liệu – liên hệ Ban Giám đốc.
        </div>
      )}

      {tab === 'approve' && (
        <DocApprovalsTab entity={entity} revisions={revisions} onShowToast={onShowToast} />
      )}
      {tab === 'settings' && board && (
        <DocControlSettingsPanel entity={entity} settings={settings} onShowToast={onShowToast} />
      )}
      {tab === 'list' && opened && (
        <DocDetailPage
          register={opened}
          revisions={revisions.filter((rev) => rev.docId === opened.id)}
          settings={settings}
          onBack={() => setOpenCode('')}
          onShowToast={onShowToast}
          onOpenCode={setOpenCode}
        />
      )}
      {tab === 'list' && !opened && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm mã hoặc tên, ví dụ KH-0"
              className="min-w-52 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select value={folder} onChange={(event) => setFolder(event.target.value)} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
              <option value="">Mọi thư mục</option>
              {folders.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
              {STATUS_FILTERS.map((item) => <option key={item || 'all'} value={item}>{item ? viLabel(item) : 'Mọi trạng thái'}</option>)}
            </select>
            <button type="button" onClick={exportSheet} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Xuất Excel</button>
          </div>
          <details
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
            open={extraOpen}
            onToggle={(event) => setExtraOpen(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-xs font-semibold text-slate-700">
              Bộ lọc thêm{extraFilterCount > 0 ? ` (${extraFilterCount} đang bật)` : ''}
            </summary>
            <div className="mt-2 flex flex-wrap gap-2">
              <select value={life} onChange={(event) => setLife(event.target.value)} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
                <option value="">Mọi loại vòng đời</option>
                {['CONTROLLED', 'RECORD', 'LIVING', 'REPORT'].map((item) => <option key={item} value={item}>{viLabel(item)}</option>)}
              </select>
              {broad && (
                <select value={entity} onChange={(event) => setEntity(event.target.value as DocEntity)} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
                  {ENTITIES.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              )}
              <label className="flex items-center gap-1 text-xs text-slate-600">
                <input type="checkbox" checked={proposedOnly} onChange={(event) => setProposedOnly(event.target.checked)} />
                Đề xuất bổ sung
              </label>
              <label className="flex items-center gap-1 text-xs text-slate-600">
                <input type="checkbox" checked={reviewDue} onChange={(event) => setReviewDue(event.target.checked)} />
                Đến hạn rà soát
              </label>
              {onExportSubsystem && (
                <button type="button" onClick={onExportSubsystem} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">
                  Xuất Excel phân hệ
                </button>
              )}
            </div>
          </details>
          {!ready ? <p className="text-sm text-slate-500">Đang tải sổ đăng ký…</p> : filtered.length === 0 ? (
            <p className="text-sm text-slate-600">Chưa có danh mục tài liệu. Người vận hành cần chạy script nạp danh mục.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    {['Mã', 'Tên', 'Thư mục', 'Phiên bản hiện hành', 'Trạng thái', 'Hiệu lực từ', 'Người phụ trách', 'Rà soát tiếp theo'].map((head) => (
                      <th key={head} className="px-2 py-2">{head}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const shown = listFilterStatus(row, revisions, today);
                    const current = revisions.find((rev) => rev.id === row.currentRevisionId);
                    return (
                      <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50">
                        <td className="px-2 py-2">
                          <button type="button" className="font-mono font-bold text-blue-800" onClick={() => setOpenCode(row.code)}>{row.code}</button>
                        </td>
                        <td className="px-2 py-2">{row.title}</td>
                        <td className="px-2 py-2 font-mono text-xs">{row.folderCode}</td>
                        <td className="px-2 py-2">{row.currentRevLabel || '—'}</td>
                        <td className="px-2 py-2"><span className={badge(shown)}>{viLabel(shown)}</span></td>
                        <td className="px-2 py-2">{current ? formatViDate(current.effectiveFrom) : '—'}</td>
                        <td className="px-2 py-2">{ownerDisplay(settings, row.originalOwnerKey) || '—'}</td>
                        <td className="px-2 py-2">{formatViDate(row.nextReviewAt) || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function tabBtn(active: boolean): string {
  return `rounded-lg px-3 py-1.5 ${active ? 'bg-blue-700 text-white' : 'border border-slate-300 text-slate-700'}`;
}

function badge(status: string): string {
  const tone = status === 'RELEASED' ? 'bg-emerald-100 text-emerald-800' :
    status === 'TRIAL' ? 'bg-blue-100 text-blue-800' :
    status === 'DRAFT' ? 'bg-slate-100 text-slate-700' :
    status === 'OBSOLETE' ? 'bg-rose-100 text-rose-800' :
    status === 'PENDING_EFFECTIVE' ? 'bg-amber-100 text-amber-900' :
    'bg-slate-50 text-slate-500';
  return `rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`;
}
