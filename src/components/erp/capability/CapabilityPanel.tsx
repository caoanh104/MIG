import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Award, Download, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { readCapability, writeCapability } from '../../../lib/capabilityApi';
import { openLibraryFile } from '../../../lib/libraryApi';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import {
  expiringDocs, inEntity, SEED_CERTS, tenderRows, validityLabel, viDay, viDayOf, visibleSeeds, type SeedCert,
} from '../../../utils/capabilityRecords';
import {
  CAPABILITY_CATEGORIES,
  CATEGORY_LABELS,
  EXPIRY_WARN_DAYS,
  REASON_MAX,
  REASON_MIN,
  validityOf,
  vnToday,
  type CapabilityDoc,
  type CapabilityEvent,
  type CapabilityFile,
  type CapabilityReadResult,
  type CapabilityVersion,
} from '../../../../functions/src/capability';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import { RejectReasonDialog } from '../RejectReasonDialog';
import { CapabilityForm, type FormTarget } from './CapabilityForm';

interface Props {
  selectedEntity: string;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const ghost = 'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-400';
const KIND_LABELS = { NEW: 'Hồ sơ mới', EDIT: 'Sửa hồ sơ đang dùng', RENEW: 'Bản cấp lại' } as const;
const ACTION_LABELS: Record<CapabilityEvent['action'], string> = { SUBMIT: 'Gửi duyệt', AMEND: 'Sửa bản chờ duyệt', APPROVE: 'Duyệt', REJECT: 'Trả lại' };
const VALIDITY_STYLE = {
  NO_EXPIRY: 'bg-slate-100 text-slate-700', VALID: 'bg-emerald-100 text-emerald-800',
  EXPIRING: 'bg-amber-100 text-amber-900', EXPIRED: 'bg-red-100 text-red-800',
} as const;
const when = (iso: string) => (iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }) : '');

const expiryText = (v: CapabilityVersion) => (v.noExpiry ? 'Không thời hạn' : viDay(v.expiresOn));

/** Từng dòng nội dung; có `before` thì ghi rõ ô nào khác bản đang dùng. */
const Details: React.FC<{ v: CapabilityVersion; before?: CapabilityVersion | null; onOpen: (file: CapabilityFile) => void }> = ({ v, before, onOpen }) => {
  const rows: Array<[string, string, string | undefined]> = [
    ['Tên', v.title, before?.title],
    ['Loại', CATEGORY_LABELS[v.category], before ? CATEGORY_LABELS[before.category] : undefined],
    ['Số hiệu', v.certNumber || 'Không có', before ? before.certNumber || 'Không có' : undefined],
    ['Nơi cấp', v.issuer, before?.issuer],
    ['Ngày cấp', viDay(v.issuedOn), before ? viDay(before.issuedOn) : undefined],
    ['Ngày hết hạn', expiryText(v), before ? expiryText(before) : undefined],
    ['Phạm vi', v.scope || 'Chưa ghi', before ? before.scope || 'Chưa ghi' : undefined],
  ];
  const fileChanged = before && (before.file?.path || '') !== (v.file?.path || '');
  return (
    <dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 text-xs">
      {rows.map(([name, value, old]) => (
        <React.Fragment key={name}>
          <dt className="text-slate-500">{name}</dt>
          <dd className="whitespace-pre-wrap break-words text-slate-900">
            {value}
            {old !== undefined && old !== value && <span className="ml-1 text-amber-800">(đang dùng: {old})</span>}
          </dd>
        </React.Fragment>
      ))}
      <dt className="text-slate-500">Bản scan</dt>
      <dd>
        {v.file ? <button type="button" onClick={() => onOpen(v.file!)} className="break-all text-left font-semibold text-blue-700 underline">{v.file.name}</button> : <span className="text-amber-800">Chưa đính kèm</span>}
        {fileChanged && <span className="ml-1 text-amber-800">(khác tệp đang dùng)</span>}
      </dd>
    </dl>
  );
};

/** Mục 18: hồ sơ năng lực do Văn phòng thêm, Ban Tổng Giám đốc duyệt; thẻ có sẵn; xuất hồ sơ thầu. */
const CapabilityPanel: React.FC<Props> = ({ selectedEntity, onShowToast }) => {
  const { recordAuditLog } = useERP();
  const uid = auth.currentUser?.uid || '';
  const [data, setData] = useState<CapabilityReadResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FormTarget | null>(null);
  const [approving, setApproving] = useState<CapabilityDoc | null>(null);
  const [rejecting, setRejecting] = useState<CapabilityDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const today = vnToday(Date.now());

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await readCapability());
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được hồ sơ năng lực.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload, uid]);

  const docs = (data?.docs || []).filter((d) => inEntity(d, selectedEntity));
  // Việc chờ duyệt không ẩn theo bộ lọc pháp nhân: Ban TGĐ mở từ phân hệ 19 phải thấy đúng hồ sơ. Thẻ có ghi pháp nhân.
  const drafts = (data?.docs || []).filter((d) => d.draft).sort((a, b) => a.draft!.state.localeCompare(b.draft!.state) || a.draft!.submittedAt.localeCompare(b.draft!.submittedAt));
  const official = docs.filter((d) => d.current);
  const q = search.trim().toLowerCase();
  const shown = official
    .filter((d) => !category || d.current!.category === category)
    .filter((d) => !q || [d.current!.title, d.current!.certNumber, d.current!.issuer, d.current!.scope].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => a.current!.title.localeCompare(b.current!.title, 'vi'));
  const warnings = expiringDocs(docs, today);
  const seeds = visibleSeeds(data?.replacedSeeds || []);
  const canEdit = (d: CapabilityDoc) => !!data?.entities.includes(d.entity);

  const openFile = async (d: CapabilityDoc, file: CapabilityFile) => {
    try {
      await openLibraryFile(file.fileId, file.path, d.id);
    } catch (e) {
      onShowToast(e instanceof Error ? e.message : 'Không mở được tệp.', 'error');
    }
  };

  const decide = async (d: CapabilityDoc, decision: 'APPROVE' | 'REJECT', reason: string) => {
    setBusy(true);
    try {
      await writeCapability({ action: 'decide', id: d.id, ifMatch: d.updatedAt, decision, reason });
      onShowToast(decision === 'APPROVE' ? 'Đã duyệt. Hồ sơ này là bản chính thức.' : 'Đã trả lại cho Văn phòng.', 'success');
      void recordAuditLog({
        moduleCode: '18_HO_SO_NANG_LUC', action: decision === 'APPROVE' ? 'DUYET_HO_SO_NANG_LUC' : 'TRA_LAI_HO_SO_NANG_LUC',
        targetId: d.id, targetCode: (d.draft?.certNumber || d.id).slice(0, 60), summary: decision === 'APPROVE' ? 'Duyệt hồ sơ năng lực' : 'Trả lại hồ sơ năng lực', entity: d.entity,
      }).catch(() => undefined);
    } catch (e) {
      onShowToast(e instanceof Error ? e.message : 'Không thực hiện được.', 'error');
    } finally {
      setApproving(null);
      setRejecting(null);
      setBusy(false);
      void reload();
    }
  };

  const exportTender = async () => {
    if (!data) { onShowToast(error || 'Đang tải hồ sơ. Thử lại sau giây lát.', 'error'); return; }
    if (!official.length) { onShowToast('Chưa có hồ sơ nào được Ban Tổng Giám đốc duyệt nên chưa xuất được.', 'info'); return; }
    try {
      await downloadXlsx('ho-so-thau.xlsx', tenderRows(official, today), { sheetName: 'Hồ sơ thầu' });
      const expired = official.filter((d) => validityOf(d.current!, today).state === 'EXPIRED').length;
      onShowToast(expired ? `Đã tải hồ sơ thầu. Có ${expired} hồ sơ đã hết hạn, xem cột Tình trạng.` : 'Đã tải hồ sơ thầu dạng Excel.', expired ? 'info' : 'success');
    } catch (e) {
      onShowToast(xlsxFailureMessage(e), 'error');
    }
  };

  /** Hồ sơ mà thẻ có sẵn đang được cập nhật (chưa duyệt). */
  const seedDraft = (seed: SeedCert) => (data?.docs || []).find((d) => d.seedKey === seed.key && d.draft);
  const seedGroup = (group: SeedCert['group'], title: string, icon: React.ReactNode, tagColor: string) => {
    const items = seeds.filter((s) => s.group === group);
    if (!items.length) return null;
    return (
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-5 text-xs">
        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">{icon}{title}</h4>
        <div className="space-y-2">
          {items.map((s) => {
            const pending = seedDraft(s);
            return (
              <div key={s.key} data-seed={s.key} className="space-y-0.5 rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900">{s.title}</strong>
                  <span className={`text-right font-mono font-bold ${tagColor}`}>{s.tag}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>{s.detail}</span>
                  {pending ? <span className="font-semibold text-amber-800">{pending.draft!.state === 'PENDING' ? 'Bản cập nhật chờ duyệt' : 'Bản cập nhật bị trả lại'}</span>
                    : data?.lockedSeeds.includes(s.key) ? <span>Pháp nhân khác đang cập nhật</span>
                    : data?.canSubmit && <button type="button" onClick={() => setForm({ mode: 'SEED', seed: s })} className={ghost}>Cập nhật</button>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Hồ Sơ Năng Lực, Bản Quyền & Chứng Nhận Hợp Chuẩn - Hợp Quy</h3>
          <p className="text-xs text-slate-500">Phòng Hành chính - Văn phòng thêm và cập nhật, Ban Tổng Giám đốc duyệt. Hồ sơ thầu chỉ lấy hồ sơ đã duyệt.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void reload()} disabled={loading} className={`${ghost} flex items-center gap-1.5`}><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Tải lại</button>
          {data?.canSubmit && (
            <button type="button" onClick={() => setForm({ mode: 'NEW' })} className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"><Plus className="h-4 w-4" /> Thêm hồ sơ năng lực</button>
          )}
          <button type="button" onClick={() => void exportTender()} className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"><Download className="h-4 w-4" /> Xuất Hồ Sơ Thầu (Excel)</button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}

      {warnings.length > 0 && (
        <section aria-label="Cảnh báo hết hạn" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <h4 className="flex items-center gap-1.5 font-bold"><AlertTriangle className="h-4 w-4" /> Cần gia hạn hoặc cấp lại (hết hạn hoặc còn không quá {EXPIRY_WARN_DAYS} ngày)</h4>
          <ul className="mt-2 space-y-1">
            {warnings.map((d) => (
              <li key={d.id}>
                <strong>{d.current!.title}</strong> ({d.entity}): <span className={validityOf(d.current!, today).state === 'EXPIRED' ? 'font-bold text-red-700' : 'font-semibold'}>{validityLabel(d.current!, today)}</span>
                {d.draft?.state === 'PENDING' && ' · đã có bản mới chờ duyệt'}
              </li>
            ))}
          </ul>
        </section>
      )}

      {drafts.length > 0 && (
        <section aria-label="Hồ sơ chờ duyệt" className="space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Chờ duyệt và bị trả lại ({drafts.length})</h4>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {drafts.map((d) => {
              const v = d.draft!;
              const own = v.authorIds.some((id) => data?.myIds.includes(id));
              const seed = SEED_CERTS.find((s) => s.key === d.seedKey);
              return (
                <article key={d.id} data-cap={d.id} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${v.state === 'PENDING' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'}`}>{v.state === 'PENDING' ? 'Chờ duyệt' : 'Bị trả lại'}</span>
                    <span className="font-semibold text-slate-600">{KIND_LABELS[v.kind]} · {d.entity}</span>
                  </div>
                  <Details v={v} before={d.current} onOpen={(file) => void openFile(d, file)} />
                  {seed && !d.current && <p className="text-slate-600">Duyệt xong sẽ thay cho thẻ có sẵn: {seed.title}.</p>}
                  {v.changeNote && <p className="whitespace-pre-wrap text-slate-600">Ghi chú: {v.changeNote}</p>}
                  <p className="text-slate-500">{v.submittedBy} gửi lúc {when(v.submittedAt)}</p>
                  {v.state === 'REJECTED' && <p className="whitespace-pre-wrap rounded-lg bg-rose-50 p-2 text-rose-800">{v.rejectedBy} trả lại lúc {when(v.rejectedAt)}: {v.rejectReason}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    {v.state === 'PENDING' && data?.canDecide && (!own || data.supreme) && (
                      <>
                        <button type="button" disabled={busy} onClick={() => setApproving(d)} className="rounded-lg bg-emerald-600 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-50">Duyệt</button>
                        <button type="button" disabled={busy} onClick={() => setRejecting(d)} className={ghost}>Trả lại</button>
                      </>
                    )}
                    {v.state === 'PENDING' && data?.canDecide && own && !data.supreme && <span className="text-slate-500">Không tự duyệt hồ sơ do mình gửi.</span>}
                    {canEdit(d) && <button type="button" disabled={busy} onClick={() => setForm({ mode: 'EDIT', doc: d })} className={ghost}>{v.state === 'REJECTED' ? 'Sửa và trình lại' : 'Sửa bản chờ duyệt'}</button>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section aria-label="Hồ sơ chính thức" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">Hồ sơ đã duyệt ({official.length})</h4>
          {official.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              <select aria-label="Lọc theo loại" value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-300 bg-white p-1.5">
                <option value="">Mọi loại</option>
                {CAPABILITY_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
              </select>
              <input aria-label="Tìm hồ sơ" placeholder="Tìm tên, số hiệu, nơi cấp" value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-lg border border-slate-300 bg-white p-1.5" />
            </div>
          )}
        </div>
        {!data && loading ? <p className="text-xs text-slate-500">Đang tải hồ sơ…</p>
          : data && !official.length ? <p className="text-xs text-slate-500">Chưa có hồ sơ nào được duyệt.{data.canSubmit ? ' Bấm Thêm hồ sơ năng lực, hoặc Cập nhật trên thẻ có sẵn bên dưới.' : ''}</p>
            : data && !shown.length ? <p className="text-xs text-slate-500">Không có hồ sơ nào khớp.</p> : null}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {shown.map((d) => {
            const c = d.current!;
            return (
              <article key={d.id} data-cap={d.id} className="space-y-3 rounded-xl border border-slate-200 p-4 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">Đã duyệt</span>
                  <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${VALIDITY_STYLE[validityOf(c, today).state]}`}>{validityLabel(c, today)}</span>
                  <span className="font-semibold text-slate-600">{d.entity}</span>
                </div>
                <Details v={c} onOpen={(file) => void openFile(d, file)} />
                <p className="text-slate-500">{c.submittedBy ? `${c.submittedBy} gửi, ` : ''}{c.approvedBy} duyệt ngày {viDayOf(c.approvedAt)}</p>
                <div className="flex flex-wrap gap-2">
                  {canEdit(d) && !d.draft && (
                    <>
                      <button type="button" onClick={() => setForm({ mode: 'EDIT', doc: d })} className={ghost}>Sửa</button>
                      <button type="button" onClick={() => setForm({ mode: 'RENEW', doc: d })} className={ghost}>Gửi bản cấp lại</button>
                    </>
                  )}
                  {d.draft && <span className="self-center font-semibold text-amber-800">{d.draft.state === 'PENDING' ? 'Có bản mới chờ duyệt' : 'Bản mới bị trả lại'}</span>}
                  {d.history.length > 0 && <button type="button" aria-expanded={openId === d.id} onClick={() => setOpenId(openId === d.id ? '' : d.id)} className={ghost}>Lịch sử</button>}
                </div>
                {openId === d.id && (
                  <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                    <ul className="space-y-1">
                      {[...d.history].reverse().map((h, i) => (
                        <li key={`${h.at}-${i}`}>{when(h.at)} · {h.by} · {ACTION_LABELS[h.action]} bản {h.rev}{h.note ? `: ${h.note}` : ''}</li>
                      ))}
                    </ul>
                    {[...d.past].reverse().map((p) => (
                      <div key={p.rev} className="border-t border-slate-200 pt-2">
                        <p className="mb-1 font-bold text-slate-700">Bản {p.rev}, thay ngày {viDayOf(p.replacedAt || '')}</p>
                        <Details v={p} onOpen={(file) => void openFile(d, file)} />
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {seeds.length > 0 && (
        <section aria-label="Chứng nhận có sẵn" className="space-y-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Chứng nhận có sẵn trong phần mềm</h4>
            <p className="text-xs text-slate-500">Dữ liệu nhập sẵn, chưa được đối chiếu và duyệt trên hệ thống nên không đưa vào hồ sơ thầu.</p>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {seedGroup('COPYRIGHT', 'Văn Bằng Bảo Hộ Quyền Tác Giả Phần Mềm', <Award className="h-4 w-4 text-purple-600" />, 'text-blue-700')}
            {seedGroup('STANDARD', 'Chứng Nhận Hợp Chuẩn & Hợp Quy Thiết Bị', <ShieldCheck className="h-4 w-4 text-emerald-600" />, 'text-emerald-700')}
          </div>
        </section>
      )}

      {form && data && (
        <CapabilityForm
          target={form}
          entities={data.entities}
          defaultEntity={data.entities.find((e) => e === selectedEntity) || data.entities[0]}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); void reload(); }}
          onShowToast={onShowToast}
        />
      )}
      <ConfirmDialog
        open={!!approving}
        title="Duyệt hồ sơ năng lực"
        message={approving ? `Duyệt "${approving.draft?.title}"${approving.current ? ' và thay bản đang dùng' : ''}? Hồ sơ này sẽ là bản chính thức và được đưa vào hồ sơ thầu.` : ''}
        confirmLabel="Duyệt"
        busy={busy}
        onClose={() => setApproving(null)}
        onConfirm={() => { if (approving) void decide(approving, 'APPROVE', ''); }}
      />
      <RejectReasonDialog
        open={!!rejecting}
        title="Trả lại hồ sơ năng lực"
        message={rejecting ? `"${rejecting.draft?.title}" sẽ trả về Phòng Hành chính - Văn phòng để sửa và trình lại.` : ''}
        fieldLabel={`Lý do trả lại (ít nhất ${REASON_MIN} ký tự)`}
        minLength={REASON_MIN}
        maxLength={REASON_MAX}
        confirmLabel="Trả lại"
        busy={busy}
        onClose={() => setRejecting(null)}
        onConfirm={(reason) => { if (rejecting) void decide(rejecting, 'REJECT', reason); }}
      />
    </div>
  );
};

export default CapabilityPanel;
