/**
 * Lưu đồ V10.03 giai đoạn VI–VII (đơn MIG/MVN) và VII–IX (đơn R&D), trên một hợp đồng đã có kế hoạch duyệt:
 * 1. Ban Công nghệ chốt BOM (người chốt, ngày, phiên bản; chốt rồi thì khóa, sửa phải mở phiên bản mới có lý do / ECN).
 * 2. Tải kế hoạch sản xuất so với công suất.
 * 3. Phiếu bàn giao Sản xuất / Ban CN → Kinh doanh, Kinh doanh nhận, hai bên nghiệm thu nội bộ.
 * 4. Hao phí hàng lỗi.
 * 5. Đơn R&D: phiếu chuyển giao thiết kế và trạng thái từng mốc.
 * Ghi qua hàm máy chủ writeOrderFlow; nút ở đây chỉ để hiển thị, quyền thật xét ở máy chủ.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../common/Modal';
import { useERP } from '../../context/ERPContext';
import { auth, subscribeErpCollection } from '../../lib/firebase';
import { useOrderFlow, writeOrderFlow, type FlowWriteInput } from '../../lib/orderFlowApi';
import type { ERPContract, ERPUserAccount, ExecutionPlan } from '../../types/erp';
import { bomLinesFromContractItems } from '../../utils/projectBom';
import { isPlainEcn } from '../../utils/ecnKinds';
import { isRdOrderType } from '../../utils/rdOrder';
import { contractOrderQuantity, isRdTemplatePlan, planLoadSummary, RD_PHASE_LABELS, RD_STEP_LABELS } from '../../utils/productionPlan';
import {
  BOM_STATUS_LABELS,
  defectWaste,
  HANDOVER_STATUS_LABELS,
  parseDocLines,
  RD_TRANSFER_STATUS_LABELS,
  type FlowBom,
  type FlowBomLine,
  type FlowHandover,
  type FlowRdProgress
} from '../../utils/orderWaste';
import {
  canAcceptSide,
  canEditBom,
  canLockBom,
  canReceiveHandover,
  canSendHandover,
  canUpdateRdStep,
  type Who
} from '../../../functions/src/orderFlow';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

interface LotRow {
  id: string;
  lotCode: string;
  quantityAccepted: number;
  quantityRejected: number;
  boardQuality?: unknown;
}

function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

function when(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(date);
}

export function whoFromUser(user: ERPUserAccount | null | undefined, uid: string): Who {
  return {
    uid,
    admin: user?.role === 'SUPREME_ADMIN',
    actor: user ? (user as unknown as Record<string, unknown>) : null
  };
}

const DEPT_LABELS: Record<string, string> = {
  KHOI_SAN_XUAT_MES: 'Sản xuất',
  KHOI_RD_CONG_NGHE: 'Ban Công nghệ',
  PHONG_KINH_DOANH: 'Phòng Kinh doanh',
  PHONG_QA_QC: 'QA/QC',
  BAN_TONG_GIAM_DOC: 'Ban TGĐ'
};

export default function OrderFlowDialog({
  contract,
  plan,
  onClose,
  onToast
}: {
  contract: ERPContract;
  plan: ExecutionPlan;
  onClose: () => void;
  onToast: Toast;
}) {
  const { currentUser } = useERP();
  const flow = useOrderFlow(contract.id);
  const [lots, setLots] = useState<LotRow[]>([]);
  const [busy, setBusy] = useState(false);
  // Mã đăng nhập, không phải mã hồ sơ: máy chủ so với người giao để chặn tự nhận phiếu của mình.
  const who = whoFromUser(currentUser, auth.currentUser?.uid || currentUser?.id || '');
  const rd = isRdOrderType(plan.orderType || contract.orderType);

  useEffect(
    () =>
      subscribeErpCollection<LotRow>('erp_order_lots', setLots, 80, undefined, [
        { field: 'entity', value: contract.entity },
        { field: 'planId', value: plan.id }
      ]),
    [contract.entity, plan.id]
  );

  const run = async (input: FlowWriteInput, ok: string): Promise<boolean> => {
    setBusy(true);
    try {
      await writeOrderFlow(input);
      onToast(ok, 'success');
      flow.reload();
      return true;
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Không lưu được.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const shared = { contract, plan, who, busy, run };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="max-h-[88vh] w-full max-w-3xl space-y-4 overflow-auto rounded-2xl bg-white p-5 text-xs text-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">BOM, bàn giao nội bộ, hao phí — {contract.code}</h4>
            <p className="text-slate-500">
              {contract.entity} · Lưu đồ giai đoạn VI–VII{rd ? ' (đơn R&D: chuyển giao thiết kế, tiến độ mốc)' : ''}.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5">
            Đóng
          </button>
        </div>
        {!flow.loaded && <p className="text-slate-500">Đang tải hồ sơ...</p>}
        {flow.error && <p className="rounded-lg bg-amber-50 p-2 text-amber-800">{flow.error}</p>}
        {flow.loaded && !flow.unavailable && (
          <>
            <BomSection {...shared} bom={flow.bom} />
            <LoadSection contract={contract} plan={plan} />
            {rd && <RdSection {...shared} handovers={flow.handovers} progress={flow.progress} />}
            <HandoverSection {...shared} lots={lots} handovers={flow.handovers} />
            <WasteSection lots={lots} bom={flow.bom} />
          </>
        )}
      </div>
    </Modal>
  );
}

interface Shared {
  contract: ERPContract;
  plan: ExecutionPlan;
  who: Who;
  busy: boolean;
  run: (input: FlowWriteInput, ok: string) => Promise<boolean>;
}

// ---- 1. BOM ----

function BomSection({ contract, who, busy, run, bom }: Shared & { bom: FlowBom | null }) {
  const { deploymentHandovers, pricePolicies } = useERP();
  const now = Date.now();
  const editor = canEditBom(who, contract.entity, now);
  const locker = canLockBom(who, contract.entity, now);
  const seedLines = useMemo<FlowBomLine[]>(() => {
    if (bom?.lines?.length) return bom.lines;
    const handover = deploymentHandovers.find((item) => item.contractId === contract.id && item.bomLines?.length);
    const source = handover?.bomLines?.length ? handover.bomLines : bomLinesFromContractItems(contract.items || [], pricePolicies);
    return source.map((line) => ({
      id: line.id,
      itemCode: line.itemCode,
      description: line.description,
      unit: line.unit,
      quantity: line.quantity,
      unitCost: line.unitCost
    }));
  }, [bom, deploymentHandovers, contract.id, contract.items, pricePolicies]);
  const [lines, setLines] = useState<FlowBomLine[]>(seedLines);
  const [orderQty, setOrderQty] = useState(String(bom?.orderQuantity || contractOrderQuantity(contract.items) || ''));
  const [reason, setReason] = useState('');
  const [ecnId, setEcnId] = useState('');
  const [ecns, setEcns] = useState<Array<{ id: string; code?: string; title?: string; status?: string; recordKind?: string }>>([]);
  const [showVersions, setShowVersions] = useState(false);

  // Nạp lại khi BOM trên máy chủ đổi, hoặc khi danh mục giá về sau (chưa gõ gì). Không ghi đè lúc đang sửa.
  useEffect(() => setLines(seedLines), [bom?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!bom && lines.length === 0 && seedLines.length > 0) setLines(seedLines);
  }, [bom, lines.length, seedLines]);
  useEffect(() => {
    if (bom?.orderQuantity) setOrderQty(String(bom.orderQuantity));
  }, [bom?.orderQuantity]);
  useEffect(() => {
    if (!locker || bom?.status !== 'LOCKED') return;
    return subscribeErpCollection<{ id: string; code?: string; title?: string; status?: string; recordKind?: string }>(
      'erp_ecn',
      (rows) => setEcns(rows.filter((row) => isPlainEcn(row) && row.status === 'APPROVED')),
      100,
      undefined,
      [{ field: 'entity', value: contract.entity }]
    );
  }, [locker, bom?.status, contract.entity]);

  const locked = bom?.status === 'LOCKED';
  const editable = editor && !locked;
  const total = lines.reduce((sum, line) => sum + (line.unitCost && line.unitCost > 0 ? line.unitCost * line.quantity : 0), 0);
  const patch = (id: string, next: Partial<FlowBomLine>) =>
    setLines((rows) => rows.map((row) => (row.id === id ? { ...row, ...next } : row)));

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">1. Chốt BOM (Ban Công nghệ)</h5>
      {!bom && <p className="text-amber-800">Chưa có BOM. Chưa chốt BOM thì không lập được lô sản xuất và không mua được nguyên vật liệu cho hợp đồng.</p>}
      {bom && (
        <p>
          Phiên bản <strong>{bom.version}</strong> · <strong className={locked ? 'text-emerald-800' : 'text-amber-800'}>{BOM_STATUS_LABELS[bom.status]}</strong>
          {locked && ` · Chốt bởi ${bom.lockedBy} lúc ${when(bom.lockedAt)}`}
          {` · Tổng ${money(bom.total)} cho ${bom.orderQuantity.toLocaleString('vi-VN')} sp`}
        </p>
      )}
      {bom && !locked && bom.version > 1 && (
        <p className="text-slate-600">
          Mở phiên bản {bom.version} bởi {bom.reopenedBy} ({when(bom.reopenedAt)}): {bom.reopenReason}
          {bom.ecnId ? ` · ECN ${bom.ecnId}` : ''}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left">
          <thead className="text-[10px] uppercase text-slate-400">
            <tr>
              <th className="py-1">Mã</th>
              <th>Mô tả</th>
              <th>ĐVT</th>
              <th>Số lượng</th>
              <th>Đơn giá vốn</th>
              {editable && <th />}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id} className="border-t border-slate-100">
                <td className="py-1 pr-1">
                  {editable ? (
                    <input aria-label="Mã vật tư" value={line.itemCode} onChange={(e) => patch(line.id, { itemCode: e.target.value })} className="w-24 rounded border border-slate-300 p-1" />
                  ) : (
                    line.itemCode
                  )}
                </td>
                <td className="pr-1">
                  {editable ? (
                    <input aria-label="Mô tả" value={line.description} onChange={(e) => patch(line.id, { description: e.target.value })} className="w-full rounded border border-slate-300 p-1" />
                  ) : (
                    line.description
                  )}
                </td>
                <td className="pr-1">
                  {editable ? (
                    <input aria-label="Đơn vị tính" value={line.unit} onChange={(e) => patch(line.id, { unit: e.target.value })} className="w-14 rounded border border-slate-300 p-1" />
                  ) : (
                    line.unit
                  )}
                </td>
                <td className="pr-1">
                  {editable ? (
                    <input aria-label="Số lượng" type="number" value={line.quantity} onChange={(e) => patch(line.id, { quantity: Number(e.target.value) })} className="w-20 rounded border border-slate-300 p-1 font-mono" />
                  ) : (
                    line.quantity.toLocaleString('vi-VN')
                  )}
                </td>
                <td className="pr-1">
                  {editable ? (
                    <input
                      aria-label="Đơn giá vốn"
                      type="number"
                      value={line.unitCost ?? ''}
                      onChange={(e) => patch(line.id, { unitCost: e.target.value === '' ? null : Number(e.target.value) })}
                      className="w-28 rounded border border-slate-300 p-1 font-mono"
                    />
                  ) : line.unitCost === null ? (
                    'Chưa có'
                  ) : (
                    money(line.unitCost)
                  )}
                </td>
                {editable && (
                  <td>
                    <button type="button" className="text-rose-700" onClick={() => setLines((rows) => rows.filter((row) => row.id !== line.id))}>
                      Xóa
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lines.length === 0 && <p className="text-slate-500">Chưa có dòng nguyên vật liệu.</p>}
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="font-bold text-indigo-700"
            onClick={() =>
              setLines((rows) => [...rows, { id: `l-${Date.now().toString(36)}`, itemCode: '', description: '', unit: 'Cái', quantity: 1, unitCost: null }])
            }
          >
            + Thêm dòng
          </button>
          <label className="flex items-center gap-1">
            Số lượng đặt
            <input value={orderQty} onChange={(e) => setOrderQty(e.target.value)} inputMode="numeric" className="w-24 rounded border border-slate-300 p-1 font-mono" />
          </label>
          <span className="text-slate-500">Tổng nháp {money(total)}</span>
          <button
            type="button"
            disabled={busy}
            className="rounded-lg bg-slate-800 px-3 py-1.5 font-bold text-white disabled:opacity-50"
            onClick={() =>
              void run(
                { action: 'bomSave', contractId: contract.id, lines, orderQuantity: Number(orderQty) || 0, expectVersion: bom?.version },
                'Đã lưu BOM nháp.'
              )
            }
          >
            Lưu BOM nháp
          </button>
        </div>
      )}
      {locker && bom && !locked && (
        <button
          type="button"
          disabled={busy}
          className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white disabled:opacity-50"
          onClick={() => void run({ action: 'bomLock', contractId: contract.id, expectVersion: bom.version }, `Đã chốt BOM phiên bản ${bom.version}.`)}
        >
          Chốt BOM phiên bản {bom.version}
        </button>
      )}
      {!locker && bom && !locked && <p className="text-slate-500">Trưởng Ban Công nghệ hoặc Ban TGĐ chốt BOM.</p>}
      {locker && locked && bom && (
        <div className="space-y-1 rounded-lg bg-slate-50 p-2">
          <div className="font-semibold">Mở phiên bản mới (thay đổi kỹ thuật)</div>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Lý do thay đổi kỹ thuật" className="w-full rounded border border-slate-300 p-1" />
          <select value={ecnId} onChange={(e) => setEcnId(e.target.value)} className="w-full rounded border border-slate-300 p-1">
            <option value="">Không gắn ECN</option>
            {ecns.map((ecn) => (
              <option key={ecn.id} value={ecn.id}>
                {ecn.code || ecn.id} — {ecn.title || 'ECN'}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white disabled:opacity-50"
            onClick={() =>
              void run(
                { action: 'bomReopen', contractId: contract.id, reason, ecnId, expectVersion: bom.version },
                `Đã mở BOM phiên bản ${bom.version + 1}. Lô sản xuất mới bị chặn tới khi chốt lại.`
              ).then((ok) => {
                if (ok) setReason('');
              })
            }
          >
            Mở phiên bản {bom.version + 1}
          </button>
        </div>
      )}
      {bom?.versions && bom.versions.length > 0 && (
        <div>
          <button type="button" className="font-bold text-slate-600 underline" onClick={() => setShowVersions((v) => !v)}>
            {showVersions ? 'Ẩn' : 'Xem'} {bom.versions.length} phiên bản đã chốt trước
          </button>
          {showVersions && (
            <ul className="mt-1 space-y-1">
              {bom.versions
                .slice()
                .reverse()
                .map((v) => (
                  <li key={v.version} className="rounded bg-slate-50 px-2 py-1">
                    Phiên bản {v.version}: chốt bởi {v.lockedBy} ({when(v.lockedAt)}), {v.lines.length} dòng, {money(v.total)}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

// ---- 2. Tải so với công suất ----

function LoadSection({ contract, plan }: { contract: ERPContract; plan: ExecutionPlan }) {
  const summary = useMemo(
    () => planLoadSummary(plan.milestones || [], plan.availableHeadcount, contractOrderQuantity(contract.items)),
    [plan, contract.items]
  );
  const hasProduction = summary.rows.some((row) => row.plannedQty > 0 || row.headcount > 0);
  if (!hasProduction && plan.planKind !== 'SAN_XUAT') return null;
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">2. Kế hoạch sản xuất: tải so với công suất</h5>
      {!hasProduction && <p className="text-amber-800">Kế hoạch đã duyệt chưa có số lượng, công suất, nhân lực theo mốc.</p>}
      {hasProduction && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead className="text-[10px] uppercase text-slate-400">
              <tr>
                <th className="py-1">Mốc</th>
                <th>Ngày LV</th>
                <th>Cần làm</th>
                <th>Công suất</th>
                <th>Tải</th>
                <th>Người</th>
                <th>Thiết bị</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((row) => (
                <tr key={row.id} className="border-t border-slate-100">
                  <td className="py-1 pr-1">{row.title}</td>
                  <td>{row.days}</td>
                  <td>{row.plannedQty ? row.plannedQty.toLocaleString('vi-VN') : '—'}</td>
                  <td>{row.capacity ? row.capacity.toLocaleString('vi-VN') : '—'}</td>
                  <td className={row.overloaded ? 'font-bold text-rose-700' : 'text-emerald-800'}>
                    {row.loadPercent === null ? '—' : `${row.loadPercent}%`}
                  </td>
                  <td>{row.headcount || '—'}</td>
                  <td>{row.equipment || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {summary.peakHeadcount > 0 && (
        <p>
          Đỉnh nhân lực: {summary.peakHeadcount} người ({summary.peakDay})
          {plan.availableHeadcount ? ` / bố trí được ${plan.availableHeadcount}` : ''}.
        </p>
      )}
      {summary.warnings.map((warning) => (
        <p key={warning} className="text-rose-700">
          {warning}
        </p>
      ))}
    </section>
  );
}

// ---- 3. Bàn giao SX/CN → KD ----

function DocsEditor({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={3}
      placeholder={'Mỗi dòng một tài liệu: Tên | link (link không bắt buộc)\nVí dụ: Hướng dẫn lắp đặt | https://drive.google.com/...'}
      className="w-full rounded border border-slate-300 p-1"
    />
  );
}

function DocsList({ docs }: { docs: Array<{ name: string; link: string }> }) {
  return (
    <ul className="ml-4 list-disc">
      {docs.map((doc, i) => (
        <li key={`${doc.name}-${i}`}>
          {doc.link ? (
            <a href={doc.link} target="_blank" rel="noreferrer noopener" className="text-indigo-700 underline">
              {doc.name}
            </a>
          ) : (
            doc.name
          )}
        </li>
      ))}
    </ul>
  );
}

function ReceiveActions({ h, who, busy, run }: { h: FlowHandover; who: Who; busy: boolean; run: Shared['run'] }) {
  const [reason, setReason] = useState('');
  if (h.status !== 'SENT' || !canReceiveHandover(who, h as unknown as Record<string, unknown>, Date.now())) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        className="rounded bg-emerald-700 px-2 py-1 font-bold text-white disabled:opacity-50"
        onClick={() => void run({ action: 'handoverReceive', handoverId: h.id, decision: 'RECEIVE', ifMatch: h.updatedAt }, 'Đã xác nhận nhận.')}
      >
        Xác nhận đã nhận
      </button>
      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do trả lại" className="rounded border border-slate-300 p-1" />
      <button
        type="button"
        disabled={busy}
        className="rounded bg-rose-600 px-2 py-1 font-bold text-white disabled:opacity-50"
        onClick={() => void run({ action: 'handoverReceive', handoverId: h.id, decision: 'RETURN', reason, ifMatch: h.updatedAt }, 'Đã trả lại phiếu.')}
      >
        Trả lại
      </button>
    </div>
  );
}

function HandoverSection({ contract, plan, who, busy, run, lots, handovers }: Shared & { lots: LotRow[]; handovers: FlowHandover[] }) {
  const sxkd = handovers.filter((h) => h.type === 'SX_KD');
  const sender = canSendHandover(who, 'SX_KD', contract.entity, Date.now());
  const [product, setProduct] = useState(contract.itemsSummary || '');
  const [docs, setDocs] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [passed, setPassed] = useState('0');
  const [failed, setFailed] = useState('0');
  const [note, setNote] = useState('');
  const taken = new Set<string>();
  sxkd.forEach((h) => h.status !== 'RETURNED' && h.lotIds.forEach((id) => taken.add(id)));
  const ready = lots.filter((lot) => Boolean(lot.boardQuality) && !taken.has(lot.id));

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">3. Bàn giao nội bộ Sản xuất / Ban CN → Kinh doanh</h5>
      <p className="text-slate-500">
        Kinh doanh xác nhận đã nhận, sau đó Kinh doanh và Ban Công nghệ (hai người khác nhau) cùng nghiệm thu nội bộ. Chỉ lô đã nghiệm thu nội bộ mới tạo được lô hàng giao khách.
      </p>
      {sxkd.length === 0 && <p className="text-slate-500">Chưa có phiếu bàn giao.</p>}
      {sxkd.map((h) => (
        <div key={h.id} className="rounded-lg bg-slate-50 p-2">
          <div className="font-semibold">
            {h.product} · đạt {h.quantityPassed.toLocaleString('vi-VN')}, lỗi {h.quantityFailed.toLocaleString('vi-VN')}
            {h.lotIds.length > 0 && ` · lô ${h.lotIds.map((id) => lots.find((l) => l.id === id)?.lotCode || id).join(', ')}`}
          </div>
          <div className={h.status === 'ACCEPTED' ? 'text-emerald-800' : h.status === 'RETURNED' ? 'text-rose-700' : 'text-amber-800'}>
            {HANDOVER_STATUS_LABELS[h.status]}
          </div>
          <div className="text-slate-600">
            Giao: {h.sentBy} ({DEPT_LABELS[h.fromDept] || h.fromDept}) {when(h.sentAt)}
            {h.receivedBy && ` · ${h.status === 'RETURNED' ? 'Trả lại' : 'Nhận'}: ${h.receivedBy} ${when(h.receivedAt)}`}
            {h.returnReason && ` · Lý do: ${h.returnReason}`}
          </div>
          {h.acceptSales && <div>KD nghiệm thu: {h.acceptSales.by} {when(h.acceptSales.at)} {h.acceptSales.note}</div>}
          {h.acceptTech && <div>Ban CN nghiệm thu: {h.acceptTech.by} {when(h.acceptTech.at)} {h.acceptTech.note}</div>}
          <DocsList docs={h.documents} />
          {h.note && <div className="text-slate-600">Ghi chú: {h.note}</div>}
          <ReceiveActions h={h} who={who} busy={busy} run={run} />
          {h.status === 'RECEIVED' &&
            (['SALES', 'TECH'] as const).map((side) => {
              const stamped = side === 'SALES' ? h.acceptSales : h.acceptTech;
              if (stamped || !canAcceptSide(who, h as unknown as Record<string, unknown>, side, Date.now())) return null;
              return (
                <button
                  key={side}
                  type="button"
                  disabled={busy}
                  className="mr-2 mt-1 rounded bg-indigo-600 px-2 py-1 font-bold text-white disabled:opacity-50"
                  onClick={() =>
                    void run(
                      { action: 'handoverAccept', handoverId: h.id, side, ifMatch: h.updatedAt },
                      side === 'SALES' ? 'Kinh doanh đã nghiệm thu nội bộ.' : 'Ban Công nghệ đã nghiệm thu nội bộ.'
                    )
                  }
                >
                  {side === 'SALES' ? 'Nghiệm thu (Kinh doanh)' : 'Nghiệm thu (Ban Công nghệ)'}
                </button>
              );
            })}
        </div>
      ))}
      {sender && (
        <form
          className="space-y-2 rounded-lg border border-dashed border-slate-300 p-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              {
                action: 'handoverCreate',
                type: 'SX_KD',
                contractId: contract.id,
                planId: plan.id,
                product,
                documents: parseDocLines(docs),
                lotIds: picked,
                quantityPassed: Number(passed) || 0,
                quantityFailed: Number(failed) || 0,
                note
              },
              'Đã gửi phiếu bàn giao sang Kinh doanh.'
            ).then((ok) => {
              if (ok) {
                setPicked([]);
                setDocs('');
                setNote('');
              }
            });
          }}
        >
          <div className="font-semibold">Lập phiếu bàn giao</div>
          <input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Sản phẩm bàn giao" className="w-full rounded border border-slate-300 p-1" />
          {lots.length > 0 ? (
            <div className="space-y-1">
              <div className="text-slate-600">Chọn lô đã được Ban TGĐ duyệt chất lượng (số đạt / lỗi lấy từ lô):</div>
              {ready.length === 0 && <p className="text-amber-800">Chưa có lô nào sẵn sàng bàn giao.</p>}
              {ready.map((lot) => (
                <label key={lot.id} className="mr-3 inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={picked.includes(lot.id)}
                    onChange={(e) => setPicked((rows) => (e.target.checked ? [...rows, lot.id] : rows.filter((id) => id !== lot.id)))}
                  />
                  {lot.lotCode} (đạt {lot.quantityAccepted}, lỗi {lot.quantityRejected})
                </label>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <label>
                Số đạt <input value={passed} onChange={(e) => setPassed(e.target.value)} inputMode="numeric" className="w-20 rounded border border-slate-300 p-1" />
              </label>
              <label>
                Số lỗi <input value={failed} onChange={(e) => setFailed(e.target.value)} inputMode="numeric" className="w-20 rounded border border-slate-300 p-1" />
              </label>
            </div>
          )}
          <DocsEditor value={docs} onChange={setDocs} />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (đóng gói, tình trạng...)" className="w-full rounded border border-slate-300 p-1" />
          <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Gửi phiếu bàn giao
          </button>
        </form>
      )}
    </section>
  );
}

// ---- 4. Hao phí ----

function WasteSection({ lots, bom }: { lots: LotRow[]; bom: FlowBom | null }) {
  const waste = defectWaste(lots, bom);
  return (
    <section className="space-y-1 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">4. Hao phí hàng lỗi</h5>
      <p>
        Lỗi {waste.rejected.toLocaleString('vi-VN')} / tổng {waste.total.toLocaleString('vi-VN')} sp (<strong>{waste.ratePercent}%</strong>)
        {waste.value !== null && (
          <>
            {' '}
            · Giá vốn 1 sp {money(waste.unitCost || 0)} · <strong className="text-rose-700">Hao phí {money(waste.value)}</strong>
          </>
        )}
      </p>
      <p className="text-slate-500">{waste.costNote}</p>
    </section>
  );
}

// ---- 5. Đơn R&D ----

function RdSection({ contract, plan, who, busy, run, handovers, progress }: Shared & { handovers: FlowHandover[]; progress: FlowRdProgress[] }) {
  const transfers = handovers.filter((h) => h.type === 'RD_TRANSFER');
  const sender = canSendHandover(who, 'RD_TRANSFER', contract.entity, Date.now());
  const [product, setProduct] = useState(contract.itemsSummary || '');
  const [designVersion, setDesignVersion] = useState('');
  const [toDept, setToDept] = useState('KHOI_SAN_XUAT_MES');
  const [docs, setDocs] = useState('');
  const [note, setNote] = useState('');
  const steps = progress.find((p) => p.planId === plan.id)?.steps || {};
  const templated = isRdTemplatePlan(plan);
  const stepEditor = canUpdateRdStep(who, plan as unknown as Record<string, unknown>, Date.now());
  const [notes, setNotes] = useState<Record<string, string>>({});

  return (
    <section className="space-y-2 rounded-xl border border-indigo-200 p-3">
      <h5 className="font-bold text-slate-900">Đơn R&D: tiến độ mốc và chuyển giao thiết kế</h5>
      {!templated && (
        <p className="text-amber-800">
          Kế hoạch này chưa dùng mẫu kế hoạch R&D (thiết kế, mẫu, thử nghiệm, hoàn thiện, chuyển giao). Vẫn theo dõi được từng mốc bên dưới.
        </p>
      )}
      <ul className="space-y-1">
        {(plan.milestones || []).map((m) => {
          const s = steps[m.id];
          const status = s?.status || 'CHUA_BAT_DAU';
          return (
            <li key={m.id} className="rounded bg-slate-50 px-2 py-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {m.phase && RD_PHASE_LABELS[m.phase] ? <strong>{RD_PHASE_LABELS[m.phase]}: </strong> : null}
                  {m.title} ({m.startDate || '?'} → {m.dueDate})
                </span>
                <span className={status === 'XONG' ? 'font-bold text-emerald-800' : status === 'VUONG' ? 'font-bold text-rose-700' : 'text-slate-600'}>
                  {RD_STEP_LABELS[status] || status}
                  {s?.by ? ` · ${s.by} ${when(s.at)}` : ''}
                </span>
              </div>
              {s?.note && <div className="text-slate-600">{s.note}</div>}
              {stepEditor && status !== 'XONG' && (
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <input
                    value={notes[m.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    placeholder="Ghi chú (bắt buộc khi vướng)"
                    className="rounded border border-slate-300 p-1"
                  />
                  {(['DANG_LAM', 'VUONG', 'XONG'] as const).map((next) => (
                    <button
                      key={next}
                      type="button"
                      disabled={busy || next === status}
                      className="rounded bg-slate-700 px-2 py-0.5 font-bold text-white disabled:opacity-40"
                      onClick={() =>
                        void run(
                          { action: 'rdStep', planId: plan.id, milestoneId: m.id, status: next, note: notes[m.id] || '' },
                          `Đã cập nhật mốc: ${RD_STEP_LABELS[next]}.`
                        )
                      }
                    >
                      {RD_STEP_LABELS[next]}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="font-semibold">Phiếu chuyển giao thiết kế R&D → Công nghệ / Sản xuất</div>
      {transfers.length === 0 && <p className="text-slate-500">Chưa có phiếu chuyển giao.</p>}
      {transfers.map((h) => (
        <div key={h.id} className="rounded-lg bg-slate-50 p-2">
          <div className="font-semibold">
            {h.product} · phiên bản thiết kế {h.designVersion} · gửi {DEPT_LABELS[h.toDept] || h.toDept}
          </div>
          <div className={h.status === 'RECEIVED' ? 'text-emerald-800' : h.status === 'RETURNED' ? 'text-rose-700' : 'text-amber-800'}>
            {RD_TRANSFER_STATUS_LABELS[h.status] || h.status}
          </div>
          <div className="text-slate-600">
            Người giao: {h.sentBy} {when(h.sentAt)}
            {h.receivedBy && ` · Người nhận: ${h.receivedBy} ${when(h.receivedAt)}`}
            {h.returnReason && ` · Lý do trả lại: ${h.returnReason}`}
          </div>
          <DocsList docs={h.documents} />
          <ReceiveActions h={h} who={who} busy={busy} run={run} />
        </div>
      ))}
      {sender && (
        <form
          className="space-y-2 rounded-lg border border-dashed border-slate-300 p-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              { action: 'handoverCreate', type: 'RD_TRANSFER', contractId: contract.id, planId: plan.id, product, designVersion, toDept, documents: parseDocLines(docs), note },
              'Đã gửi phiếu chuyển giao thiết kế.'
            ).then((ok) => {
              if (ok) {
                setDocs('');
                setNote('');
              }
            });
          }}
        >
          <input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Sản phẩm / thiết kế" className="w-full rounded border border-slate-300 p-1" />
          <div className="flex flex-wrap gap-2">
            <input value={designVersion} onChange={(e) => setDesignVersion(e.target.value)} placeholder="Phiên bản thiết kế (Rev B, v1.2)" className="rounded border border-slate-300 p-1" />
            <select value={toDept} onChange={(e) => setToDept(e.target.value)} className="rounded border border-slate-300 p-1">
              <option value="KHOI_SAN_XUAT_MES">Gửi Sản xuất</option>
              <option value="KHOI_RD_CONG_NGHE">Gửi Ban Công nghệ</option>
            </select>
          </div>
          <DocsEditor value={docs} onChange={setDocs} />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú" className="w-full rounded border border-slate-300 p-1" />
          <button type="submit" disabled={busy} className="rounded-lg bg-indigo-700 px-3 py-1.5 font-bold text-white disabled:opacity-50">
            Gửi phiếu chuyển giao
          </button>
        </form>
      )}
    </section>
  );
}
