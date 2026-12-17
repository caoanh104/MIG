/**
 * Lưu đồ V10.03 giai đoạn IV (chuẩn bị hợp đồng) trên thẻ hợp đồng: Ban TGĐ duyệt hợp đồng, yêu cầu đặt cọc,
 * trạng thái nhận cọc (từ phiếu thu Kế toán đã xác nhận), Ban TGĐ cho phép bắt đầu khi chưa nhận cọc,
 * PO của khách và bản hợp đồng đã ký. Logic ở src/utils/contractGates.ts.
 */
import { useMemo, useState } from 'react';
import { Modal } from '../common/Modal';
import { useERP } from '../../context/ERPContext';
import { auth, updateErpDocumentFields } from '../../lib/firebase';
import { grantOrderRead, uploadOrderFile } from '../../lib/orderUpload';
import { blobUrlFor } from '../../lib/supportStorage';
import { buildApprovalRequest } from '../../utils/approvals';
import type { ContractFile, ERPContract } from '../../types/erp';
import {
  CONTRACT_FILE_LABELS,
  addContractFile,
  buildDepositRequirement,
  buildDepositWaiver,
  canAttachContractFile,
  canEditDeposit,
  canWaiveDeposit,
  contractApprovalLabel,
  contractBoardApproved,
  depositStatus,
  depositSummary,
  productionStartGate,
  viDate,
  waiverByBoard
} from '../../utils/contractGates';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

const FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx';
const inputClass = 'w-full rounded-lg border border-slate-300 px-2 py-1.5';

/** Trạng thái cọc của hợp đồng, dùng chung cho thẻ hợp đồng và nút mở sản xuất. */
export function useDepositStatus(contract: ERPContract) {
  const { payments, userAccounts } = useERP();
  return useMemo(
    () => depositStatus(contract, payments, undefined, waiverByBoard(userAccounts)),
    [contract, payments, userAccounts]
  );
}

/** Cảnh báo đỏ khi chưa nhận cọc; trả về lý do chặn (chặn mềm) hoặc ''. */
export function DepositStartWarning({ contract }: { contract: ERPContract }) {
  const status = useDepositStatus(contract);
  const gate = productionStartGate(status);
  if (!status.required || status.received) return null;
  return (
    <p role="alert" className={gate.ok ? 'font-semibold text-amber-800' : 'font-bold text-rose-700'}>
      {gate.ok
        ? status.waived
          ? `${depositSummary(status)} Ban TGĐ đã cho phép bắt đầu: ${contract.depositWaiver?.by}${contract.depositWaiver?.note ? ` · ${contract.depositWaiver.note}` : ''}.`
          : `${depositSummary(status)} Hợp đồng không chặn bắt đầu sản xuất khi chưa nhận cọc.`
        : gate.message}
    </p>
  );
}

export function ContractStartPanel({ contract, onToast }: { contract: ERPContract; onToast: Toast }) {
  const [open, setOpen] = useState(false);
  const status = useDepositStatus(contract);
  const approved = contractBoardApproved(contract);
  const files = contract.contractFiles || [];
  return (
    <div className="space-y-1">
      <div className={`text-[11px] font-bold ${approved ? 'text-emerald-300' : 'text-rose-300'}`}>{contractApprovalLabel(contract)}</div>
      <div className={`text-[11px] ${status.required && !status.received ? 'font-bold text-rose-300' : 'text-slate-300'}`}>
        {depositSummary(status)}
        {status.waived && !status.received ? ' Ban TGĐ đã cho phép bắt đầu.' : ''}
      </div>
      <div className="text-[11px] text-slate-400">
        PO: {files.filter((item) => item.kind === 'PO').length} tệp · Hợp đồng đã ký: {files.filter((item) => item.kind === 'SIGNED').length} tệp
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-lg border border-rose-300/40 px-2 py-1.5 text-[11px] font-bold text-rose-100"
      >
        Duyệt hợp đồng, đặt cọc, PO
      </button>
      {open && <ContractStartDialog contract={contract} onClose={() => setOpen(false)} onToast={onToast} />}
    </div>
  );
}

function ContractStartDialog({ contract, onClose, onToast }: { contract: ERPContract; onClose: () => void; onToast: Toast }) {
  const { currentUser, approvals, upsertApproval } = useERP();
  const status = useDepositStatus(contract);
  const uid = auth.currentUser?.uid || '';
  const entity = contract.entity || 'MIG';
  const canEdit = canEditDeposit(currentUser, entity);
  const canWaive = canWaiveDeposit(currentUser);
  const canAttach = canAttachContractFile(currentUser, entity);
  const req = contract.depositRequirement;
  const [mode, setMode] = useState<string>(req?.mode || 'PERCENT');
  const [value, setValue] = useState(String(req?.value ?? 30));
  const [dueDate, setDueDate] = useState(req?.dueDate || '');
  const [blockStart, setBlockStart] = useState(req ? req.blockStart : true);
  const [note, setNote] = useState(req?.note || '');
  const [waiverNote, setWaiverNote] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingApproval = approvals.find(
    (item) => item.sourceType === 'erp_contracts' && item.sourceId === contract.id && item.status === 'Chờ phê duyệt'
  );

  const run = async (work: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await work();
      onToast(ok, 'success');
    } catch (error) {
      onToast(error instanceof Error && error.message && !error.message.startsWith('{') ? error.message : 'Không lưu được. Kiểm tra quyền của tài khoản.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitForApproval = () =>
    run(async () => {
      await updateErpDocumentFields('erp_contracts', contract.id, { approvalStatus: 'PENDING', updatedAt: new Date().toISOString() });
      await upsertApproval(
        buildApprovalRequest({
          id: `apr-contract-${contract.id}-r${Date.now().toString(36)}`.slice(0, 128),
          title: `Trình duyệt hợp đồng ${contract.code} — ${contract.partnerName}`,
          dept: currentUser?.departmentName || 'Phòng Kinh doanh',
          requester: currentUser?.fullName || 'Kinh doanh',
          requesterUid: currentUser?.id,
          entity,
          sourceType: 'erp_contracts',
          sourceId: contract.id,
          moduleCode: 'KD06'
        })
      );
    }, 'Đã trình Ban Tổng Giám đốc duyệt hợp đồng.');

  const saveDeposit = () => {
    const result = buildDepositRequirement(
      { mode, value: Number(value), dueDate, blockStart, note },
      contract.value,
      { uid, name: currentUser?.fullName || '' }
    );
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    void run(
      () => updateErpDocumentFields('erp_contracts', contract.id, { depositRequirement: result.value, updatedAt: new Date().toISOString() }),
      'Đã lưu yêu cầu đặt cọc.'
    );
  };

  const clearDeposit = () =>
    run(
      () => updateErpDocumentFields('erp_contracts', contract.id, { depositRequirement: null, updatedAt: new Date().toISOString() }),
      'Đã bỏ yêu cầu đặt cọc.'
    );

  const waive = () => {
    const result = buildDepositWaiver(currentUser, uid, waiverNote);
    if (!result.ok) {
      onToast(result.message, 'error');
      return;
    }
    void run(
      () => updateErpDocumentFields('erp_contracts', contract.id, { depositWaiver: result.value, updatedAt: new Date().toISOString() }),
      'Đã cho phép bắt đầu khi chưa nhận cọc.'
    );
  };

  const revokeWaiver = () =>
    run(
      () => updateErpDocumentFields('erp_contracts', contract.id, { depositWaiver: null, updatedAt: new Date().toISOString() }),
      'Đã thu hồi cho phép bắt đầu khi chưa nhận cọc.'
    );

  const attach = (kind: ContractFile['kind'], file: File | undefined) => {
    if (!file) return;
    void run(async () => {
      const uploaded = await uploadOrderFile(contract.id, 'erp_contracts', file);
      const next = addContractFile(contract, uploaded, kind, uid);
      if (!next.ok) throw new Error(next.message);
      await updateErpDocumentFields('erp_contracts', contract.id, { ...next.value, updatedAt: new Date().toISOString() });
    }, `Đã lưu ${file.name}.`);
  };

  const openFile = (file: ContractFile) => {
    const popup = window.open('', '_blank');
    if (popup) popup.opener = null;
    void grantOrderRead(contract.id, 'erp_contracts')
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
  };

  const gate = productionStartGate(status);

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="max-h-[88vh] w-full max-w-xl space-y-4 overflow-auto rounded-2xl bg-white p-5 text-xs text-slate-800">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Chuẩn bị hợp đồng — {contract.code}</h4>
            <p className="text-slate-500">Bước IV lưu đồ: Ban TGĐ duyệt hợp đồng, yêu cầu đặt cọc, PO và hợp đồng đã ký.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5">
            Đóng
          </button>
        </div>

        <section className="space-y-2 rounded-xl border border-slate-200 p-3">
          <h5 className="font-bold text-slate-900">1. Ban Tổng Giám đốc duyệt hợp đồng</h5>
          <p className={contractBoardApproved(contract) ? 'font-semibold text-emerald-800' : 'font-bold text-rose-700'}>
            {contractApprovalLabel(contract)}.
            {!contractBoardApproved(contract) && ' Kế hoạch thực hiện / sản xuất chỉ trình được sau khi Ban TGĐ duyệt.'}
          </p>
          {contractBoardApproved(contract) && (
            <p className="text-slate-600">Đã báo Ban Công nghệ (chuẩn bị BOM, tài liệu) và Kế toán (theo dõi cọc, công nợ) lúc Ban TGĐ duyệt.</p>
          )}
          {pendingApproval && <p className="text-slate-600">Tờ trình đang chờ Ban TGĐ: {pendingApproval.title}.</p>}
          {!contractBoardApproved(contract) && !pendingApproval && canEdit && (
            <button type="button" disabled={busy} onClick={() => void submitForApproval()} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white disabled:opacity-50">
              Trình Ban TGĐ duyệt hợp đồng
            </button>
          )}
        </section>

        <section className="space-y-2 rounded-xl border border-slate-200 p-3">
          <h5 className="font-bold text-slate-900">2. Đặt cọc</h5>
          <p className={status.required && !status.received ? 'font-bold text-rose-700' : 'text-slate-700'}>{depositSummary(status)}</p>
          {status.required && (
            <p className="text-slate-600">
              {status.receipts.length
                ? `Phiếu thu Kế toán đã xác nhận: ${status.receipts.join(', ')}.`
                : 'Chưa có phiếu thu nào được Kế toán xác nhận.'}{' '}
              Kế toán lập và xác nhận phiếu thu (loại Đặt cọc) gắn với hợp đồng này ở phân hệ Tài chính; tiền đã xác nhận đủ mức cọc thì tự chuyển "đã nhận cọc".
            </p>
          )}
          {req && (
            <p className="text-slate-500">
              Ghi bởi {req.by}: {req.mode === 'PERCENT' ? `${req.value}% giá trị hợp đồng` : 'số tiền cố định'}, hạn {viDate(req.dueDate)}
              {req.blockStart ? ', chưa nhận cọc chưa bắt đầu sản xuất / mua NVL' : ', chỉ cảnh báo'}
              {req.note ? ` · ${req.note}` : ''}.
            </p>
          )}
          {canEdit && (
            <div className="space-y-2 rounded-lg bg-slate-50 p-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-slate-500">
                  Cọc theo
                  <select value={mode} onChange={(e) => setMode(e.target.value)} className={inputClass}>
                    <option value="PERCENT">% giá trị hợp đồng</option>
                    <option value="AMOUNT">Số tiền (đ)</option>
                  </select>
                </label>
                <label className="text-slate-500">
                  {mode === 'PERCENT' ? 'Phần trăm' : 'Số tiền'}
                  <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className={inputClass} />
                </label>
                <label className="text-slate-500">
                  Hạn nộp cọc
                  <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} />
                </label>
                <label className="flex items-center gap-2 pt-4 text-slate-700">
                  <input type="checkbox" checked={blockStart} onChange={(e) => setBlockStart(e.target.checked)} />
                  Chưa nhận cọc chưa bắt đầu sản xuất / mua NVL
                </label>
              </div>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (điều khoản cọc trong hợp đồng)" className={inputClass} />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={saveDeposit} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white disabled:opacity-50">
                  Lưu yêu cầu đặt cọc
                </button>
                {req && (
                  <button type="button" disabled={busy} onClick={() => void clearDeposit()} className="rounded-lg bg-slate-200 px-3 py-1.5 font-bold disabled:opacity-50">
                    Không yêu cầu cọc
                  </button>
                )}
              </div>
            </div>
          )}
          {!gate.ok && <p role="alert" className="font-bold text-rose-700">{gate.message}</p>}
          {contract.depositWaiver && (
            <p className="font-semibold text-amber-800">
              Ban TGĐ cho phép bắt đầu khi chưa nhận cọc: {contract.depositWaiver.by} · {contract.depositWaiver.note}
              {status.waived ? '' : ' (người ghi không phải Ban TGĐ, không có hiệu lực)'}
            </p>
          )}
          {canWaive && status.required && !status.received && !contract.depositWaiver && (
            <div className="space-y-2 rounded-lg bg-amber-50 p-2">
              <input value={waiverNote} onChange={(e) => setWaiverNote(e.target.value)} placeholder="Lý do cho phép bắt đầu khi chưa nhận cọc" className={inputClass} />
              <button type="button" disabled={busy} onClick={waive} className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white disabled:opacity-50">
                Ban TGĐ cho phép bắt đầu khi chưa nhận cọc
              </button>
            </div>
          )}
          {canWaive && contract.depositWaiver && (
            <button type="button" disabled={busy} onClick={() => void revokeWaiver()} className="rounded-lg bg-slate-200 px-3 py-1.5 font-bold disabled:opacity-50">
              Thu hồi cho phép
            </button>
          )}
        </section>

        <section className="space-y-2 rounded-xl border border-slate-200 p-3">
          <h5 className="font-bold text-slate-900">3. PO của khách, hợp đồng đã ký</h5>
          {(['PO', 'SIGNED'] as const).map((kind) => {
            const rows = (contract.contractFiles || []).filter((item) => item.kind === kind);
            return (
              <div key={kind} className="space-y-1">
                <div className="font-semibold text-slate-700">{CONTRACT_FILE_LABELS[kind]}</div>
                {rows.length === 0 && <p className="text-slate-500">Chưa có tệp.</p>}
                <ul className="list-disc pl-4">
                  {rows.map((file) => (
                    <li key={file.storagePath}>
                      <button type="button" onClick={() => openFile(file)} className="font-bold text-indigo-700 underline">
                        {file.name}
                      </button>
                      <span className="text-slate-500"> · {new Date(file.at).toLocaleDateString('vi-VN')}</span>
                    </li>
                  ))}
                </ul>
                {canAttach && (
                  <input
                    type="file"
                    accept={FILE_ACCEPT}
                    disabled={busy}
                    aria-label={`Tải ${CONTRACT_FILE_LABELS[kind]}`}
                    onChange={(event) => {
                      attach(kind, event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                )}
              </div>
            );
          })}
          <p className="text-slate-500">Ảnh, PDF, Word, Excel; tối đa 30 MB mỗi tệp. Ban TGĐ, Kế toán và Kinh doanh mở được tệp.</p>
        </section>
      </div>
    </Modal>
  );
}
