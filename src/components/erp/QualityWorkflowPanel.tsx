import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../lib/firebase';
import { viLabel } from '../../lib/viLabels';
import { buildApprovalRequest } from '../../utils/approvals';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { downloadCsv } from '../../utils/csv';
import {
  canApproveEcn,
  canApproveNcr,
  canConfirmScan,
  listEntityScope
} from '../../utils/dutyRoles';
import {
  appendHistory,
  canTransit,
  ecnStatusOf,
  ncrReadyToClose,
  ncrStatusOf,
  scanStatusOf,
  type EcnRecord,
  type NcrRecord,
  type ScanDecision,
  type ScanRecord,
  type StatusEvent
} from '../../utils/qualityLifecycle';
import { RejectReasonDialog } from './RejectReasonDialog';
import {
  QC_STAGES,
  defaultQcOwner,
  isQcStage,
  qcOwnerOf,
  qcOwnerUnits,
  qcRecordOfAccountUnit,
  qcStageLabel,
  type QcStage
} from '../../utils/qualityOwnership';
import { isPlainEcn } from '../../utils/ecnKinds';

type Kind = 'ecn' | 'ncr' | 'scan';

interface QualityWorkflowPanelProps {
  kind: Kind;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  requestStep?: string | null;
  onRequestHandled?: () => void;
}

const COLLECTION: Record<Kind, string> = {
  ecn: 'erp_ecn',
  ncr: 'erp_ncr',
  scan: 'erp_scan_events'
};

const MODULE: Record<Kind, string> = {
  ecn: '07_SAN_PHAM_CAU_HINH',
  ncr: '12_CHAT_LUONG',
  scan: '11_THUC_HIEN_SX'
};

function actorName(name?: string) {
  return name || 'Nhân sự MIG';
}

function entityOf(user: { entity?: string } | null): 'MIG' | 'MVN' | 'MSG' {
  if (user?.entity === 'MVN' || user?.entity === 'MSG') return user.entity;
  return 'MIG';
}

export const QualityWorkflowPanel: React.FC<QualityWorkflowPanelProps> = ({
  kind,
  onShowToast,
  requestStep,
  onRequestHandled
}) => {
  const { currentUser, upsertApproval, recordAuditLog } = useERP();
  const [rows, setRows] = useState<Array<EcnRecord | NcrRecord | ScanRecord>>([]);
  const [mineOnly, setMineOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [productCode, setProductCode] = useState('');
  const [description, setDescription] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [action, setAction] = useState('');
  const [serial, setSerial] = useState('');
  const [stepName, setStepName] = useState(requestStep || '');
  const [decision, setDecision] = useState<ScanDecision>('QC_PASS');
  const [note, setNote] = useState('');
  const [ncrStage, setNcrStage] = useState<QcStage>('IQC');
  const [ncrOwnerUnitId, setNcrOwnerUnitId] = useState('');
  const [unitOnly, setUnitOnly] = useState(false);
  const ncrOwnerOptions = qcOwnerUnits(entityOf(currentUser), ncrStage);
  const ncrOwner =
    ncrOwnerOptions.find((u) => u.id === ncrOwnerUnitId) ||
    defaultQcOwner(entityOf(currentUser), ncrStage, currentUser);
  const draft = useDraftAutosave(`quality-${kind}`, {
    title,
    productCode,
    description,
    ownerName,
    rootCause,
    action,
    serial,
    stepName,
    decision,
    note,
    // Giá trị mặc định (IQC) lưu rỗng để form chưa nhập gì không bị coi là có bản nháp.
    ncrStage: ncrStage === 'IQC' ? '' : ncrStage,
    ncrOwnerUnitId
  });

  useEffect(() => {
    const scope = listEntityScope(currentUser);
    const constraints = scope ? [{ field: 'entity', value: scope }] : [];
    return subscribeErpCollection<EcnRecord | NcrRecord | ScanRecord>(
      COLLECTION[kind],
      // erp_ecn còn chứa loại hồ sơ khác (recordKind) có màn hình riêng.
      (items) => setRows(kind === 'ecn' ? items.filter(isPlainEcn) : items),
      200,
      undefined,
      constraints
    );
  }, [kind, currentUser]);

  useEffect(() => {
    if (kind === 'scan' && requestStep) setStepName(requestStep);
  }, [kind, requestStep]);

  const approver =
    kind === 'ecn' ? canApproveEcn(currentUser) : kind === 'ncr' ? canApproveNcr(currentUser) : canConfirmScan(currentUser);
  const approverHint =
    kind === 'ecn'
      ? 'Trưởng khối R&D / Kỹ thuật hoặc Ban Giám đốc duyệt ECN. Khi chưa duyệt, thay đổi kỹ thuật chưa có hiệu lực.'
      : kind === 'ncr'
        ? 'Trưởng phòng QA/QC hoặc Ban Giám đốc duyệt đóng NCR.'
        : 'Trưởng khối sản xuất, trưởng phòng QA/QC hoặc Ban Giám đốc xác nhận kết quả quét mã.';

  const pendingMine = useMemo(
    () =>
      rows.filter((row) => {
        const status = String((row as { status?: string }).status || '');
        const waiting =
          status === 'PENDING_APPROVAL' || status === 'PENDING_CLOSE' || status === 'PENDING_CONFIRM';
        return waiting && approver;
      }),
    [rows, approver]
  );
  const unitRows = useMemo(
    () => (kind === 'ncr' ? rows.filter((row) => qcRecordOfAccountUnit(row as NcrRecord, currentUser)) : []),
    [rows, kind, currentUser]
  );
  const visible = (mineOnly ? pendingMine : rows).filter(
    (row) => !unitOnly || kind !== 'ncr' || qcRecordOfAccountUnit(row as NcrRecord, currentUser)
  );

  const save = async (record: EcnRecord | NcrRecord | ScanRecord, summary: string) => {
    setBusy(true);
    try {
      await saveErpDocument(COLLECTION[kind], record);
      await recordAuditLog({
        moduleCode: MODULE[kind],
        action: `CAP_NHAT_${kind.toUpperCase()}`,
        targetCode: record.code,
        summary
      });
      onShowToast(summary, 'success');
    } catch (error) {
      onShowToast(error instanceof Error ? error.message : 'Không lưu được hồ sơ.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitForApproval = async (record: EcnRecord | NcrRecord | ScanRecord, label: string) => {
    await upsertApproval(
      buildApprovalRequest({
        id: `apr-${kind}-${record.id}`,
        title: label,
        dept: currentUser?.departmentName || 'Nghiệp vụ',
        requester: actorName(currentUser?.fullName),
        requesterUid: auth.currentUser?.uid || currentUser?.id || '',
        entity: record.entity || entityOf(currentUser),
        sourceType: COLLECTION[kind],
        sourceId: record.id,
        moduleCode: MODULE[kind]
      })
    );
  };

  const createEcn = async (event: React.FormEvent) => {
    event.preventDefault();
    const uid = auth.currentUser?.uid || currentUser?.id || '';
    const code = `ECN-${Date.now()}`;
    const record: EcnRecord = {
      id: `ecn-${Date.now()}`,
      code,
      title: title.trim(),
      productCode: productCode.trim(),
      description: description.trim(),
      status: 'DRAFT',
      entity: entityOf(currentUser),
      requestedBy: actorName(currentUser?.fullName),
      requestedByUid: uid,
      history: appendHistory([], {
        by: actorName(currentUser?.fullName),
        byUid: uid,
        from: '',
        to: 'DRAFT',
        comment: 'Tạo nháp ECN'
      }),
      updatedAt: new Date().toISOString()
    };
    await save(record, `Đã lưu nháp ${code}.`);
    downloadCsv(`${code}.csv`, [
      ['Mã', 'Sản phẩm', 'Nội dung', 'Trạng thái'],
      [code, record.productCode, record.description, 'Nháp']
    ]);
    draft.clearSavedDraft();
    setTitle('');
    setProductCode('');
    setDescription('');
  };

  const createNcr = async (event: React.FormEvent) => {
    event.preventDefault();
    const uid = auth.currentUser?.uid || currentUser?.id || '';
    const code = `NCR-${Date.now()}`;
    const record: NcrRecord = {
      id: `ncr-${Date.now()}`,
      code,
      title: title.trim() || 'Sản phẩm không phù hợp',
      description: description.trim(),
      status: 'OPEN',
      entity: entityOf(currentUser),
      stage: ncrStage,
      ...(ncrOwner ? { ownerUnitId: ncrOwner.id } : {}),
      ownerName: '',
      ownerUid: '',
      rootCause: '',
      correctiveAction: '',
      requestedBy: actorName(currentUser?.fullName),
      requestedByUid: uid,
      history: appendHistory([], {
        by: actorName(currentUser?.fullName),
        byUid: uid,
        from: '',
        to: 'OPEN',
        comment: 'Mở biên bản NCR'
      }),
      updatedAt: new Date().toISOString()
    };
    await save(record, `Đã mở biên bản ${code}.`);
    downloadCsv(`${code}.csv`, [
      ['Mã NCR', 'Khâu kiểm tra', 'Phòng phụ trách', 'Mô tả', 'Trạng thái'],
      [code, qcStageLabel(ncrStage), ncrOwner?.name || '', record.description, 'Mở']
    ]);
    draft.clearSavedDraft();
    setTitle('');
    setDescription('');
    // Đưa khâu và phòng phụ trách về mặc định, nếu không autosave sẽ lưu lại một bản nháp thừa.
    setNcrStage('IQC');
    setNcrOwnerUnitId('');
  };

  const createScan = async (event: React.FormEvent) => {
    event.preventDefault();
    const uid = auth.currentUser?.uid || currentUser?.id || '';
    const code = `MES-${Date.now()}`;
    const record: ScanRecord = {
      id: `scan-${Date.now()}`,
      code,
      stepName: stepName.trim(),
      serialOrCode: serial.trim(),
      decision,
      note: note.trim(),
      status: 'PENDING_CONFIRM',
      entity: entityOf(currentUser),
      requestedBy: actorName(currentUser?.fullName),
      requestedByUid: uid,
      history: appendHistory([], {
        by: actorName(currentUser?.fullName),
        byUid: uid,
        from: '',
        to: 'PENDING_CONFIRM',
        comment: 'Ghi nhận quét mã, chờ xác nhận'
      }),
      updatedAt: new Date().toISOString()
    };
    await save(record, `Đã ghi nhận quét mã ${code}, chờ xác nhận.`);
    await submitForApproval(record, `Xác nhận quét mã ${code} — ${record.stepName}`);
    downloadCsv(`${code}.csv`, [
      ['Công đoạn', 'Mã quét', 'Quyết định', 'Trạng thái'],
      [record.stepName, record.serialOrCode, viLabel(decision), 'Chờ xác nhận']
    ]);
    draft.clearSavedDraft();
    setSerial('');
    setNote('');
    onRequestHandled?.();
  };

  const move = async (
    row: EcnRecord | NcrRecord | ScanRecord,
    to: string,
    comment: string
  ) => {
    const uid = auth.currentUser?.uid || currentUser?.id || '';
    const from = String((row as { status?: string }).status || '');
    if (!canTransit(kind, from, to)) {
      onShowToast('Không chuyển được trạng thái này.', 'error');
      return;
    }
    if (to === 'REJECTED' && !comment.trim()) {
      onShowToast('Cần nhập lý do từ chối.', 'error');
      return;
    }
    if (kind === 'ncr' && to === 'PENDING_CLOSE') {
      const issue = ncrReadyToClose(row as NcrRecord);
      if (issue) {
        onShowToast(issue, 'error');
        return;
      }
    }
    const history = appendHistory((row as { history?: StatusEvent[] }).history, {
      by: actorName(currentUser?.fullName),
      byUid: uid,
      from,
      to,
      comment: comment || viLabel(to)
    });
    const next = {
      ...row,
      status: to,
      history,
      rejectReason: to === 'REJECTED' ? comment : (row as { rejectReason?: string }).rejectReason,
      approvedBy: to === 'APPROVED' || to === 'CLOSED' || to === 'CONFIRMED' ? actorName(currentUser?.fullName) : (row as { approvedBy?: string }).approvedBy,
      approvedAt: to === 'APPROVED' || to === 'CLOSED' || to === 'CONFIRMED' ? new Date().toLocaleString('vi-VN') : (row as { approvedAt?: string }).approvedAt,
      updatedAt: new Date().toISOString()
    } as EcnRecord | NcrRecord | ScanRecord;
    await save(next, `${next.code}: ${viLabel(from) || 'Mới'} → ${viLabel(to)}.`);
    if (to === 'PENDING_APPROVAL' || to === 'PENDING_CLOSE') {
      await submitForApproval(next, `${kind === 'ecn' ? 'Duyệt ECN' : 'Duyệt đóng NCR'} ${next.code}`);
    }
  };

  const patchNcr = async (row: NcrRecord, patch: Partial<NcrRecord>) => {
    const next: NcrRecord = { ...row, ...patch, updatedAt: new Date().toISOString() };
    await save(next, `Đã cập nhật xử lý ${row.code}.`);
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-slate-600">{approverHint}</p>
        <button
          type="button"
          onClick={() => setMineOnly((value) => !value)}
          className={`rounded-full px-3 py-1 text-[11px] font-bold ${
            mineOnly ? 'bg-amber-600 text-white' : 'bg-amber-100 text-amber-900'
          }`}
        >
          Chờ tôi duyệt ({pendingMine.length})
        </button>
        {kind === 'ncr' && (
          <button
            type="button"
            onClick={() => setUnitOnly((value) => !value)}
            className={`rounded-full px-3 py-1 text-[11px] font-bold ${
              unitOnly ? 'bg-indigo-600 text-white' : 'bg-indigo-100 text-indigo-900'
            }`}
          >
            Phòng tôi phụ trách ({unitRows.length})
          </button>
        )}
      </div>
      {!approver && <p className="text-[11px] font-semibold text-slate-500">Bạn chưa có quyền duyệt bước này. Hồ sơ vẫn hiện để theo dõi.</p>}

      <DraftRestoreNotice
        visible={!!draft.savedDraft}
        onDismiss={draft.dismissDraft}
        onRestore={() => {
          const saved = draft.savedDraft;
          if (!saved) return;
          if (typeof saved.title === 'string') setTitle(saved.title);
          if (typeof saved.productCode === 'string') setProductCode(saved.productCode);
          if (typeof saved.description === 'string') setDescription(saved.description);
          if (typeof saved.ownerName === 'string') setOwnerName(saved.ownerName);
          if (typeof saved.rootCause === 'string') setRootCause(saved.rootCause);
          if (typeof saved.action === 'string') setAction(saved.action);
          if (typeof saved.serial === 'string') setSerial(saved.serial);
          if (typeof saved.stepName === 'string') setStepName(saved.stepName);
          if (saved.decision === 'QC_PASS' || saved.decision === 'QC_FAIL' || saved.decision === 'HANDOFF') {
            setDecision(saved.decision);
          }
          if (typeof saved.note === 'string') setNote(saved.note);
          if (isQcStage(saved.ncrStage)) setNcrStage(saved.ncrStage);
          if (typeof saved.ncrOwnerUnitId === 'string') setNcrOwnerUnitId(saved.ncrOwnerUnitId);
          draft.dismissDraft();
        }}
      />

      {kind === 'ecn' && (
        <form onSubmit={createEcn} className="grid grid-cols-1 gap-2 md:grid-cols-4">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tên thay đổi kỹ thuật" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <input required value={productCode} onChange={(e) => setProductCode(e.target.value)} placeholder="Mã sản phẩm / BOM" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Nội dung thay đổi" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <button disabled={busy} className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60">
            <Plus className="h-3.5 w-3.5" /> Lưu nháp ECN
          </button>
        </form>
      )}
      {kind === 'ncr' && (
        <form onSubmit={createNcr} className="grid grid-cols-1 gap-2 md:grid-cols-5">
          <select
            value={ncrStage}
            onChange={(e) => {
              setNcrStage(e.target.value as QcStage);
              setNcrOwnerUnitId('');
            }}
            aria-label="Khâu kiểm tra"
            className="rounded-lg border border-slate-300 bg-white p-2 text-xs font-semibold"
          >
            {QC_STAGES.map((s) => (
              <option key={s.stage} value={s.stage}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            value={ncrOwner?.id || ''}
            onChange={(e) => setNcrOwnerUnitId(e.target.value)}
            aria-label="Phòng phụ trách"
            className="rounded-lg border border-slate-300 bg-white p-2 text-xs font-semibold"
          >
            {ncrOwnerOptions.map((u) => (
              <option key={u.id} value={u.id}>
                Phụ trách: {u.name}
              </option>
            ))}
          </select>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tên biên bản" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mô tả hàng không phù hợp" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <button disabled={busy} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60">
            Lập biên bản NCR
          </button>
        </form>
      )}
      {kind === 'scan' && (
        <form onSubmit={createScan} className="grid grid-cols-1 gap-2 md:grid-cols-5">
          <input required value={stepName} onChange={(e) => setStepName(e.target.value)} placeholder="Công đoạn" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <input required value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Serial / mã quét" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <select value={decision} onChange={(e) => setDecision(e.target.value as ScanDecision)} className="rounded-lg border border-slate-300 bg-white p-2 text-xs font-semibold">
            <option value="QC_PASS">QC đạt</option>
            <option value="QC_FAIL">QC không đạt</option>
            <option value="HANDOFF">Bàn giao công đoạn</option>
          </select>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú" className="rounded-lg border border-slate-300 bg-white p-2 text-xs" />
          <button disabled={busy} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-900 disabled:opacity-60">
            Ghi nhận chờ xác nhận
          </button>
        </form>
      )}

      <div className="space-y-2">
        {visible.length === 0 && <p className="text-xs text-slate-500">Chưa có hồ sơ trong bộ lọc này.</p>}
        {visible.map((row) => {
          const status =
            kind === 'ecn' ? ecnStatusOf(row) : kind === 'ncr' ? ncrStatusOf(row) : scanStatusOf(row);
          const history = (row as { history?: StatusEvent[] }).history || [];
          return (
            <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-mono font-bold text-blue-700">{row.code}</div>
                  <div className="font-bold text-slate-900">{(row as { title?: string }).title || (row as ScanRecord).stepName}</div>
                  <p className="text-slate-600">{(row as { description?: string }).description || (row as ScanRecord).serialOrCode}</p>
                  {kind === 'ncr' && qcOwnerOf(row as NcrRecord) && (
                    <p className="mt-1 text-[11px] font-semibold text-indigo-800">
                      {qcStageLabel((row as NcrRecord).stage)} · Phòng phụ trách: {qcOwnerOf(row as NcrRecord)?.name}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{viLabel(status)}</span>
              </div>
              {kind === 'ncr' && (status === 'OPEN' || status === 'IN_PROGRESS' || status === 'REJECTED') && (
                <form
                  className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    void patchNcr(row as NcrRecord, {
                      ownerName: String(form.get('owner') || ''),
                      ownerUid: auth.currentUser?.uid || '',
                      rootCause: String(form.get('cause') || ''),
                      correctiveAction: String(form.get('action') || '')
                    });
                  }}
                >
                  <input name="owner" defaultValue={(row as NcrRecord).ownerName} placeholder="Người phụ trách" className="rounded-lg border border-slate-300 p-1.5" />
                  <input name="cause" defaultValue={(row as NcrRecord).rootCause} placeholder="Nguyên nhân gốc" className="rounded-lg border border-slate-300 p-1.5" />
                  <input name="action" defaultValue={(row as NcrRecord).correctiveAction} placeholder="Hành động khắc phục" className="rounded-lg border border-slate-300 p-1.5" />
                  <button className="rounded-lg bg-slate-800 px-2 py-1 font-bold text-white">Lưu xử lý</button>
                </form>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {kind === 'ecn' && (status === 'DRAFT' || status === 'REJECTED') && (
                  <button type="button" disabled={busy} onClick={() => move(row, status === 'REJECTED' ? 'DRAFT' : 'PENDING_APPROVAL', status === 'REJECTED' ? 'Mở lại nháp' : 'Trình duyệt')} className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white">
                    {status === 'REJECTED' ? 'Sửa lại nháp' : 'Trình duyệt'}
                  </button>
                )}
                {kind === 'ncr' && (status === 'OPEN' || status === 'REJECTED') && (
                  <button type="button" disabled={busy} onClick={() => move(row, 'IN_PROGRESS', 'Bắt đầu xử lý')} className="rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white">
                    Chuyển đang xử lý
                  </button>
                )}
                {kind === 'ncr' && status === 'IN_PROGRESS' && (
                  <button type="button" disabled={busy} onClick={() => move(row, 'PENDING_CLOSE', 'Trình duyệt đóng')} className="rounded-lg bg-blue-600 px-2.5 py-1 font-bold text-white">
                    Trình duyệt đóng
                  </button>
                )}
                {approver && kind === 'ecn' && status === 'PENDING_APPROVAL' && (
                  <button type="button" disabled={busy} onClick={() => move(row, 'APPROVED', 'Duyệt thay đổi kỹ thuật')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Duyệt
                  </button>
                )}
                {approver && kind === 'ncr' && status === 'PENDING_CLOSE' && (
                  <button type="button" disabled={busy} onClick={() => move(row, 'CLOSED', 'Đóng NCR')} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white">
                    Duyệt đóng
                  </button>
                )}
                {approver && kind === 'scan' && status === 'PENDING_CONFIRM' && (
                  <button type="button" disabled={busy} onClick={() => move(row, 'CONFIRMED', 'Xác nhận kết quả quét')} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white">
                    Xác nhận
                  </button>
                )}
                {approver && (status === 'PENDING_APPROVAL' || status === 'PENDING_CLOSE' || status === 'PENDING_CONFIRM') && (
                  <button type="button" disabled={busy} onClick={() => setRejectId(row.id)} className="rounded-lg bg-slate-200 px-2.5 py-1 font-semibold text-slate-700">
                    Từ chối
                  </button>
                )}
                {!approver && (status === 'PENDING_APPROVAL' || status === 'PENDING_CLOSE' || status === 'PENDING_CONFIRM') && (
                  <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">Chờ đúng vai trò duyệt</span>
                )}
              </div>
              {history.length > 0 && (
                <ol className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
                  {history.map((event, index) => (
                    <li key={`${event.at}-${index}`}>
                      {new Date(event.at).toLocaleString('vi-VN')} · {event.by}: {viLabel(event.from) || 'Mới'} → {viLabel(event.to)}
                      {event.comment ? ` — ${event.comment}` : ''}
                    </li>
                  ))}
                </ol>
              )}
            </article>
          );
        })}
      </div>

      <RejectReasonDialog
        open={!!rejectId}
        title="Từ chối hồ sơ"
        message="Lý do được lưu vào lịch sử và người lập xem được."
        busy={busy}
        onClose={() => setRejectId(null)}
        onConfirm={(reason) => {
          const row = rows.find((item) => item.id === rejectId);
          setRejectId(null);
          if (row) void move(row, 'REJECTED', reason);
        }}
      />
    </div>
  );
};
