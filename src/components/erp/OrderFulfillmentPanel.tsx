import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { effectiveShipmentKind, SHIPMENT_KINDS, SHIPMENT_KIND_LABELS, type ShipmentKind } from '../../utils/shipmentKind';
import { NEEDS_INCOTERM_BOOKING_LABEL, needsIncotermBooking } from '../../utils/shipmentTradeTerms';
import { auth, saveErpDocument, subscribeErpCollection } from '../../lib/firebase';
import { saveOrderLot } from '../../lib/orderLotsWriteApi';
import { grantOrderRead, uploadOrderFile } from '../../lib/orderUpload';
import { blobUrlFor } from '../../lib/supportStorage';
import { useERP } from '../../context/ERPContext';
import { Modal } from '../common/Modal';
import type { ERPContract } from '../../types/erp';
import { orderTypeLabel } from '../../utils/salesProcess';
import { contractMassProductionGate } from '../../utils/contractModel';
import { approveLotQuality, approveSampleQuality, canApproveBoardQuality } from '../../utils/boardQuality';
import { bookedContractCosts, orderPnlFigures } from '../../utils/orderProfit';
import { costedOrderCost } from '../../accounting/productCosting';
import { AfterSaleSection } from './fulfillment/AfterSaleSection';
import { AdvancePanel } from './finance/AdvancePanel';
import { useOrderFlow } from '../../lib/orderFlowApi';
import { bomLockedGate } from '../../../functions/src/orderFlow';
import { defectWaste, internallyAcceptedLotIds, SHIP_NEEDS_INTERNAL_ACCEPTANCE } from '../../utils/orderWaste';

// Lưu đồ VI–VII: chốt BOM, bàn giao nội bộ, hao phí, chuyển giao R&D (tải khi mở).
const OrderFlowDialog = lazy(() => import('./OrderFlowDialog'));
// Làn P. Văn phòng, P. Đầu tư của lưu đồ: pháp chế, đóng dấu, lưu trữ, đề xuất đầu tư (tải khi mở).
const OrderDeptDialog = lazy(() => import('./orderDept/OrderDeptDialog'));
import { productionStartGate } from '../../utils/contractGates';
import { DepositStartWarning, useDepositStatus } from './ContractStartPanel';
import {
  SAMPLE_STATUS_LABELS,
  SHIPMENT_STATUS_LABELS,
  CUSTOMS_STATUS_LABELS,
  INCOTERMS,
  actualRevenueFromPayments,
  revenueShareOfReceipts,
  addAcceptanceAttachment,
  applyPnlActuals,
  canConfirmCustomerApproval,
  canEditOrderPnl,
  canEditShipment,
  canLockOrderPnl,
  canMarkSampleMade,
  canReadOrderPnl,
  canRecordLot,
  canRecordQa,
  initialAcceptance,
  initialLot,
  lotCodeTaken,
  initialPnl,
  initialShipment,
  lockOrderPnl,
  releaseLotReservation,
  reserveLotForShipment,
  markSampleMade,
  massProductionGate,
  recordSampleQa,
  reopenSample,
  saveShipment,
  selectApprovedPriceSheet,
  type CustomsStatus,
  type OrderAcceptance,
  type OrderAttachment,
  type OrderLot,
  type OrderPnl,
  type OrderShipment,
  type ShipmentStatus
} from '../../utils/orderFulfillment';
import { confirmSampleOnBehalf, customerConfirmLine } from '../../utils/sampleConfirm';

const ORDER_FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function money(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

function uidOf(fallback?: string): string {
  return auth.currentUser?.uid || fallback || '';
}

function failMessage(error: unknown): string {
  if (error instanceof Error && error.message && !error.message.startsWith('{')) return error.message;
  return 'Không lưu được. Kiểm tra quyền hoặc bước ngay trước đó.';
}

export function OrderFulfillmentPanel({
  contract,
  onToast
}: {
  contract: ERPContract;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { executionPlans } = useERP();
  const [open, setOpen] = useState(false);
  const [flowOpen, setFlowOpen] = useState(false);
  const [deptOpen, setDeptOpen] = useState(false);
  const plan = executionPlans.find((item) => item.contractId === contract.id && item.status === 'APPROVED')
    || executionPlans.find((item) => item.contractId === contract.id);
  const approved = plan?.status === 'APPROVED';

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={!approved}
        onClick={() => setOpen(true)}
        className="w-full rounded-lg border border-teal-300/40 px-2 py-1.5 text-[11px] font-bold text-teal-100 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Nghiệm thu, xuất hàng, lãi lỗ
      </button>
      <button
        type="button"
        disabled={!approved}
        onClick={() => setFlowOpen(true)}
        className="w-full rounded-lg border border-indigo-300/40 px-2 py-1.5 text-[11px] font-bold text-indigo-100 disabled:cursor-not-allowed disabled:opacity-40"
      >
        BOM, bàn giao nội bộ, hao phí
      </button>
      {flowOpen && approved && plan && (
        <Suspense fallback={null}>
          <OrderFlowDialog contract={contract} plan={plan} onClose={() => setFlowOpen(false)} onToast={onToast} />
        </Suspense>
      )}
      {!approved && (
        <p className="text-[10px] text-slate-400">Mở sau khi kế hoạch sản xuất hoặc thực hiện đã được duyệt.</p>
      )}
      <button
        type="button"
        onClick={() => setDeptOpen(true)}
        className="w-full rounded-lg border border-amber-300/40 px-2 py-1.5 text-[11px] font-bold text-amber-100"
      >
        Văn phòng, Đầu tư (pháp chế, đóng dấu, lưu trữ, đầu tư)
      </button>
      {deptOpen && (
        <Suspense fallback={null}>
          <OrderDeptDialog
            contract={{ id: contract.id, code: contract.code, entity: contract.entity, status: contract.status, partnerName: contract.partnerName }}
            onClose={() => setDeptOpen(false)}
            onToast={onToast}
          />
        </Suspense>
      )}
      {open && approved && plan && (
        <OrderFulfillmentDialog
          contract={contract}
          planId={plan.id}
          orderType={plan.orderType || contract.orderType}
          onClose={() => setOpen(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
}

function OrderFulfillmentDialog({
  contract,
  planId,
  orderType,
  onClose,
  onToast
}: {
  contract: ERPContract;
  planId: string;
  orderType?: string;
  onClose: () => void;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser, approvals, quotes, payments } = useERP();
  const [acceptance, setAcceptance] = useState<OrderAcceptance | null>(null);
  const [lots, setLots] = useState<OrderLot[]>([]);
  const [shipments, setShipments] = useState<OrderShipment[]>([]);
  const [pnl, setPnl] = useState<OrderPnl | null>(null);
  const [ncrs, setNcrs] = useState<Array<{ id: string; code?: string; title?: string; entity?: string; planId?: string; contractId?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const entity = contract.entity;
  const user = currentUser;
  const readPnl = canReadOrderPnl(user, entity);
  const flow = useOrderFlow(contract.id);

  useEffect(() => {
    const equals = [
      { field: 'entity', value: entity },
      { field: 'planId', value: planId }
    ];
    const unsubs = [
      subscribeErpCollection<OrderAcceptance>('erp_order_acceptance', (rows) => {
        setAcceptance(rows[0] || null);
      }, 20, undefined, equals),
      subscribeErpCollection<OrderLot>('erp_order_lots', setLots, 80, undefined, equals),
      subscribeErpCollection<OrderShipment>('erp_order_shipments', setShipments, 80, undefined, equals),
      subscribeErpCollection<{ id: string; code?: string; title?: string; entity?: string; planId?: string; contractId?: string }>(
        'erp_ncr',
        setNcrs,
        100,
        undefined,
        [{ field: 'entity', value: entity }]
      )
    ];
    if (readPnl) {
      unsubs.push(
        subscribeErpCollection<OrderPnl>('erp_order_pnl', (rows) => {
          setPnl(rows[0] || null);
        }, 5, undefined, equals)
      );
    } else {
      setPnl(null);
    }
    return () => unsubs.forEach((stop) => stop());
  }, [entity, planId, readPnl]);

  const run = async (work: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await work();
      onToast(ok, 'success');
    } catch (error) {
      onToast(failMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const sheet = useMemo(
    () => selectApprovedPriceSheet(approvals, contract, quotes),
    [approvals, contract, quotes]
  );
  const revenue = useMemo(
    () => actualRevenueFromPayments(payments, contract.id, revenueShareOfReceipts(contract)),
    [payments, contract]
  );

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="max-h-[88vh] w-full max-w-3xl space-y-4 overflow-auto rounded-2xl bg-white p-5 text-xs text-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Nghiệm thu, xuất hàng, lãi lỗ và sau bán — {contract.code}</h4>
            <p className="text-slate-500">
              {orderTypeLabel(orderType)} · {entity}. Ba bước này mở sau khi kế hoạch đã được duyệt.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5">
            Đóng
          </button>
        </div>

        <SampleSection
          contract={contract}
          planId={planId}
          orderType={orderType}
          acceptance={acceptance}
          busy={busy}
          onRun={run}
          onToast={onToast}
        />
        <LotSection
          contract={contract}
          acceptance={acceptance}
          lots={lots}
          shipments={shipments}
          ncrs={ncrs}
          busy={busy}
          onRun={run}
          bomGate={flow.loaded && !flow.error ? bomLockedGate(flow.bom as Record<string, unknown> | null, contract.code) : { ok: true }}
        />
        {lots.length > 0 && <WasteLine lots={lots} bom={flow.bom} />}
        <ShipmentSection
          acceptance={acceptance}
          lots={lots}
          shipments={shipments}
          busy={busy}
          onRun={run}
          onToast={onToast}
          handedLotIds={flow.loaded && !flow.error ? internallyAcceptedLotIds(flow.handovers) : null}
          flowWarning={flow.error}
        />
        <PnlSection
          contract={contract}
          planId={planId}
          orderType={orderType}
          sheet={sheet}
          pnl={pnl}
          revenue={revenue}
          busy={busy}
          onRun={run}
        />
        <AfterSaleSection contract={contract} planId={planId} lots={lots} shipments={shipments} ncrs={ncrs} onToast={onToast} />
        <AdvancePanel contract={contract} planId={planId} entity={entity} onToast={onToast} heading="6. Tạm ứng và quyết toán chi phí đơn" />
      </div>
    </Modal>
  );
}

function SampleSection({
  contract,
  planId,
  orderType,
  acceptance,
  busy,
  onRun,
  onToast
}: {
  contract: ERPContract;
  planId: string;
  orderType?: string;
  acceptance: OrderAcceptance | null;
  busy: boolean;
  onRun: (work: () => Promise<void>, ok: string) => Promise<void>;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser } = useERP();
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const entity = contract.entity;
  const uid = () => uidOf(currentUser?.id);
  // Lưu đồ V10.03 bước IV: hợp đồng yêu cầu cọc thì chưa nhận cọc chưa mở sản xuất (chặn mềm, Ban TGĐ cho phép được).
  const startGate = productionStartGate(useDepositStatus(contract));

  const openGate = () =>
    onRun(async () => {
      if (!startGate.ok) throw new Error(startGate.message);
      const next = initialAcceptance({
        planId,
        entity,
        contractId: contract.id,
        contractCode: contract.code,
        orderType,
        planStatus: 'APPROVED',
        uid: uid()
      });
      if (!next.ok) throw new Error(next.message);
      await saveErpDocument('erp_order_acceptance', next.value);
    }, acceptance?.sampleRequired === false ? 'Đã mở nghiệm thu. Đơn cũ bỏ qua hàng mẫu.' : 'Đã mở nghiệm thu hàng mẫu.');

  const saveNext = (result: { ok: true; value: OrderAcceptance } | { ok: false; message: string }, ok: string) =>
    onRun(async () => {
      if (!result.ok) throw new Error(result.message);
      await saveErpDocument('erp_order_acceptance', result.value);
      setNote('');
      setReason('');
    }, ok);

  const attach = async (file: File | undefined) => {
    if (!file || !acceptance) return;
    await onRun(async () => {
      const uploaded = await uploadOrderFile(acceptance.planId, 'erp_order_acceptance', file);
      const next = addAcceptanceAttachment(acceptance, uploaded, uid());
      if (!next.ok) throw new Error(next.message);
      await saveErpDocument('erp_order_acceptance', next.value);
    }, `Đã đính kèm ${file.name}.`);
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">1. Nghiệm thu hàng mẫu</h5>
      {!acceptance && <DepositStartWarning contract={contract} />}
      {!acceptance && (
        <button type="button" disabled={busy || !startGate.ok} onClick={openGate} className="rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
          Mở nghiệm thu
        </button>
      )}
      {acceptance && (
        <>
          <p>
            Trạng thái: <strong>{SAMPLE_STATUS_LABELS[acceptance.sampleStatus] || acceptance.sampleStatus}</strong>
            {acceptance.sampleRequired
              ? '. Sản phẩm mới chỉ vào hàng loạt sau khi khách chấp nhận mẫu.'
              : '. Sản phẩm cũ được bỏ qua hàng mẫu.'}
          </p>
          {acceptance.sampleMadeNote && <p>Làm mẫu: {acceptance.sampleMadeNote}</p>}
          {acceptance.qaNote && <p>QA/KCS ({acceptance.qaResult || '—'}): {acceptance.qaNote}</p>}
          {acceptance.boardQuality && (
            <p className="font-semibold text-emerald-800">
              Ban TGĐ đã duyệt chất lượng mẫu: {acceptance.boardQuality.by}
              {acceptance.boardQuality.note ? ` · ${acceptance.boardQuality.note}` : ''}
            </p>
          )}
          {acceptance.sampleStatus === 'QA_PASS' && !acceptance.boardQuality && (
            <p className="text-amber-800">Chờ Ban Tổng Giám đốc duyệt chất lượng mẫu rồi mới gửi khách xác nhận.</p>
          )}
          {acceptance.customerNote && <p>Ý khách ({acceptance.customerDecision || '—'}): {acceptance.customerNote}</p>}
          {acceptance.customerDecision && acceptance.customerConfirm && (
            <p className="text-slate-600">{customerConfirmLine(acceptance.customerConfirm)}</p>
          )}
          {acceptance.sampleStatus === 'QA_PASS' && acceptance.boardQuality && !acceptance.customerDecision && (
            <p className="text-sky-800">Chờ khách xác nhận mẫu trên cổng khách hàng.</p>
          )}
          <AttachmentList files={acceptance.attachments} recordId={acceptance.planId} collectionName="erp_order_acceptance" onToast={onToast} />
          {(canMarkSampleMade(currentUser, entity) && (acceptance.sampleStatus === 'OPEN' || acceptance.sampleStatus === 'REDO')) && (
            <NoteForm
              label="Ghi chú làm hàng mẫu"
              note={note}
              setNote={setNote}
              busy={busy}
              submit="Đã làm hàng mẫu"
              onSubmit={() => saveNext(markSampleMade(acceptance, note, uid()), 'Đã ghi nhận hàng mẫu.')}
            />
          )}
          {canRecordQa(currentUser, entity) && (acceptance.sampleStatus === 'MADE' || acceptance.sampleStatus === 'QA_PASS') && (
            <QaForm
              note={note}
              setNote={setNote}
              busy={busy}
              onSubmit={(result) => saveNext(recordSampleQa(acceptance, result, note, uid()), 'Đã ghi kết quả QA/KCS.')}
            />
          )}
          {canApproveBoardQuality(currentUser, entity) && acceptance.sampleStatus === 'QA_PASS' && !acceptance.boardQuality && (
            <NoteForm
              label="Ý kiến Ban TGĐ về chất lượng mẫu"
              note={note}
              setNote={setNote}
              busy={busy}
              submit="Duyệt chất lượng mẫu"
              onSubmit={() =>
                saveNext(
                  approveSampleQuality(acceptance, currentUser?.fullName || 'Ban Tổng Giám đốc', uid(), note),
                  'Ban TGĐ đã duyệt chất lượng mẫu. Kinh doanh gửi khách xác nhận.'
                )
              }
            />
          )}
          {canConfirmCustomerApproval(currentUser, entity) && acceptance.sampleStatus === 'QA_PASS' && acceptance.boardQuality && (
            <CustomerForm
              note={note}
              setNote={setNote}
              reason={reason}
              setReason={setReason}
              busy={busy}
              onSubmit={(decision) =>
                saveNext(
                  confirmSampleOnBehalf(acceptance, decision, note, reason, { name: currentUser?.fullName || '', uid: uid() }),
                  decision === 'APPROVED' ? 'Đã ghi thay: khách chấp nhận mẫu. Có thể nghiệm thu hàng loạt.' : 'Đã ghi thay: khách không chấp nhận mẫu.'
                )
              }
            />
          )}
          {canRecordQa(currentUser, entity) && acceptance.sampleStatus === 'FAILED' && (
            <NoteForm
              label="Lý do làm lại mẫu"
              note={note}
              setNote={setNote}
              busy={busy}
              submit="Làm lại mẫu"
              onSubmit={() => saveNext(reopenSample(acceptance, note, uid()), 'Đã chuyển về làm lại mẫu.')}
            />
          )}
          <label className="block text-slate-500">
            Đính kèm biên bản, ảnh mẫu
            <input
              type="file"
              accept={ORDER_FILE_ACCEPT}
              disabled={busy}
              className="mt-1 block w-full"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void attach(file);
              }}
            />
          </label>
        </>
      )}
    </section>
  );
}

function LotSection({
  contract,
  acceptance,
  lots,
  shipments,
  ncrs,
  busy,
  onRun,
  bomGate
}: {
  contract: ERPContract;
  acceptance: OrderAcceptance | null;
  lots: OrderLot[];
  shipments: OrderShipment[];
  ncrs: Array<{ id: string; code?: string; title?: string; planId?: string; contractId?: string }>;
  busy: boolean;
  onRun: (work: () => Promise<void>, ok: string) => Promise<void>;
  /** Lưu đồ VI: BOM phải chốt trước khi lập lô (máy chủ cũng chặn ở writeOrderLots). */
  bomGate: { ok: true } | { ok: false; message: string };
}) {
  const { currentUser } = useERP();
  const [lotCode, setLotCode] = useState('');
  const [acceptedQty, setAcceptedQty] = useState('0');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [ncrId, setNcrId] = useState('');
  const [note, setNote] = useState('');
  if (!acceptance) return null;
  const sampleGate = massProductionGate(acceptance);
  const modelGate = contractMassProductionGate(contract);
  const gate = !sampleGate.ok ? sampleGate : !modelGate.ok ? modelGate : bomGate;
  const canWrite = canRecordLot(currentUser, acceptance.entity);
  const linkedNcrs = ncrs.filter((item) => item.planId === acceptance.planId || item.contractId === acceptance.contractId);

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">2. Nghiệm thu hàng loạt</h5>
      {!gate.ok && <p className="text-amber-800">{gate.message}</p>}
      {lots.length === 0 && <p className="text-slate-500">Chưa có lô nào.</p>}
      {lots.length > 0 && (
        <ul className="space-y-1">
          {lots.map((lot) => (
            <li key={lot.id} className="rounded-lg bg-slate-50 px-2 py-1">
              <strong>{lot.lotCode}</strong> — đạt {lot.quantityAccepted.toLocaleString('vi-VN')}, không đạt{' '}
              {lot.quantityRejected.toLocaleString('vi-VN')}
              {lot.ncrId ? ` · NCR ${lot.ncrId}` : ''}
              {lot.note ? ` · ${lot.note}` : ''}
              {lot.quantityAccepted > 0 &&
                (lot.boardQuality ? (
                  <span className="font-semibold text-emerald-800"> · Ban TGĐ đã duyệt chất lượng ({lot.boardQuality.by})</span>
                ) : (
                  <span className="text-amber-800"> · chờ Ban TGĐ duyệt chất lượng lô</span>
                ))}
              {lot.quantityAccepted > 0 && !lot.boardQuality && !lot.linkedShipmentId && canApproveBoardQuality(currentUser, acceptance.entity) && (
                <button
                  type="button"
                  className="ml-2 rounded bg-emerald-600 px-2 py-0.5 font-bold text-white"
                  disabled={busy}
                  onClick={() => {
                    void onRun(async () => {
                      const next = approveLotQuality(lot, currentUser?.fullName || 'Ban Tổng Giám đốc', uidOf(currentUser?.id), '');
                      if (!next.ok) throw new Error(next.message);
                      await saveOrderLot(next.value, lot.updatedAt);
                    }, `Ban TGĐ đã duyệt chất lượng lô ${lot.lotCode}.`);
                  }}
                >
                  Duyệt chất lượng lô
                </button>
              )}
              {lot.linkedShipmentId && (canRecordLot(currentUser, acceptance.entity) || canEditShipment(currentUser, acceptance.entity)) && (
                <button
                  type="button"
                  className="ml-2 font-bold text-slate-600 underline"
                  disabled={busy || shipments.some((item) => item.id === lot.linkedShipmentId && item.status !== 'CANCELLED')}
                  onClick={() => {
                    void onRun(async () => {
                      const next = releaseLotReservation(lot, uidOf(currentUser?.id));
                      if (!next.ok) throw new Error(next.message);
                      await saveOrderLot(next.value, lot.updatedAt);
                    }, 'Đã nhả giữ lô.');
                  }}
                >
                  Nhả giữ
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && gate.ok && (
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const id = `lot-${Date.now().toString(36)}`;
            const ncr = ncrs.find((item) => item.id === ncrId);
            void onRun(async () => {
              // Hai lô trùng mã trong một đơn thì phiếu kho, bàn giao và lô hàng không phân biệt được.
              if (lotCodeTaken(lots, lotCode)) throw new Error(`Mã lô ${lotCode.trim()} đã có trong đơn này. Đặt mã khác.`);
              const next = initialLot({
                id,
                acceptance,
                lotCode,
                quantityAccepted: Number(acceptedQty),
                quantityRejected: Number(rejectedQty),
                ncrId,
                ncrEntity: ncr ? acceptance.entity : undefined,
                ncrPlanId: ncr?.planId,
                ncrContractId: ncr?.contractId,
                note,
                uid: uidOf(currentUser?.id)
              });
              if (!next.ok) throw new Error(next.message);
              await saveOrderLot(next.value, '');
              setLotCode('');
              setNote('');
            }, `Đã ghi lô ${lotCode}.`);
          }}
        >
          <input value={lotCode} onChange={(event) => setLotCode(event.target.value)} placeholder="Mã lô" className="rounded-lg border border-slate-300 p-2" />
          <select value={ncrId} onChange={(event) => setNcrId(event.target.value)} className="rounded-lg border border-slate-300 p-2">
            <option value="">Không gắn NCR</option>
            {linkedNcrs.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code || item.id} — {item.title || 'NCR'}
              </option>
            ))}
          </select>
          <input value={acceptedQty} onChange={(event) => setAcceptedQty(event.target.value)} inputMode="numeric" placeholder="Số lượng đạt" className="rounded-lg border border-slate-300 p-2" />
          <input value={rejectedQty} onChange={(event) => setRejectedQty(event.target.value)} inputMode="numeric" placeholder="Số lượng không đạt" className="rounded-lg border border-slate-300 p-2" />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ghi chú" className="rounded-lg border border-slate-300 p-2 sm:col-span-2" />
          <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white sm:col-span-2">
            Ghi nhận lô
          </button>
        </form>
      )}
    </section>
  );
}

/** Lưu đồ VII: hao phí hàng lỗi của đơn (số lỗi / tổng, giá trị theo giá vốn BOM đã chốt). */
function WasteLine({ lots, bom }: { lots: OrderLot[]; bom: Parameters<typeof defectWaste>[1] }) {
  const waste = defectWaste(lots, bom);
  return (
    <p className="rounded-lg bg-slate-50 px-3 py-2">
      Hao phí hàng lỗi: {waste.rejected.toLocaleString('vi-VN')} / {waste.total.toLocaleString('vi-VN')} sp ({waste.ratePercent}%)
      {waste.value !== null ? ` · giá trị ${money(waste.value)}` : ` · ${waste.costNote}`}
    </p>
  );
}

function ShipmentSection({
  acceptance,
  lots,
  shipments,
  busy,
  onRun,
  onToast,
  handedLotIds,
  flowWarning
}: {
  acceptance: OrderAcceptance | null;
  lots: OrderLot[];
  shipments: OrderShipment[];
  busy: boolean;
  onRun: (work: () => Promise<void>, ok: string) => Promise<void>;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  /** Lô đã nghiệm thu nội bộ KD + Ban CN; null khi chưa tải được (không chặn, chỉ cảnh báo). */
  handedLotIds: Set<string> | null;
  flowWarning: string;
}) {
  const { currentUser } = useERP();
  const [lotId, setLotId] = useState('');
  const [draft, setDraft] = useState<Partial<OrderShipment>>({});
  if (!acceptance) return null;
  const canWrite = canEditShipment(currentUser, acceptance.entity);
  // Lưu đồ V10.03 bước VII: chỉ lô đã được Ban TGĐ duyệt chất lượng mới tạo lô hàng.
  const qualityLots = lots.filter((lot) => lot.quantityAccepted > 0 && Boolean(lot.boardQuality));
  // Lưu đồ VIII.1: chỉ giao khách lô đã được Kinh doanh và Ban Công nghệ nghiệm thu nội bộ.
  const acceptedLots = handedLotIds ? qualityLots.filter((lot) => handedLotIds.has(lot.id)) : qualityLots;

  const create = () => {
    const lot = acceptedLots.find((item) => item.id === lotId);
    if (!lot) {
      return;
    }
    const id = `ship-${Date.now().toString(36)}`;
    const uid = uidOf(currentUser?.id);
    void onRun(async () => {
      const reserved = reserveLotForShipment(lot, id, uid);
      if (!reserved.ok) throw new Error(reserved.message);
      await saveOrderLot(reserved.value, lot.updatedAt);
      const next = initialShipment({ id, acceptance, lot: reserved.value, uid });
      if (!next.ok) throw new Error(next.message);
      await saveErpDocument('erp_order_shipments', next.value);
    }, 'Đã tạo lô hàng nháp.');
  };

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">3. Xuất hàng / hải quan</h5>
      <p className="text-slate-500">
        Kho vận và kinh doanh ghi. Kế toán được xem. Chỉ tạo sau khi lô có số lượng đạt và Ban TGĐ đã duyệt chất lượng lô.
      </p>
      {shipments.length === 0 && <p>Chưa có lô hàng.</p>}
      {shipments.map((shipment) => (
        <ShipmentCard
          key={shipment.id}
          shipment={shipment}
          draft={draft}
          setDraft={setDraft}
          canWrite={canWrite}
          busy={busy}
          onRun={onRun}
          onToast={onToast}
        />
      ))}
      {canWrite && qualityLots.length > acceptedLots.length && <p className="text-amber-800">{SHIP_NEEDS_INTERNAL_ACCEPTANCE}</p>}
      {canWrite && !handedLotIds && flowWarning && (
        <p className="text-amber-800">Chưa kiểm tra được phiếu bàn giao nội bộ: {flowWarning}</p>
      )}
      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={lotId} onChange={(event) => setLotId(event.target.value)} className="rounded-lg border border-slate-300 p-2">
            <option value="">Chọn lô đã đạt</option>
            {acceptedLots.map((lot) => (
              <option key={lot.id} value={lot.id}>
                {lot.lotCode} — đạt {lot.quantityAccepted.toLocaleString('vi-VN')}
              </option>
            ))}
          </select>
          <button type="button" disabled={busy || !lotId} onClick={create} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white">
            Tạo lô hàng
          </button>
        </div>
      )}
    </section>
  );
}

function ShipmentCard({
  shipment,
  draft,
  setDraft,
  canWrite,
  busy,
  onRun,
  onToast
}: {
  shipment: OrderShipment;
  draft: Partial<OrderShipment>;
  setDraft: (value: Partial<OrderShipment>) => void;
  canWrite: boolean;
  busy: boolean;
  onRun: (work: () => Promise<void>, ok: string) => Promise<void>;
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser } = useERP();
  const patch = draft.id === shipment.id ? draft : {};
  const value = { ...shipment, ...patch };
  const set = (partial: Partial<OrderShipment>) => setDraft({ ...value, id: shipment.id, ...partial });
  const kind = effectiveShipmentKind(value);
  const wantsTerms = needsIncotermBooking(value);
  const showTerms = kind === 'EXPORT' || wantsTerms;
  const nextStatus: ShipmentStatus | null =
    shipment.status === 'DRAFT' ? 'BOOKED' :
    shipment.status === 'BOOKED' ? (kind === 'DOMESTIC' ? 'SHIPPED' : 'DECLARED') :
    shipment.status === 'DECLARED' ? 'SHIPPED' :
    shipment.status === 'SHIPPED' ? 'DELIVERED' : null;

  const save = (status: ShipmentStatus) =>
    onRun(async () => {
      const next = saveShipment(shipment, { ...value, needsIncotermBooking: wantsTerms, status }, uidOf(currentUser?.id));
      if (!next.ok) throw new Error(next.message);
      await saveErpDocument('erp_order_shipments', next.value);
      setDraft({});
    }, `Đã cập nhật ${SHIPMENT_STATUS_LABELS[status]}.`);

  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-2">
      <div className="font-bold">
        {shipment.id} · {SHIPMENT_STATUS_LABELS[shipment.status]} ·{' '}
        {effectiveShipmentKind(shipment) === 'DOMESTIC' ? 'giao trong nước' : `xuất khẩu, hải quan ${CUSTOMS_STATUS_LABELS[shipment.customsStatus]}`}
      </div>
      {canWrite && shipment.status !== 'DELIVERED' && shipment.status !== 'CANCELLED' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={value.packingList} onChange={(event) => set({ packingList: event.target.value })} placeholder="Packing list" className="rounded-lg border border-slate-300 p-2" />
          <input value={value.invoiceNumber} onChange={(event) => set({ invoiceNumber: event.target.value })} placeholder="Số hóa đơn" className="rounded-lg border border-slate-300 p-2" />
          <select
            aria-label="Loại lô giao"
            value={kind}
            onChange={(event) => set({ shipmentKind: event.target.value as ShipmentKind })}
            className="rounded-lg border border-slate-300 p-2 sm:col-span-2"
          >
            {SHIPMENT_KINDS.map((item) => (
              <option key={item} value={item}>{SHIPMENT_KIND_LABELS[item]}</option>
            ))}
          </select>
          {kind === 'DOMESTIC' && (
            <label className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" checked={wantsTerms} onChange={(event) => set({ needsIncotermBooking: event.target.checked })} />
              {NEEDS_INCOTERM_BOOKING_LABEL}
            </label>
          )}
          {showTerms && (
            <>
              <select value={value.incoterm} onChange={(event) => set({ incoterm: event.target.value as OrderShipment['incoterm'] })} className="rounded-lg border border-slate-300 p-2">
                <option value="">Incoterm</option>
                {INCOTERMS.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
              <input value={value.bookingNo} onChange={(event) => set({ bookingNo: event.target.value })} placeholder="Booking / BL / AWB" className="rounded-lg border border-slate-300 p-2" />
            </>
          )}
          {kind === 'EXPORT' && (
            <>
              <input value={value.customsDeclarationNo} onChange={(event) => set({ customsDeclarationNo: event.target.value })} placeholder="Số tờ khai" className="rounded-lg border border-slate-300 p-2" />
              <select value={value.customsStatus} onChange={(event) => set({ customsStatus: event.target.value as CustomsStatus })} className="rounded-lg border border-slate-300 p-2">
            {(Object.keys(CUSTOMS_STATUS_LABELS) as CustomsStatus[]).map((item) => (
              <option key={item} value={item}>{CUSTOMS_STATUS_LABELS[item]}</option>
            ))}
              </select>
            </>
          )}
          <label className="flex items-center gap-2">Ngày xuất <input type="date" aria-label="Ngày xuất" value={value.shipDate} onChange={(event) => set({ shipDate: event.target.value })} className="rounded-lg border border-slate-300 p-2" /></label>
          <label className="flex items-center gap-2">Ngày giao <input type="date" aria-label="Ngày giao" value={value.deliveredDate} onChange={(event) => set({ deliveredDate: event.target.value })} className="rounded-lg border border-slate-300 p-2" /></label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="button" disabled={busy} onClick={() => save(shipment.status)} className="rounded-lg bg-slate-200 px-3 py-1.5 font-bold">
              Lưu nháp chứng từ
            </button>
            {nextStatus && (
              <button type="button" disabled={busy} onClick={() => save(nextStatus)} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white">
                Chuyển: {SHIPMENT_STATUS_LABELS[nextStatus]}
              </button>
            )}
            {shipment.status !== 'SHIPPED' && (
              <button type="button" disabled={busy} onClick={() => save('CANCELLED')} className="rounded-lg bg-rose-100 px-3 py-1.5 font-bold text-rose-800">
                Hủy lô hàng
              </button>
            )}
          </div>
          <label className="block text-slate-500 sm:col-span-2">
            Đính kèm chứng từ
            <input
              type="file"
              accept={ORDER_FILE_ACCEPT}
              disabled={busy}
              className="mt-1 block w-full"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                void onRun(async () => {
                  const uploaded = await uploadOrderFile(shipment.id, 'erp_order_shipments', file);
                  const next = saveShipment(shipment, {
                    ...value,
                    status: shipment.status,
                    attachments: [...shipment.attachments, uploaded]
                  }, uidOf(currentUser?.id));
                  if (!next.ok) throw new Error(next.message);
                  await saveErpDocument('erp_order_shipments', next.value);
                }, `Đã đính kèm ${file.name}.`);
              }}
            />
          </label>
        </div>
      )}
      <AttachmentList files={shipment.attachments} recordId={shipment.id} collectionName="erp_order_shipments" onToast={onToast} />
    </div>
  );
}

function PnlSection({
  contract,
  planId,
  orderType,
  sheet,
  pnl,
  revenue,
  busy,
  onRun
}: {
  contract: ERPContract;
  planId: string;
  orderType?: string;
  sheet: ReturnType<typeof selectApprovedPriceSheet>;
  pnl: OrderPnl | null;
  revenue: { actualRevenue: number; paymentIds: string[]; invoiceNumbers: string[] };
  busy: boolean;
  onRun: (work: () => Promise<void>, ok: string) => Promise<void>;
}) {
  const { currentUser, expenses, financeEntries, canAccessSubsystem } = useERP();
  const entity = contract.entity;
  const [costs, setCosts] = useState({ materials: '', labour: '', overhead: '', logistics: '', customsFees: '', note: '' });
  // Chi phí R&D (Nợ TK 242) tính từ sổ, không lưu trong erp_order_pnl (rules khóa danh sách trường). Xem utils/orderProfit.ts.
  const booked = useMemo(() => bookedContractCosts(expenses, contract.code), [expenses, contract.code]);
  const ledgerVisible = canAccessSubsystem('15_TAI_CHINH');
  // Giá thành thực tế từ chứng từ kết chuyển TK 154 đã duyệt (Tài chính > Báo cáo tài chính > Giá thành).
  const costed = useMemo(() => costedOrderCost(financeEntries, contract.code), [financeEntries, contract.code]);
  if (!canReadOrderPnl(currentUser, entity)) {
    return (
      <section className="rounded-xl border border-slate-200 p-3">
        <h5 className="font-bold text-slate-900">4. Lãi lỗ theo đơn</h5>
        <p className="text-slate-500">Chỉ Ban Tổng Giám đốc, trưởng phòng kinh doanh và kế toán được xem.</p>
      </section>
    );
  }
  const f = pnl ? orderPnlFigures(pnl, { confirmedRevenue: revenue.actualRevenue, rdCost: booked.rd242 }) : null;

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h5 className="font-bold text-slate-900">4. Lãi lỗ theo đơn</h5>
      {!sheet && <p className="text-amber-800">Chưa có tờ trình giá đã duyệt cho đơn này, nên chưa chốt được doanh thu và giá vốn kế hoạch.</p>}
      {sheet && !pnl && !canEditOrderPnl(currentUser, entity) && <p className="text-slate-500">Kế toán chưa lập bảng lãi lỗ cho đơn này.</p>}
      {sheet && !pnl && canEditOrderPnl(currentUser, entity) && (
        <button
          type="button"
          disabled={busy}
          className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white"
          onClick={() =>
            void onRun(async () => {
              const next = initialPnl({
                planId,
                entity,
                contractId: contract.id,
                orderType,
                planStatus: 'APPROVED',
                sheet,
                uid: uidOf(currentUser?.id)
              });
              if (!next.ok) throw new Error(next.message);
              await saveErpDocument('erp_order_pnl', next.value);
            }, 'Đã lập bảng lãi lỗ từ tờ trình giá.')
          }
        >
          Lập bảng lãi lỗ
        </button>
      )}
      {f && (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="text-slate-500">
              <th className="py-1">Chỉ tiêu</th>
              <th>Kế hoạch</th>
              <th>Thực tế</th>
              <th>Chênh lệch</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Doanh thu</td>
              <td>{money(f.plannedRevenue)}</td>
              <td>{money(f.actualRevenue)}</td>
              <td>{money(f.revenueVariance)}</td>
            </tr>
            <tr className="text-slate-500">
              <td className="pl-3">Chi phí Kế toán nhập</td>
              <td></td>
              <td>{money(f.storedActualCost)}</td>
              <td></td>
            </tr>
            <tr className="text-slate-500">
              <td className="pl-3">Chi phí R&amp;D (TK 242, từ sổ)</td>
              <td></td>
              <td>{ledgerVisible ? money(f.rdCost) : 'Không có quyền xem sổ'}</td>
              <td></td>
            </tr>
            <tr>
              <td>Chi phí</td>
              <td>{money(f.plannedCost)}</td>
              <td>{money(f.actualCost)}</td>
              <td>{money(f.costVariance)}</td>
            </tr>
            <tr>
              <td>Lãi gộp</td>
              <td>{money(f.plannedMargin)} ({f.plannedMarginPercent}%)</td>
              <td>{money(f.actualMargin)} ({f.actualMarginPercent}%)</td>
              <td>{money(f.marginVariance)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {f && (
        <p className="text-slate-500">
          Doanh thu thực tế lấy từ phiếu thu đã xác nhận{revenue.invoiceNumbers.length > 0 ? ` (${revenue.invoiceNumbers.join(', ')})` : ''}.
          {' '}Dòng R&amp;D cộng tự động các phiếu chi đã duyệt ghi Nợ TK 242 có mã hợp đồng {contract.code}
          {booked.rdEntries.length > 0 ? ` (${booked.rdEntries.map((e) => e.code).join(', ')})` : ''}; không nhập lại R&amp;D vào 5 ô bên dưới.
          {booked.advances > 0 ? ` Tạm ứng chưa quyết toán (Nợ TK 141) ${money(booked.advances)} chưa tính là chi phí.` : ''}
          {f.locked ? ' Bảng đã khóa; dòng R&D vẫn đọc theo sổ hiện tại.' : ' Kế toán trưởng có thể khóa khi số liệu đã chốt.'}
          {' '}Đây là nguồn lãi lỗ chuẩn của đơn; KD07 đọc lại số này.
        </p>
      )}
      {pnl && !pnl.locked && canEditOrderPnl(currentUser, entity) && (
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void onRun(async () => {
              const next = applyPnlActuals(pnl, {
                actualRevenue: revenue.actualRevenue,
                // Ô để trống là giữ số đã lưu. Muốn xóa một khoản thì ghi 0.
                materials: Number(costs.materials || pnl.materials),
                labour: Number(costs.labour || pnl.labour),
                overhead: Number(costs.overhead || pnl.overhead),
                logistics: Number(costs.logistics || pnl.logistics),
                customsFees: Number(costs.customsFees || pnl.customsFees),
                paymentIds: revenue.paymentIds,
                note: costs.note || pnl.note
              }, uidOf(currentUser?.id));
              if (!next.ok) throw new Error(next.message);
              await saveErpDocument('erp_order_pnl', next.value);
            }, 'Đã ghi chi phí thực tế.');
          }}
        >
          {ledgerVisible && costed.total > 0 && (
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-slate-700">
              <span>
                Giá thành thực tế từ sổ (TK 154, {costed.documents.join(', ')}): NVL {money(costed.material)}, nhân công {money(costed.labour)}, chung{' '}
                {money(costed.overhead)}.
              </span>
              <button
                type="button"
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold"
                onClick={() =>
                  setCosts({ ...costs, materials: String(costed.material), labour: String(costed.labour), overhead: String(costed.overhead) })
                }
              >
                Lấy giá thành vào ô chi phí
              </button>
            </div>
          )}
          <Cost label="Nguyên vật liệu" saved={pnl.materials} value={costs.materials} onChange={(value) => setCosts({ ...costs, materials: value })} />
          <Cost label="Nhân công" saved={pnl.labour} value={costs.labour} onChange={(value) => setCosts({ ...costs, labour: value })} />
          <Cost label="Chi phí chung" saved={pnl.overhead} value={costs.overhead} onChange={(value) => setCosts({ ...costs, overhead: value })} />
          <Cost label="Logistics" saved={pnl.logistics} value={costs.logistics} onChange={(value) => setCosts({ ...costs, logistics: value })} />
          <Cost label="Phí hải quan" saved={pnl.customsFees} value={costs.customsFees} onChange={(value) => setCosts({ ...costs, customsFees: value })} />
          <input value={costs.note} onChange={(event) => setCosts({ ...costs, note: event.target.value })} placeholder="Ghi chú kế toán" className="rounded-lg border border-slate-300 p-2" />
          <button type="submit" disabled={busy} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white sm:col-span-2">
            Lưu chi phí thực tế
          </button>
        </form>
      )}
      {pnl && !pnl.locked && canLockOrderPnl(currentUser, entity) && (
        <button
          type="button"
          disabled={busy}
          className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white"
          onClick={() =>
            void onRun(async () => {
              const withRevenue = applyPnlActuals(pnl, {
                actualRevenue: revenue.actualRevenue,
                materials: Number(costs.materials || pnl.materials),
                labour: Number(costs.labour || pnl.labour),
                overhead: Number(costs.overhead || pnl.overhead),
                logistics: Number(costs.logistics || pnl.logistics),
                customsFees: Number(costs.customsFees || pnl.customsFees),
                paymentIds: revenue.paymentIds,
                note: costs.note || pnl.note
              }, uidOf(currentUser?.id));
              if (!withRevenue.ok) throw new Error(withRevenue.message);
              const next = lockOrderPnl(withRevenue.value, uidOf(currentUser?.id));
              if (!next.ok) throw new Error(next.message);
              await saveErpDocument('erp_order_pnl', next.value);
            }, 'Đã khóa bảng lãi lỗ.')
          }
        >
          Khóa số liệu
        </button>
      )}
    </section>
  );
}

function AttachmentList({
  files,
  recordId,
  collectionName,
  onToast
}: {
  files: OrderAttachment[];
  recordId: string;
  collectionName: 'erp_order_acceptance' | 'erp_order_lots' | 'erp_order_shipments';
  onToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="list-disc pl-4 text-slate-600">
      {files.map((file) => (
        <li key={file.storagePath}>
          <button
            type="button"
            className="font-bold text-indigo-700 underline"
            onClick={() => {
              const popup = window.open('', '_blank');
              if (popup) popup.opener = null;
              void grantOrderRead(recordId, collectionName)
                .then(() => blobUrlFor(file.storagePath))
                .then((url) => {
                  if (popup) popup.location.href = url;
                  else window.location.assign(url);
                  window.setTimeout(() => URL.revokeObjectURL(url), 120000);
                })
                .catch((error: unknown) => {
                  popup?.close();
                  onToast(error instanceof Error ? error.message : 'Không mở được tệp.', 'error');
                });
            }}
          >
            {file.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Cost({ label, saved, value, onChange }: { label: string; saved?: number; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-slate-500">
      {label}{saved ? ` (đã lưu ${money(saved)})` : ''}
      <input value={value} placeholder={saved ? 'Để trống là giữ số đã lưu' : ''} onChange={(event) => onChange(event.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-slate-800" />
    </label>
  );
}

function NoteForm({
  label,
  note,
  setNote,
  busy,
  submit,
  onSubmit
}: {
  label: string;
  note: string;
  setNote: (value: string) => void;
  busy: boolean;
  submit: string;
  onSubmit: () => void;
}) {
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={label} className="w-full rounded-lg border border-slate-300 p-2" rows={2} />
      <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-3 py-1.5 font-bold text-white">
        {submit}
      </button>
    </form>
  );
}

function QaForm({
  note,
  setNote,
  busy,
  onSubmit
}: {
  note: string;
  setNote: (value: string) => void;
  busy: boolean;
  onSubmit: (result: 'PASS' | 'FAIL' | 'REDO') => void;
}) {
  return (
    <div className="space-y-2">
      <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Nhận xét QA/KCS" className="w-full rounded-lg border border-slate-300 p-2" rows={2} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onSubmit('PASS')} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white">Đạt</button>
        <button type="button" disabled={busy} onClick={() => onSubmit('FAIL')} className="rounded-lg bg-rose-700 px-3 py-1.5 font-bold text-white">Không đạt</button>
        <button type="button" disabled={busy} onClick={() => onSubmit('REDO')} className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white">Làm lại</button>
      </div>
    </div>
  );
}

/** Dự phòng: ghi thay khách khi khách không tự xác nhận được trên cổng. Bắt buộc lý do ghi thay. */
function CustomerForm({
  note,
  setNote,
  reason,
  setReason,
  busy,
  onSubmit
}: {
  note: string;
  setNote: (value: string) => void;
  reason: string;
  setReason: (value: string) => void;
  busy: boolean;
  onSubmit: (decision: 'APPROVED' | 'REJECTED') => void;
}) {
  return (
    <details className="rounded-lg border border-slate-200 p-2">
      <summary className="cursor-pointer font-bold text-slate-700">Ghi thay khách (khi khách không xác nhận được trên cổng)</summary>
      <div className="mt-2 space-y-2">
        <label className="block">
          Ý kiến khách hàng
          <textarea value={note} onChange={(event) => setNote(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2" rows={2} />
        </label>
        <label className="block">
          Lý do ghi thay khách
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ví dụ: khách xác nhận qua email ngày …"
            className="mt-1 w-full rounded-lg border border-slate-300 p-2"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => onSubmit('APPROVED')} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white">Ghi thay: khách chấp nhận</button>
          <button type="button" disabled={busy} onClick={() => onSubmit('REJECTED')} className="rounded-lg bg-rose-700 px-3 py-1.5 font-bold text-white">Ghi thay: khách không chấp nhận</button>
        </div>
      </div>
    </details>
  );
}
