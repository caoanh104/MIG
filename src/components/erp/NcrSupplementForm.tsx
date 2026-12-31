import React, { useEffect, useMemo, useState } from 'react';
import type { ERPPricePolicy, ERPUserAccount } from '../../types/erp';
import type { NcrRecord } from '../../utils/qualityLifecycle';
import {
  ncrAnchorDate,
  applyNcrDraftChange,
  buyerOptions,
  catalogProducts,
  countNcrFiles,
  draftFromRecord,
  emptyNcrDraft,
  formatBytes,
  formatVnDate,
  ncrAttachmentIssue,
  ncrContentType,
  ncrDeadline,
  ncrDisplayedHeads,
  ncrDisplayedProduction,
  ncrDueApplies,
  ncrDueLabel,
  ncrDueState,
  ncrFileKind,
  supplementFromDraft,
  supplementIssue,
  todayIso,
  type NcrDefectFile,
  type NcrDraft,
  type NcrSupplementFields
} from '../../utils/ncrSupplement';

const fieldClass = 'w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <label className="block min-w-0 space-y-1 text-[11px] font-semibold text-slate-600">{children}</label>;
}

export function NcrDueBanner({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950">
      <div className="font-bold">Sắp đến hạn và quá hạn ({lines.length})</div>
      <p className="mt-1">
        Hiện trên màn hình này để người trực tiếp mua hàng, Trưởng phòng Mua hàng và Quản lý Sản xuất theo dõi biên bản IQC. Không gửi email hay tin nhắn ra ngoài ứng dụng.
      </p>
      <ul className="mt-2 space-y-1">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function NcrSummary({
  row,
  accounts,
  today
}: {
  row: NcrRecord;
  accounts: ERPUserAccount[];
  today: string;
}) {
  const deadline = ncrDeadline(row);
  const state = ncrDueApplies(row) ? ncrDueState(deadline.due, today) : 'NONE';
  const heads = ncrDisplayedHeads(row, accounts, row.entity);
  const production = ncrDisplayedProduction(row, accounts, row.entity);
  const files = row.defectFiles || [];
  const counts = countNcrFiles(files);
  return (
    <div className="mt-2 space-y-1 text-[11px] text-slate-700">
      <p>
        Mã sản phẩm: <span className="font-semibold">{row.productCode || 'Chưa chọn'}</span>
        {row.productName ? ` — ${row.productName}` : ''}
        {' · '}Nhà cung cấp: <span className="font-semibold">{row.supplierName || 'Chưa nhập'}</span>
      </p>
      <p>
        Ngày lập: {formatVnDate(deadline.issued) || 'Chưa rõ'}
        {' · '}Hạn xử lý:{' '}
        {deadline.due ? (
          <>
            <span className="font-semibold">{formatVnDate(deadline.due)}</span>
            {deadline.days != null ? ` (${deadline.days} ngày từ ngày lập)` : ''}
          </>
        ) : (
          'Chưa đặt'
        )}
        {state !== 'NONE' && (
          <span
            className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              state === 'OVERDUE' ? 'bg-rose-100 text-rose-800' : state === 'DUE_SOON' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {ncrDueLabel(state)}
          </span>
        )}
      </p>
      <p>
        Người mua: <span className="font-semibold">{row.buyerName || 'Chưa chọn'}</span>
        {' · '}Trưởng phòng Mua hàng:{' '}
        <span className="font-semibold">
          {heads.length ? heads.map((head) => head.name).join(', ') : 'Chưa có trên hồ sơ nhân sự của pháp nhân này'}
        </span>
        {' · '}Quản lý Sản xuất:{' '}
        <span className="font-semibold">
          {production.length
            ? production.map((person) => person.name).join(', ')
            : 'Chưa có trên hồ sơ nhân sự của pháp nhân này'}
        </span>
      </p>
      {files.length > 0 && (
        <p>
          Tệp hàng lỗi: {counts.images} ảnh, {counts.pdfs} PDF
        </p>
      )}
    </div>
  );
}

function ProductSupplierDeadline({
  entity,
  accounts,
  policies,
  draft,
  onChange,
  legacyBuyerUid,
  legacyBuyerName,
  issuedFallback
}: {
  entity: string;
  accounts: ERPUserAccount[];
  policies: ERPPricePolicy[];
  draft: NcrDraft;
  onChange: (next: NcrDraft) => void;
  legacyBuyerUid?: string;
  legacyBuyerName?: string;
  issuedFallback: string;
}) {
  const catalog = useMemo(() => catalogProducts(entity, policies), [entity, policies]);
  const buyers = useMemo(() => buyerOptions(accounts, entity), [accounts, entity]);
  const heads = useMemo(() => ncrDisplayedHeads({ purchasingHeads: [] }, accounts, entity), [accounts, entity]);
  const production = useMemo(
    () => ncrDisplayedProduction({ productionManagers: [] }, accounts, entity),
    [accounts, entity]
  );
  const issued = draft.issuedOn || issuedFallback;
  const set = (patch: Partial<NcrDraft>) => onChange(applyNcrDraftChange(draft, patch, issuedFallback));
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2 md:grid-cols-2">
      <FieldLabel>
        Mã sản phẩm
        <select
          aria-label="Mã sản phẩm"
          value={draft.productCode}
          onChange={(event) => set({ productCode: event.target.value })}
          className={fieldClass}
        >
          <option value="">Chọn từ danh mục</option>
          {catalog.map((item) => (
            <option key={item.code} value={item.code}>
              {item.code} — {item.name}
            </option>
          ))}
          {draft.productCode && !catalog.some((item) => item.code === draft.productCode) && (
            <option value={draft.productCode}>{draft.productCode} (đã lưu, không còn trong danh mục)</option>
          )}
        </select>
      </FieldLabel>
      <FieldLabel>
        Nhà cung cấp
        <input
          aria-label="Nhà cung cấp"
          value={draft.supplierName}
          onChange={(event) => set({ supplierName: event.target.value })}
          placeholder="Nhập tên nhà cung cấp"
          maxLength={200}
          className={fieldClass}
        />
      </FieldLabel>
      <FieldLabel>
        Ngày lập biên bản
        <input
          aria-label="Ngày lập biên bản"
          type="date"
          value={issued}
          onChange={(event) => set({ issuedOn: event.target.value })}
          className={fieldClass}
        />
      </FieldLabel>
      <FieldLabel>
        Số ngày xử lý (tính từ ngày lập, không có mặc định)
        <input
          aria-label="Số ngày xử lý"
          inputMode="numeric"
          value={draft.processDays}
          onChange={(event) => set({ processDays: event.target.value.replace(/[^\d]/g, '').slice(0, 4) })}
          placeholder="Nhập số ngày"
          className={fieldClass}
        />
      </FieldLabel>
      <FieldLabel>
        Hạn xử lý
        <input
          aria-label="Hạn xử lý"
          type="date"
          value={draft.processDueOn}
          min={issued}
          onChange={(event) => set({ processDueOn: event.target.value })}
          className={fieldClass}
        />
      </FieldLabel>
      <FieldLabel>
        Người trực tiếp mua hàng
        <select
          aria-label="Người trực tiếp mua hàng"
          value={draft.buyerUid}
          onChange={(event) => set({ buyerUid: event.target.value })}
          className={fieldClass}
        >
          <option value="">Chọn nhân sự cùng pháp nhân</option>
          {buyers.map((buyer) => (
            <option key={buyer.uid} value={buyer.uid}>
              {buyer.name}
              {buyer.departmentName ? ` — ${buyer.departmentName}` : ''}
            </option>
          ))}
          {draft.buyerUid && !buyers.some((buyer) => buyer.uid === draft.buyerUid) && (
            <option value={draft.buyerUid}>{legacyBuyerName || legacyBuyerUid || draft.buyerUid}</option>
          )}
        </select>
      </FieldLabel>
      <p className="md:col-span-2 text-[11px] text-slate-600">
        Trưởng phòng Mua hàng:{' '}
        <span className="font-semibold text-slate-800">
          {heads.length
            ? heads.map((head) => head.name).join(', ')
            : 'Chưa có nhân sự vai trò Trưởng phòng thuộc phòng Mua hàng của pháp nhân này.'}
        </span>
      </p>
      <p className="md:col-span-2 text-[11px] text-slate-600">
        Quản lý Sản xuất:{' '}
        <span className="font-semibold text-slate-800">
          {production.length
            ? production.map((person) => person.name).join(', ')
            : 'Chưa có nhân sự nhóm Quản lý sản xuất của pháp nhân này.'}
        </span>
      </p>
      <p className="md:col-span-2 text-[11px] text-slate-500">
        {draft.processDueOn
          ? `Hạn ${formatVnDate(draft.processDueOn)}, tính từ ngày lập ${formatVnDate(issued)}.`
          : 'Chưa có hạn. Nhập số ngày hoặc chọn ngày hạn. Hệ thống không tự điền số ngày.'}
      </p>
    </div>
  );
}

function FileList({
  saved,
  pending,
  onRemoveSaved,
  onRemovePending,
  onOpen,
  editable
}: {
  saved: NcrDefectFile[];
  pending: File[];
  onRemoveSaved?: (id: string) => void;
  onRemovePending?: (index: number) => void;
  onOpen?: (file: NcrDefectFile) => void;
  editable: boolean;
}) {
  if (saved.length === 0 && pending.length === 0) {
    return <p className="text-[11px] text-slate-500">Chưa có ảnh hoặc PDF hàng lỗi.</p>;
  }
  return (
    <ul className="space-y-1">
      {saved.map((file) => (
        <li key={file.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]">
          <span className="font-semibold">{file.kind === 'pdf' ? 'PDF' : 'Ảnh'}</span>
          <span className="truncate">{file.name}</span>
          <span className="text-slate-500">{formatBytes(file.size)}</span>
          {onOpen && (
            <button type="button" onClick={() => onOpen(file)} className="font-bold text-blue-700">
              {file.kind === 'pdf' ? 'Mở / tải PDF' : 'Xem ảnh'}
            </button>
          )}
          {editable && onRemoveSaved && (
            <button type="button" onClick={() => onRemoveSaved(file.id)} className="font-bold text-rose-700">
              Gỡ
            </button>
          )}
        </li>
      ))}
      {pending.map((file, index) => (
        <li key={`${file.name}-${index}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-[11px]">
          <span>Chờ lưu</span>
          <span className="truncate">{file.name}</span>
          <span className="text-slate-500">{formatBytes(file.size)}</span>
          {editable && onRemovePending && (
            <button type="button" onClick={() => onRemovePending(index)} className="font-bold text-rose-700">
              Gỡ
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function takeNcrFiles(
  list: FileList | null,
  saved: Array<{ kind?: string; contentType?: string }>,
  pending: File[]
): { next: File[]; error: string | null } {
  if (!list || list.length === 0) return { next: pending, error: null };
  const counts = countNcrFiles([
    ...saved,
    ...pending.map((file) => ({ contentType: ncrContentType(file), kind: ncrFileKind(ncrContentType(file)) || '' }))
  ]);
  const next = [...pending];
  for (const file of Array.from(list)) {
    const issue = ncrAttachmentIssue(file, counts);
    if (issue) return { next, error: issue };
    const contentType = ncrContentType(file);
    const kind = ncrFileKind(contentType);
    if (kind === 'image') counts.images += 1;
    else if (kind === 'pdf') counts.pdfs += 1;
    next.push(file);
  }
  return { next, error: null };
}

export function NcrCreateFields({
  entity,
  accounts,
  policies,
  draft,
  pending,
  onChange,
  onPending,
  onFileError
}: {
  entity: string;
  accounts: ERPUserAccount[];
  policies: ERPPricePolicy[];
  draft: NcrDraft;
  pending: File[];
  onChange: (next: NcrDraft) => void;
  onPending: (files: File[]) => void;
  onFileError: (message: string) => void;
}) {
  return (
    <div className="space-y-2 md:col-span-5">
      <ProductSupplierDeadline
        entity={entity}
        accounts={accounts}
        policies={policies}
        draft={draft}
        onChange={onChange}
        issuedFallback={todayIso()}
      />
      <FieldLabel>
        Ảnh hàng lỗi và PDF (tối đa 6 ảnh và 2 PDF, mỗi tệp 10 MB). Không bắt buộc lúc lưu.
        <input
          aria-label="Ảnh và PDF hàng lỗi"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif,application/pdf,.pdf"
          multiple
          className="block text-[11px] font-normal"
          onChange={(event) => {
            const picked = takeNcrFiles(event.target.files, [], pending);
            onPending(picked.next);
            event.target.value = '';
            if (picked.error) onFileError(picked.error);
          }}
        />
      </FieldLabel>
      <FileList saved={[]} pending={pending} editable onRemovePending={(index) => onPending(pending.filter((_, i) => i !== index))} />
    </div>
  );
}

export function fieldsForDraft(
  draft: NcrDraft,
  entity: string,
  accounts: ERPUserAccount[],
  policies: ERPPricePolicy[],
  legacy?: {
    productCode?: string;
    productName?: string;
    buyerUid?: string;
    buyerName?: string;
    purchasingHeads?: Array<{ uid: string; name: string }>;
    productionManagers?: Array<{ uid: string; name: string }>;
  },
  issuedFallback = todayIso()
): { ok: true; fields: NcrSupplementFields } | { ok: false; message: string } {
  const catalog = catalogProducts(entity, policies);
  const buyers = buyerOptions(accounts, entity);
  const buyerList =
    draft.buyerUid && draft.buyerUid === legacy?.buyerUid && !buyers.some((buyer) => buyer.uid === draft.buyerUid)
      ? [...buyers, { uid: draft.buyerUid, name: legacy?.buyerName || draft.buyerUid, departmentName: '' }]
      : buyers;
  const legacyCode = legacy?.productCode || '';
  const issue = supplementIssue(draft, issuedFallback, catalog, buyerList, legacyCode);
  if (issue) return { ok: false, message: issue };
  const heads = ncrDisplayedHeads({ purchasingHeads: legacy?.purchasingHeads }, accounts, entity);
  const production = ncrDisplayedProduction({ productionManagers: legacy?.productionManagers }, accounts, entity);
  const keepName = draft.productCode.trim() && draft.productCode.trim() === legacyCode ? legacy?.productName || '' : '';
  return { ok: true, fields: supplementFromDraft(draft, catalog, buyerList, heads, keepName, issuedFallback, production) };
}

export function NcrEditForm({
  row,
  accounts,
  policies,
  busy,
  iqcSupplement = true,
  onSave,
  onOpenFile
}: {
  row: NcrRecord;
  accounts: ERPUserAccount[];
  policies: ERPPricePolicy[];
  busy: boolean;
  /** Chỉ biên bản IQC mới sửa mã, nhà cung cấp, hạn, người mua và tệp hàng lỗi. */
  iqcSupplement?: boolean;
  onSave: (patch: Partial<NcrRecord>, files: File[]) => void;
  onOpenFile: (file: NcrDefectFile) => void;
}) {
  const [ownerName, setOwnerName] = useState(row.ownerName || '');
  const [rootCause, setRootCause] = useState(row.rootCause || '');
  const [action, setAction] = useState(row.correctiveAction || '');
  const [draft, setDraft] = useState<NcrDraft>(() => draftFromRecord(row));
  const [kept, setKept] = useState<NcrDefectFile[]>(row.defectFiles || []);
  const [pending, setPending] = useState<File[]>([]);
  const [fileError, setFileError] = useState('');

  useEffect(() => {
    setOwnerName(row.ownerName || '');
    setRootCause(row.rootCause || '');
    setAction(row.correctiveAction || '');
    setDraft(draftFromRecord(row));
    setKept(row.defectFiles || []);
    setPending([]);
    setFileError('');
  }, [row.id, row.updatedAt]);

  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!iqcSupplement) {
          setFileError('');
          onSave(
            {
              ownerName,
              ownerUid: row.ownerUid,
              rootCause,
              correctiveAction: action
            },
            []
          );
          return;
        }
        const built = fieldsForDraft(
          draft,
          row.entity,
          accounts,
          policies,
          {
            productCode: row.productCode,
            productName: row.productName,
            buyerUid: row.buyerUid,
            buyerName: row.buyerName,
            purchasingHeads: row.purchasingHeads,
            productionManagers: row.productionManagers
          },
          ncrAnchorDate(row)
        );
        if (!built.ok) {
          setFileError(built.message);
          return;
        }
        setFileError('');
        onSave(
          {
            ownerName,
            ownerUid: row.ownerUid,
            rootCause,
            correctiveAction: action,
            ...built.fields,
            defectFiles: kept
          },
          pending
        );
      }}
    >
      <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
        <input value={ownerName} onChange={(event) => setOwnerName(event.target.value)} placeholder="Người phụ trách" className={fieldClass} />
        <input value={rootCause} onChange={(event) => setRootCause(event.target.value)} placeholder="Nguyên nhân gốc" className={fieldClass} />
        <input value={action} onChange={(event) => setAction(event.target.value)} placeholder="Hành động khắc phục" className={fieldClass} />
        <button disabled={busy} className="rounded-lg bg-slate-800 px-2 py-1 text-xs font-bold text-white disabled:opacity-60">
          Lưu xử lý
        </button>
      </div>
      {iqcSupplement && (
        <>
          <ProductSupplierDeadline
            entity={row.entity}
            accounts={accounts}
            policies={policies}
            draft={draft}
            onChange={setDraft}
            legacyBuyerUid={row.buyerUid}
            legacyBuyerName={row.buyerName}
            issuedFallback={ncrAnchorDate(row)}
          />
          <FieldLabel>
            Thêm ảnh hoặc PDF
            <input
              aria-label="Thêm ảnh hoặc PDF hàng lỗi"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif,application/pdf,.pdf"
              multiple
              className="block text-[11px] font-normal"
              onChange={(event) => {
                const picked = takeNcrFiles(event.target.files, kept, pending);
                setPending(picked.next);
                setFileError(picked.error || '');
                event.target.value = '';
              }}
            />
          </FieldLabel>
          <FileList
            saved={kept}
            pending={pending}
            editable
            onOpen={onOpenFile}
            onRemoveSaved={(id) => setKept((files) => files.filter((file) => file.id !== id))}
            onRemovePending={(index) => setPending((files) => files.filter((_, i) => i !== index))}
          />
        </>
      )}
      {fileError && <p className="text-[11px] font-semibold text-rose-700">{fileError}</p>}
    </form>
  );
}

export function NcrReadOnlyFiles({
  files,
  onOpenFile
}: {
  files: NcrDefectFile[];
  onOpenFile: (file: NcrDefectFile) => void;
}) {
  return <FileList saved={files} pending={[]} editable={false} onOpen={onOpenFile} />;
}

export { emptyNcrDraft };
