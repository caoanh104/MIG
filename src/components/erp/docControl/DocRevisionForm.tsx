import { isGateReviewRecord } from '../../../utils/gateReviews';
import React, { useEffect, useMemo, useState } from 'react';
import { DraftRestoreNotice } from '../../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../../hooks/useDraftAutosave';
import { useERP } from '../../../context/ERPContext';
import { auth, subscribeErpCollection } from '../../../lib/firebase';
import { appendDocFile, saveDocRevision, uploadDocFile } from '../../../lib/docControlApi';
import { PRODUCTS_LIST } from '../../../data/migData';
import { docFileAcceptAttribute, docFileIssue, DOC_MAX_FILES_PER_GRANT, DOC_MAX_FILES_PER_REVISION } from '../../../utils/docFileTypes';
import {
  buildLinkKeys,
  hoChiMinhToday,
  nextRevisionLabel,
  revisionDocId,
  type DocControlSettings,
  type DocLinks,
  type DocRegisterRecord,
  type DocRevisionRecord,
} from '../../../utils/docControl';

interface DraftShape {
  changeSummary: string;
  ecnId: string;
  effectiveFrom: string;
  trialScope: string;
  externalRef: string;
  productCodes: string;
  modelCodes: string;
  pcbRevs: string;
  contractIds: string;
  planIds: string;
  lotIds: string;
}

export function DocRevisionForm({
  register,
  revisions,
  settings,
  editing,
  onClose,
  onShowToast,
}: {
  register: DocRegisterRecord;
  revisions: DocRevisionRecord[];
  settings: DocControlSettings | null;
  editing: DocRevisionRecord | null;
  onClose: () => void;
  onShowToast?: (message: string, type?: 'success' | 'info' | 'error') => void;
}) {
  const { currentUser, recordAuditLog } = useERP();
  const scheme = register.revScheme || settings?.revScheme || 'ALPHA';
  const label = editing?.label || nextRevisionLabel(revisions.map((rev) => rev.label), scheme);
  const revId = editing?.id || revisionDocId(register.id, label);
  const [changeSummary, setChangeSummary] = useState(editing?.changeSummary || '');
  const [ecnId, setEcnId] = useState(editing?.ecnId || '');
  const [effectiveFrom, setEffectiveFrom] = useState(editing?.effectiveFrom || hoChiMinhToday());
  const [trialScope, setTrialScope] = useState(editing?.trialScope || '');
  const [externalRef, setExternalRef] = useState(editing?.externalRef || '');
  const [productCodes, setProductCodes] = useState((editing?.links.productCodes || []).join(', '));
  const [modelCodes, setModelCodes] = useState((editing?.links.modelCodes || []).join(', '));
  const [pcbRevs, setPcbRevs] = useState((editing?.links.pcbRevs || []).join(', '));
  const [contractIds, setContractIds] = useState((editing?.links.contractIds || []).join(', '));
  const [planIds, setPlanIds] = useState((editing?.links.planIds || []).join(', '));
  const [lotIds, setLotIds] = useState((editing?.links.lotIds || []).join(', '));
  const [files, setFiles] = useState(editing?.files || []);
  const [ecns, setEcns] = useState<Array<{ id: string; code: string; title: string }>>([]);
  const [contracts, setContracts] = useState<Array<{ id: string; code?: string }>>([]);
  const [plans, setPlans] = useState<Array<{ id: string; code?: string; title?: string }>>([]);
  const [lots, setLots] = useState<Array<{ id: string; lotCode?: string }>>([]);
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);
  const draftValue = { changeSummary, ecnId, effectiveFrom, trialScope, externalRef, productCodes, modelCodes, pcbRevs, contractIds, planIds, lotIds };
  const draft = useDraftAutosave<DraftShape>(`doc-rev-${revId}`, draftValue, !editing);

  useEffect(() => {
    const stopEcn = subscribeErpCollection<{ id: string; code: string; title: string }>('erp_ecn', (items) => setEcns(items.filter((item) => !isGateReviewRecord(item))), 100, undefined, [{ field: 'entity', value: register.entity }]);
    const stopContracts = subscribeErpCollection<{ id: string; code?: string }>('erp_contracts', setContracts, 100, undefined, [{ field: 'entity', value: register.entity }]);
    const stopPlans = subscribeErpCollection<{ id: string; code?: string; title?: string }>('erp_execution_plans', setPlans, 100, undefined, [{ field: 'entity', value: register.entity }]);
    const stopLots = subscribeErpCollection<{ id: string; lotCode?: string }>('erp_order_lots', setLots, 100, undefined, [{ field: 'entity', value: register.entity }]);
    return () => {
      stopEcn();
      stopContracts();
      stopPlans();
      stopLots();
    };
  }, [register.entity]);

  const links: DocLinks = useMemo(() => ({
    productCodes: split(productCodes),
    modelCodes: split(modelCodes),
    pcbRevs: split(pcbRevs),
    contractIds: split(contractIds),
    planIds: split(planIds),
    lotIds: split(lotIds),
  }), [productCodes, modelCodes, pcbRevs, contractIds, planIds, lotIds]);

  const persist = async (nextFiles = files) => {
    const uid = auth.currentUser?.uid || '';
    const now = new Date().toISOString();
    const revision: DocRevisionRecord = {
      id: revId,
      docId: register.id,
      code: register.code,
      entity: register.entity,
      folderGroup: register.folderGroup,
      label,
      status: editing?.status || 'DRAFT',
      approvalState: editing?.approvalState || 'NONE',
      targetStatus: '',
      approvalId: editing?.approvalId || '',
      changeSummary: changeSummary.trim(),
      ecnId: ecnId.trim(),
      effectiveFrom,
      trialScope: trialScope.trim(),
      links,
      linkKeys: buildLinkKeys(links),
      files: nextFiles,
      externalRef: externalRef.trim(),
      authorUid: editing?.authorUid || uid,
      authorName: editing?.authorName || currentUser?.fullName || '',
      submittedAt: editing?.submittedAt || '',
      submittedByUid: editing?.submittedByUid || '',
      decidedAt: editing?.decidedAt || '',
      decidedByUid: editing?.decidedByUid || '',
      decidedByName: editing?.decidedByName || '',
      rejectReason: editing?.rejectReason || '',
      releasedAt: editing?.releasedAt || '',
      obsoletedAt: editing?.obsoletedAt || '',
      obsoleteReason: editing?.obsoleteReason || '',
      supersededByRevId: editing?.supersededByRevId || '',
      supersedesRevId: editing?.supersedesRevId || '',
      history: editing?.history || [{
        at: now,
        by: currentUser?.fullName || '',
        byUid: uid,
        from: '',
        to: 'DRAFT',
        comment: 'Tạo phiên bản nháp.',
      }],
      updatedAt: now,
      updatedByUid: uid,
    };
    if (!revision.changeSummary) throw new Error('Cần ghi lý do / nội dung thay đổi.');
    await saveDocRevision(revision);
    await recordAuditLog({
      moduleCode: '21_KIEM_SOAT_TAI_LIEU',
      action: 'DOC_DRAFT',
      targetId: revId,
      targetCode: register.code,
      summary: editing ? `Sửa nháp ${register.code} Rev ${label}.` : `Tạo nháp ${register.code} Rev ${label}.`,
      entity: register.entity,
    });
    draft.clearSavedDraft();
  };

  const onDrop = async (list: FileList | File[]) => {
    const batch = [...list].slice(0, DOC_MAX_FILES_PER_GRANT);
    if (files.length + batch.length > DOC_MAX_FILES_PER_REVISION) {
      onShowToast?.('Mỗi phiên bản tối đa 20 tệp.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (!editing) await persist(files);
      let next = files;
      for (const file of batch) {
        const issue = docFileIssue(file.name, file.size);
        if (issue) throw new Error(issue);
        setProgress(`Đang tải ${file.name}…`);
        const saved = await uploadDocFile({ id: revId, entity: register.entity, docId: register.id, files: next }, file, (ratio) => {
          setProgress(`Đang tải ${file.name}: ${Math.round(ratio * 100)}%`);
        });
        next = [...next, saved];
        await appendDocFile(revId, next);
        setFiles(next);
      }
      setProgress('');
      onShowToast?.('Đã đính kèm tệp.', 'success');
    } catch (error) {
      onShowToast?.(error instanceof Error ? error.message : 'Không tải được tệp.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        persist().then(() => {
          onShowToast?.('Đã lưu phiên bản nháp.', 'success');
          onClose();
        }).catch((error: unknown) => {
          onShowToast?.(error instanceof Error ? error.message : 'Không lưu được phiên bản.', 'error');
        }).finally(() => setBusy(false));
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold">{editing ? `Sửa Rev ${label}` : `Phiên bản mới Rev ${label}`}</h3>
        <button type="button" onClick={onClose} className="text-sm text-slate-500">Đóng</button>
      </div>
      <DraftRestoreNotice
        visible={Boolean(draft.savedDraft)}
        onRestore={() => {
          const saved = draft.savedDraft;
          if (!saved) return;
          setChangeSummary(saved.changeSummary || '');
          setEcnId(saved.ecnId || '');
          setEffectiveFrom(saved.effectiveFrom || hoChiMinhToday());
          setTrialScope(saved.trialScope || '');
          setExternalRef(saved.externalRef || '');
          setProductCodes(saved.productCodes || '');
          setModelCodes(saved.modelCodes || '');
          setPcbRevs(saved.pcbRevs || '');
          setContractIds(saved.contractIds || '');
          setPlanIds(saved.planIds || '');
          setLotIds(saved.lotIds || '');
          draft.dismissDraft();
        }}
        onDismiss={draft.dismissDraft}
      />
      <p className="text-xs text-slate-500">Mã phiên bản được cấp tự động ({scheme === 'NUMERIC' ? 'số' : 'chữ'}). Không nhập tay.</p>
      <label className="block text-sm">
        Lý do / nội dung thay đổi
        <textarea required value={changeSummary} onChange={(event) => setChangeSummary(event.target.value)} maxLength={2000} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" rows={3} />
      </label>
      <label className="block text-sm">
        ECN (không bắt buộc ở giai đoạn này)
        <select value={ecnId} onChange={(event) => setEcnId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
          <option value="">Không gắn ECN</option>
          {ecns.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.title}</option>)}
        </select>
      </label>
      <label className="block text-sm">
        Ngày hiệu lực
        <input type="date" min={hoChiMinhToday()} value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} className="mt-1 rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <label className="block text-sm">
        Phạm vi thử nghiệm
        <input value={trialScope} onChange={(event) => setTrialScope(event.target.value)} maxLength={500} placeholder="Lô hoặc line chạy thử" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Mã sản phẩm" value={productCodes} onChange={setProductCodes} listId="doc-products" />
        <datalist id="doc-products">
          {PRODUCTS_LIST.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
        </datalist>
        <Field label="Mã model" value={modelCodes} onChange={setModelCodes} />
        <Field label="PCB rev" value={pcbRevs} onChange={setPcbRevs} />
        <SelectList label="Hợp đồng" value={contractIds} onChange={setContractIds} options={contracts.map((item) => ({ id: item.id, label: item.code || item.id }))} />
        <SelectList label="Kế hoạch" value={planIds} onChange={setPlanIds} options={plans.map((item) => ({ id: item.id, label: item.code || item.title || item.id }))} />
        <SelectList label="Lô" value={lotIds} onChange={setLotIds} options={lots.map((item) => ({ id: item.id, label: item.lotCode || item.id }))} />
      </div>
      <label className="block text-sm">
        Nơi lưu ngoài (nếu tệp không tải lên)
        <input value={externalRef} onChange={(event) => setExternalRef(event.target.value)} maxLength={500} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <div
        className="rounded-xl border border-dashed border-slate-300 p-4 text-sm"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void onDrop(event.dataTransfer.files);
        }}
      >
        <p>Kéo thả tệp kỹ thuật (PDF, ảnh, Excel, Word, ZIP, CSV, STEP, IGES, BIN, HEX) hoặc chọn từ máy.</p>
        <input
          type="file"
          multiple
          accept={docFileAcceptAttribute()}
          className="mt-2 text-sm"
          onChange={(event) => {
            if (event.target.files) void onDrop(event.target.files);
            event.target.value = '';
          }}
        />
        {progress && <p className="mt-2 text-teal-800">{progress}</p>}
        <ul className="mt-2 space-y-1 text-xs text-slate-600">
          {files.map((file) => (
            <li key={file.storagePath}>{file.name} · SHA-256 (chưa xác minh) {file.sha256Client}</li>
          ))}
        </ul>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white">Lưu nháp</button>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Hủy</button>
      </div>
    </form>
  );
}

function split(value: string): string[] {
  return value.split(/[,;\n]/).map((item) => item.trim()).filter(Boolean).slice(0, 20);
}

function Field({ label, value, onChange, listId }: { label: string; value: string; onChange: (value: string) => void; listId?: string }) {
  return (
    <label className="block text-sm">
      {label}
      <input list={listId} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Cách nhau bởi dấu phẩy" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
    </label>
  );
}

function SelectList({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ id: string; label: string }> }) {
  return (
    <label className="block text-sm">
      {label}
      <select
        multiple
        value={split(value)}
        onChange={(event) => onChange([...event.target.selectedOptions].map((option) => option.value).join(', '))}
        className="mt-1 h-24 w-full rounded-lg border border-slate-300 px-2 py-1"
      >
        {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>
  );
}
