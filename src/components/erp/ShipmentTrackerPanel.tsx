import React, { useEffect, useMemo, useState } from 'react';
import { Ship, Plus, AlertTriangle } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../lib/firebase';
import { downloadCsv } from '../../utils/csv';
import { listEntityScope } from '../../utils/dutyRoles';
import {
  addIssue,
  applyStageUpdate,
  buildShipment,
  canWriteShipments,
  closeIssue,
  countByStage,
  DOC_KEYS,
  DOC_LABELS,
  isLate,
  MODE_LABELS,
  newShipmentIssue,
  openIssues,
  SHIPMENT_COLLECTION,
  SHIPMENT_KIND,
  STAGE_LABELS,
  stagesFor,
  stageUpdateIssue,
  type LegalEntity,
  type Shipment,
  type ShipmentDirection,
  type ShipmentMode,
  type ShipmentStage
} from '../../utils/shipments';

interface Props {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const vnd = (n: number) => (n ? `${Math.round(n).toLocaleString('vi-VN')} đ` : '');
const day = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const when = (iso: string) => (iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '');
const legal = (e: string | undefined): LegalEntity => (e === 'MVN' || e === 'MSG' ? e : 'MIG');

/** Theo dõi lô hàng xuất nhập khẩu: số bill, vị trí, về Việt Nam, tờ khai, thuế, thông quan, giao kho. */
const ShipmentTrackerPanel: React.FC<Props> = ({ onShowToast }) => {
  const { currentUser, recordAuditLog } = useERP();
  const [rows, setRows] = useState<Shipment[]>([]);
  const [direction, setDirection] = useState<ShipmentDirection>('NHAP');
  const [stageFilter, setStageFilter] = useState<'ALL' | 'ISSUES' | 'LATE' | ShipmentStage>('ALL');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scope = listEntityScope(currentUser);
  const writable = canWriteShipments(currentUser);
  const actor = currentUser?.fullName || 'Nhân sự MIG';
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    const constraints = [
      ...(scope ? [{ field: 'entity', value: scope }] : []),
      { field: 'kind', value: SHIPMENT_KIND }
    ];
    return subscribeErpCollection<Shipment>(SHIPMENT_COLLECTION, setRows, 500, undefined, constraints);
  }, [scope]);

  const ofDirection = useMemo(
    () => rows.filter((r) => r.direction === direction).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
    [rows, direction]
  );
  const counts = useMemo(() => countByStage(ofDirection), [ofDirection]);
  const shown = ofDirection.filter((r) =>
    stageFilter === 'ALL' ? true
      : stageFilter === 'ISSUES' ? openIssues(r) > 0
        : stageFilter === 'LATE' ? isLate(r, today)
          : r.stage === stageFilter
  );

  const save = async (record: Shipment, summary: string) => {
    setBusy(true);
    try {
      await saveErpDocument(SHIPMENT_COLLECTION, record);
      await recordAuditLog({ moduleCode: '08_MUA_HANG_GIA_CONG', action: 'CAP_NHAT_LO_HANG_XNK', targetCode: record.code, summary });
      onShowToast(summary, 'success');
      return true;
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được lô hàng.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(`lo-hang-${direction === 'XUAT' ? 'xuat' : 'nhap'}-khau.csv`, [
      ['Mã lô', 'Pháp nhân', 'Hàng hóa', direction === 'XUAT' ? 'Khách hàng' : 'Nhà cung cấp', 'Số PO', 'Hãng vận chuyển', 'Số bill', 'ETD', 'ETA', 'Bước', 'Vị trí', 'Số tờ khai', 'Thuế (đ)', 'Cước (đ)', 'Kho nhận', 'Vấn đề mở', 'Phụ trách'],
      ...ofDirection.map((r) => [r.code, r.entity, r.title, r.partner, r.poRefs, r.carrier, r.billNo, r.etd, r.eta, STAGE_LABELS[r.stage], r.currentLocation, r.declarationNo, r.taxVnd, r.freightVnd, r.warehouse, openIssues(r), r.owner])
    ]);
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Ship className="h-4 w-4 text-sky-600" /> Theo dõi lô hàng xuất nhập khẩu
          </h3>
          <p className="text-xs text-slate-500">
            Mỗi lô đi qua các bước: đã ship (số bill), vị trí hiện tại, về Việt Nam, mở tờ khai, nộp thuế và thông quan, giao kho. Mỗi lần cập nhật đều lưu nhật ký.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={exportCsv} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Xuất Excel (CSV)</button>
          {writable && (
            <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white">
              <Plus className="h-3.5 w-3.5" /> Thêm lô hàng
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 text-xs">
        {(['NHAP', 'XUAT'] as ShipmentDirection[]).map((d) => (
          <button key={d} type="button" onClick={() => { setDirection(d); setStageFilter('ALL'); }}
            className={`rounded-full px-3 py-1 font-bold ${direction === d ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
            {d === 'NHAP' ? 'Nhập khẩu' : 'Xuất khẩu'} ({rows.filter((r) => r.direction === d).length})
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-1.5 text-[11px]" aria-label="Lọc theo bước">
        <Chip on={stageFilter === 'ALL'} onClick={() => setStageFilter('ALL')}>Tất cả ({ofDirection.length})</Chip>
        {stagesFor(direction).map((s) => (
          <Chip key={s} on={stageFilter === s} onClick={() => setStageFilter(s)}>{STAGE_LABELS[s]} ({counts[s] || 0})</Chip>
        ))}
        <Chip on={stageFilter === 'LATE'} warn onClick={() => setStageFilter('LATE')}>Trễ ETA ({ofDirection.filter((r) => isLate(r, today)).length})</Chip>
        <Chip on={stageFilter === 'ISSUES'} warn onClick={() => setStageFilter('ISSUES')}>Có vấn đề ({ofDirection.filter((r) => openIssues(r) > 0).length})</Chip>
      </div>

      {direction === 'XUAT' && (
        <p className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
          Lô xuất giao khách theo đơn bán hàng đã theo dõi ở Lưu đồ đơn hàng (bước giao hàng). Ở đây dùng cho lô xuất khác: hàng mẫu, hàng gửi bảo hành, trả nhà cung cấp.
        </p>
      )}

      {creating && (
        <CreateForm direction={direction} defaultEntity={legal(scope || currentUser?.entity)} allowEntity={!scope} busy={busy}
          onCancel={() => setCreating(false)}
          onCreate={async (data) => {
            const issue = newShipmentIssue(data);
            if (issue) { onShowToast(issue, 'error'); return; }
            const record = buildShipment(data, actor, auth.currentUser?.uid || currentUser?.id || '', new Date().toISOString());
            if (await save(record, `Đã thêm lô hàng ${record.code}`)) setCreating(false);
          }} />
      )}

      {shown.length === 0 ? (
        <p className="text-xs text-slate-500">Chưa có lô hàng nào trong bộ lọc này.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
              <tr><th className="p-2">Mã lô</th><th className="p-2">Hàng hóa</th><th className="p-2">Số bill</th><th className="p-2">Vị trí / ETA</th><th className="p-2">Bước hiện tại</th><th className="p-2">Phụ trách</th><th className="p-2">Cập nhật</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <React.Fragment key={r.id}>
                  <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                    <td className="p-2 font-mono font-bold text-sky-700">{r.code}<div className="text-[10px] font-normal text-slate-400">{r.entity}</div></td>
                    <td className="p-2"><div className="font-semibold text-slate-800">{r.title}</div><div className="text-slate-500">{r.partner}{r.poRefs ? ` · PO ${r.poRefs}` : ''}</div></td>
                    <td className="p-2 font-mono">{r.billNo || '—'}<div className="font-sans text-[10px] text-slate-400">{r.carrier}</div></td>
                    <td className="p-2">{r.currentLocation || '—'}<div className={`text-[10px] ${isLate(r, today) ? 'font-bold text-rose-600' : 'text-slate-400'}`}>ETA {day(r.eta) || '?'}{isLate(r, today) ? ' · trễ' : ''}</div></td>
                    <td className="p-2"><span className="rounded bg-sky-50 px-2 py-0.5 font-semibold text-sky-800">{STAGE_LABELS[r.stage]}</span>
                      {openIssues(r) > 0 && <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-amber-700"><AlertTriangle className="h-3 w-3" />{openIssues(r)} vấn đề</div>}</td>
                    <td className="p-2">{r.owner}</td>
                    <td className="p-2 text-slate-500">{when(r.updatedAt)}</td>
                  </tr>
                  {openId === r.id && (
                    <tr><td colSpan={7} className="bg-slate-50 p-3">
                      <Detail shipment={r} writable={writable} busy={busy} actor={actor} onSave={save} onShowToast={onShowToast} />
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!writable && <p className="text-[11px] text-slate-500">Chỉ Phòng Mua hàng – Xuất nhập khẩu, Sản xuất và Ban Tổng Giám đốc nhập và sửa lô hàng. Phòng khác chỉ xem.</p>}
    </div>
  );
};

function Chip({ on, warn, onClick, children }: { on: boolean; warn?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`rounded-full border px-2.5 py-1 font-semibold ${on ? (warn ? 'border-amber-500 bg-amber-500 text-white' : 'border-sky-600 bg-sky-600 text-white') : 'border-slate-200 bg-white text-slate-600'}`}>
      {children}
    </button>
  );
}

function CreateForm({ direction, defaultEntity, allowEntity, busy, onCancel, onCreate }: {
  direction: ShipmentDirection; defaultEntity: LegalEntity; allowEntity: boolean; busy: boolean;
  onCancel: () => void;
  onCreate: (data: { direction: ShipmentDirection; entity: LegalEntity; title: string; partner: string; poRefs: string; carrier: string; mode: ShipmentMode; billNo: string; etd: string; eta: string; owner: string }) => void;
}) {
  const [f, setF] = useState({ entity: defaultEntity, title: '', partner: '', poRefs: '', carrier: '', mode: 'EXPRESS' as ShipmentMode, billNo: '', etd: '', eta: '', owner: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="grid grid-cols-1 gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 md:grid-cols-4"
      onSubmit={(e) => { e.preventDefault(); onCreate({ direction, ...f }); }}>
      <input aria-label="Mô tả hàng hóa" placeholder="Mô tả hàng hóa *" value={f.title} onChange={set('title')} className={`${input} md:col-span-2`} />
      <input aria-label={direction === 'XUAT' ? 'Khách hàng' : 'Nhà cung cấp'} placeholder={direction === 'XUAT' ? 'Khách hàng *' : 'Nhà cung cấp *'} value={f.partner} onChange={set('partner')} className={input} />
      <input aria-label="Số PO" placeholder="Số PO liên quan" value={f.poRefs} onChange={set('poRefs')} className={input} />
      <input aria-label="Hãng vận chuyển" placeholder="Hãng vận chuyển / forwarder" value={f.carrier} onChange={set('carrier')} className={input} />
      <select aria-label="Hình thức vận chuyển" value={f.mode} onChange={set('mode')} className={input}>
        {(Object.keys(MODE_LABELS) as ShipmentMode[]).map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
      </select>
      <input aria-label="Số bill" placeholder="Số bill (nếu đã có)" value={f.billNo} onChange={set('billNo')} className={input} />
      <input aria-label="Người phụ trách" placeholder="Người phụ trách (mặc định là tôi)" value={f.owner} onChange={set('owner')} className={input} />
      <label className="text-[11px] text-slate-600">Ngày đi (ETD)<input type="date" aria-label="Ngày đi" value={f.etd} onChange={set('etd')} className={input} /></label>
      <label className="text-[11px] text-slate-600">Ngày dự kiến về (ETA)<input type="date" aria-label="Ngày dự kiến về" value={f.eta} onChange={set('eta')} className={input} /></label>
      {allowEntity && (
        <label className="text-[11px] text-slate-600">Pháp nhân<select aria-label="Pháp nhân" value={f.entity} onChange={set('entity')} className={input}>
          {(['MIG', 'MVN', 'MSG'] as LegalEntity[]).map((e) => <option key={e} value={e}>{e}</option>)}
        </select></label>
      )}
      <div className="flex items-end gap-2">
        <button disabled={busy} className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Lưu lô hàng</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">Hủy</button>
      </div>
    </form>
  );
}

function Detail({ shipment, writable, busy, actor, onSave, onShowToast }: {
  shipment: Shipment; writable: boolean; busy: boolean; actor: string;
  onSave: (record: Shipment, summary: string) => Promise<boolean>;
  onShowToast: Props['onShowToast'];
}) {
  const order = stagesFor(shipment.direction);
  const next = order[Math.min(order.indexOf(shipment.stage) + 1, order.length - 1)];
  const [u, setU] = useState({ stage: next as ShipmentStage, location: '', note: '', billNo: '', declarationNo: '', taxVnd: '', warehouse: '' });
  const [issue, setIssue] = useState({ text: '', owner: '' });
  const [costs, setCosts] = useState({ freightVnd: String(shipment.freightVnd || ''), otherCostVnd: String(shipment.otherCostVnd || '') });
  const now = () => new Date().toISOString();
  const set = (k: keyof typeof u) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setU({ ...u, [k]: e.target.value });
  const num = (s: string) => Number(String(s).replace(/[^\d]/g, '')) || 0;

  return (
    <div className="grid grid-cols-1 gap-4 text-xs lg:grid-cols-3">
      <div className="space-y-2 lg:col-span-2">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-white p-3 md:grid-cols-4">
          <Field k="Hình thức" v={MODE_LABELS[shipment.mode]} />
          <Field k="Ngày đi" v={day(shipment.etd)} />
          <Field k="Số tờ khai" v={shipment.declarationNo} />
          <Field k="Thuế" v={vnd(shipment.taxVnd)} />
          <Field k="Cước vận chuyển" v={vnd(shipment.freightVnd)} />
          <Field k="Chi phí khác" v={vnd(shipment.otherCostVnd)} />
          <Field k="Kho nhận" v={shipment.warehouse} />
          <Field k="Người tạo" v={shipment.createdBy} />
        </div>

        {writable && (
          <form className="space-y-2 rounded-lg border border-sky-200 bg-white p-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const problem = stageUpdateIssue(shipment, u);
              if (problem) { onShowToast(problem, 'error'); return; }
              const record = applyStageUpdate(shipment, u, actor, now());
              if (await onSave(record, `${shipment.code}: ${STAGE_LABELS[u.stage]}`)) {
                const after = order[Math.min(order.indexOf(u.stage) + 1, order.length - 1)];
                setU({ stage: after, location: '', note: '', billNo: '', declarationNo: '', taxVnd: '', warehouse: '' });
              }
            }}>
            <div className="font-bold text-slate-800">Cập nhật bước / vị trí</div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              <select aria-label="Bước mới" value={u.stage} onChange={set('stage')} className={input}>
                {order.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
              </select>
              <input aria-label="Vị trí hiện tại" placeholder="Vị trí hiện tại (vd: Hong Kong, sân bay Nội Bài)" value={u.location} onChange={set('location')} className={`${input} md:col-span-2`} />
              {!shipment.billNo && <input aria-label="Số bill mới" placeholder="Số bill (AWB / B/L)" value={u.billNo} onChange={set('billNo')} className={input} />}
              <input aria-label="Số tờ khai" placeholder={shipment.declarationNo ? `Tờ khai ${shipment.declarationNo}` : 'Số tờ khai (khi mở tờ khai)'} value={u.declarationNo} onChange={set('declarationNo')} className={input} />
              <input aria-label="Tiền thuế" placeholder="Tiền thuế (đồng)" value={u.taxVnd} onChange={set('taxVnd')} className={input} />
              <input aria-label="Kho nhận hàng" placeholder={shipment.warehouse ? `Kho ${shipment.warehouse}` : 'Kho nhận hàng (khi giao kho)'} value={u.warehouse} onChange={set('warehouse')} className={input} />
              <input aria-label="Ghi chú cập nhật" placeholder="Ghi chú" value={u.note} onChange={set('note')} className={`${input} md:col-span-2`} />
            </div>
            <button disabled={busy} className="rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">Lưu cập nhật</button>
          </form>
        )}

        <div className="rounded-lg bg-white p-3">
          <div className="mb-1 font-bold text-slate-800">Nhật ký lô hàng</div>
          <ol className="space-y-1">
            {[...shipment.log].reverse().map((l, i) => (
              <li key={i} className="border-l-2 border-sky-300 pl-2">
                <span className="font-semibold">{STAGE_LABELS[l.stage]}</span>
                {l.location ? ` · ${l.location}` : ''}{l.note ? ` · ${l.note}` : ''}
                <span className="text-slate-400"> · {l.by} · {when(l.at)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="space-y-3">
        <div className="rounded-lg bg-white p-3">
          <div className="mb-1 font-bold text-slate-800">Chứng từ đã có</div>
          {DOC_KEYS.map((k) => (
            <label key={k} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" disabled={!writable || busy} checked={Boolean(shipment.docs?.[k])}
                onChange={(e) => onSave({ ...shipment, docs: { ...shipment.docs, [k]: e.target.checked }, updatedAt: now() }, `${shipment.code}: ${DOC_LABELS[k]} ${e.target.checked ? 'đã có' : 'chưa có'}`)} />
              {DOC_LABELS[k]}
            </label>
          ))}
        </div>

        {writable && (
          <form className="space-y-1 rounded-lg bg-white p-3" onSubmit={(e) => {
            e.preventDefault();
            onSave({ ...shipment, freightVnd: num(costs.freightVnd), otherCostVnd: num(costs.otherCostVnd), updatedAt: now() }, `${shipment.code}: cập nhật chi phí`);
          }}>
            <div className="font-bold text-slate-800">Chi phí</div>
            <input aria-label="Cước vận chuyển" placeholder="Cước vận chuyển (đồng)" value={costs.freightVnd} onChange={(e) => setCosts({ ...costs, freightVnd: e.target.value })} className={input} />
            <input aria-label="Chi phí khác" placeholder="Phí khác: lưu kho, nâng hạ, dịch vụ HQ (đồng)" value={costs.otherCostVnd} onChange={(e) => setCosts({ ...costs, otherCostVnd: e.target.value })} className={input} />
            <button disabled={busy} className="rounded-lg border border-slate-300 px-3 py-1 font-bold">Lưu chi phí</button>
          </form>
        )}

        <div className="rounded-lg bg-white p-3">
          <div className="mb-1 font-bold text-slate-800">Vấn đề phát sinh</div>
          {(shipment.issues || []).length === 0 && <p className="text-slate-500">Chưa có.</p>}
          <ul className="space-y-1">
            {(shipment.issues || []).map((i) => (
              <li key={i.id} className={i.status === 'MO' ? 'text-amber-800' : 'text-slate-400 line-through'}>
                {i.text} <span className="text-slate-400">· {i.owner}</span>
                {writable && i.status === 'MO' && (
                  <button type="button" disabled={busy} className="ml-2 font-bold text-emerald-700 no-underline"
                    onClick={() => onSave(closeIssue(shipment, i.id, now()), `${shipment.code}: đã xử lý vấn đề`)}>Đã xử lý</button>
                )}
              </li>
            ))}
          </ul>
          {writable && (
            <form className="mt-2 space-y-1" onSubmit={async (e) => {
              e.preventDefault();
              if (!issue.text.trim()) return;
              if (await onSave(addIssue(shipment, issue.text, issue.owner, actor, now()), `${shipment.code}: ghi vấn đề mới`)) setIssue({ text: '', owner: '' });
            }}>
              <input aria-label="Vấn đề mới" placeholder="Vấn đề (vd: sai mã HS, thiếu C/O, hàng chậm)" value={issue.text} onChange={(e) => setIssue({ ...issue, text: e.target.value })} className={input} />
              <input aria-label="Người xử lý" placeholder="Người xử lý" value={issue.owner} onChange={(e) => setIssue({ ...issue, owner: e.target.value })} className={input} />
              <button disabled={busy} className="rounded-lg border border-amber-400 px-3 py-1 font-bold text-amber-800">Ghi vấn đề</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ k, v }: { k: string; v: string }) {
  return <div><div className="text-[10px] uppercase text-slate-400">{k}</div><div className="font-semibold text-slate-800">{v || '—'}</div></div>;
}

export default ShipmentTrackerPanel;
