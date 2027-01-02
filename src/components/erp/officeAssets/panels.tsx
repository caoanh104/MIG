import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, QrCode } from 'lucide-react';
import { getCompanyProfile } from '../../../config/company';
import { buildAssetQrLabelHtml } from '../../../utils/assetQrLabel';
import { printHtmlDocument } from '../../../utils/printUtils';
import { generateQrSvg } from '../../../utils/qrCode';
import { DOC_DEPARTMENTS } from '../../../utils/docControl';
import { officeAssetVisibleDeptName } from '../../../utils/officeAssetDept';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import type { ERPApprovalRequest, ERPAsset } from '../../../types/erp';
import {
  OFFICE_GROUPS,
  addCycle,
  applyLiquidation,
  applyMovement,
  applyScan,
  approvalFor,
  assetStatusLabel,
  buildMovementRecord,
  buildOfficeAsset,
  canCloseDisposal,
  canMarkPurchased,
  applyGot,
  canReceiveGoods,
  closeStockLines,
  completePlan,
  disposalIssue,
  dueBuckets,
  dueLabel,
  duplicateCode,
  formatGot,
  expandReceipt,
  formatViDate,
  isOfficeAsset,
  isOfficeGroup,
  mergeStockLines,
  movementBlocked,
  movementFrom,
  movementIssue,
  movementLabel,
  nextOfficeCode,
  officeAssetIssue,
  officeSaveError,
  officeStatusLabel,
  planIssue,
  parseVnd,
  purchaseIssue,
  sameOfficeDoc,
  purchaseTotal,
  receiptDone,
  remainingQty,
  repairCloseIssue,
  repairIssue,
  seedStockLines,
  stockDepartmentNames,
  stockResultLabel,
  stockSummary,
  stocktakeSheet,
  todayIso,
  usageIssue,
  type OfficeDoc,
  type OfficeEntity,
  type PurchaseItem,
  type StockResult,
} from '../../../utils/officeAssets';
import { markAssetQrLiquidated } from '../../../lib/firebase';
import { allocateOfficeCodes, commitDisposal, commitReceipt, saveStocktakeDoc } from '../../../lib/officeAssetApi';
import { officePrintRecord, printMovementA4, printStocktakeA4 } from './officePrint';
import { compressPhoto } from './photo';
import { useAssetBookText } from '../../../hooks/useAssetBookValues';

const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const primary = 'rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50';
const ghost = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700';

export interface OfficePerson {
  id: string;
  fullName: string;
  title: string;
  departmentName: string;
}

export interface PanelProps {
  tab: 'catalog' | 'purchase' | 'move' | 'use' | 'maintain' | 'count' | 'dispose';
  assets: ERPAsset[];
  docs: OfficeDoc[];
  approvals: ERPApprovalRequest[];
  people: OfficePerson[];
  manager: boolean;
  uid: string;
  actorName: string;
  departmentCode: string;
  departmentName: string;
  entityForNew: OfficeEntity;
  canPickEntity: boolean;
  getPublicAssetQrUrl: (code: string) => string;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  saveDoc: (doc: OfficeDoc) => Promise<void>;
  saveAsset: (asset: ERPAsset) => Promise<void>;
  submitApproval: (doc: OfficeDoc) => Promise<string>;
  fileMovementApproval: (asset: ERPAsset, recordId: string, title: string) => Promise<void>;
  audit: (action: string, targetId: string, code: string, summary: string, entity: OfficeEntity) => void;
}

function nid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function vnd(value: number): string {
  return `${Math.round(value || 0).toLocaleString('vi-VN')} đ`;
}

function recent(rows: OfficeDoc[]): OfficeDoc[] {
  return [...rows].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs">
      <span className="mb-1 block font-semibold text-slate-700">{label}</span>
      {children}
    </label>
  );
}

function Shell({ title, hint, action, children }: { title: string; hint: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function activeOfficeAssets(assets: ERPAsset[]): ERPAsset[] {
  return assets.filter((item) => isOfficeAsset(item) && item.status !== 'LIQUIDATED');
}

function EntityPick({ value, onChange, enabled }: { value: OfficeEntity; onChange: (value: OfficeEntity) => void; enabled: boolean }) {
  if (!enabled) return <p className="text-xs text-slate-500">Pháp nhân: <strong>{value}</strong></p>;
  return (
    <Field label="Pháp nhân">
      <select className={input} value={value} onChange={(event) => onChange(event.target.value as OfficeEntity)}>
        <option value="MIG">MIG</option>
        <option value="MVN">MVN</option>
        <option value="MSG">MSG</option>
      </select>
    </Field>
  );
}

async function refreshAssetQr(asset: ERPAsset): Promise<boolean> {
  return markAssetQrLiquidated(asset.id);
}

async function run(action: () => Promise<void>, onShowToast: PanelProps['onShowToast'], ok: string): Promise<boolean> {
  try {
    await action();
    onShowToast(ok, 'success');
    return true;
  } catch (error) {
    onShowToast(error instanceof Error && !String((error as { code?: string }).code || '').includes('permission')
      ? error.message
      : officeSaveError(error), 'error');
    return false;
  }
}

const OfficePanels: React.FC<PanelProps> = (props) => {
  if (props.tab === 'catalog') return <Catalog {...props} />;
  if (props.tab === 'purchase') return <Purchase {...props} />;
  if (props.tab === 'move') return <Movement {...props} />;
  if (props.tab === 'use') return <Usage {...props} />;
  if (props.tab === 'maintain') return <Maintenance {...props} />;
  if (props.tab === 'count') return <Stocktake {...props} />;
  return <Disposal {...props} />;
};

export default OfficePanels;

function Catalog(props: PanelProps) {
  const today = todayIso();
  const bookText = useAssetBookText();
  const rows = props.assets.filter(isOfficeAsset);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ERPAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [entity, setEntity] = useState<OfficeEntity>(props.entityForNew);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<(typeof OFFICE_GROUPS)[number]>(OFFICE_GROUPS[0]);
  const [value, setValue] = useState(0);
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [supplier, setSupplier] = useState('');
  const [warrantyUntil, setWarrantyUntil] = useState(addCycle(today, 12, 'MONTH'));
  const [location, setLocation] = useState('');
  const [room, setRoom] = useState('');
  const [department, setDepartment] = useState(props.departmentName);
  const [holderName, setHolderName] = useState('');
  const [holderPosition, setHolderPosition] = useState('');
  const [conditionNote, setConditionNote] = useState('');
  const [status, setStatus] = useState<ERPAsset['status']>('AVAILABLE');
  const [shared, setShared] = useState(false);
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');

  const shown = rows.filter((asset) => {
    if (group && asset.category !== group) return false;
    const blob = [asset.assetCode, asset.name, asset.holderName, asset.room, asset.supplier, asset.location].join(' ').toLowerCase();
    return blob.includes(query.trim().toLowerCase());
  });

  const startNew = () => {
    setEditing(null);
    setEntity(props.entityForNew);
    setCode(nextOfficeCode(props.entityForNew, props.assets.map((asset) => asset.assetCode)));
    setName('');
    setCategory(OFFICE_GROUPS[0]);
    setValue(0);
    setPurchaseDate(today);
    setSupplier('');
    setWarrantyUntil(addCycle(today, 12, 'MONTH'));
    setLocation('');
    setRoom('');
    setDepartment(props.departmentName);
    setHolderName('');
    setHolderPosition('');
    setConditionNote('');
    setStatus('AVAILABLE');
    setShared(false);
    setModel('');
    setSerialNumber('');
    setOpen(true);
  };

  const startEdit = (asset: ERPAsset) => {
    setEditing(asset);
    setEntity(asset.entity);
    setCode(asset.assetCode);
    setName(asset.name);
    setCategory(isOfficeGroup(asset.category) ? asset.category : OFFICE_GROUPS[0]);
    setValue(asset.value || 0);
    setPurchaseDate(/^\d{4}-\d{2}-\d{2}/.test(asset.purchaseDate) ? asset.purchaseDate.slice(0, 10) : today);
    setSupplier(asset.supplier || '');
    setWarrantyUntil(/^\d{4}-\d{2}-\d{2}/.test(asset.warrantyUntil) ? asset.warrantyUntil.slice(0, 10) : asset.warrantyUntil);
    setLocation(asset.location || '');
    setRoom(asset.room || '');
    setDepartment(asset.department || asset.holderDept || '');
    setHolderName(asset.holderName || '');
    setHolderPosition(asset.holderPosition || '');
    setConditionNote(asset.conditionNote || '');
    setStatus(asset.status);
    setShared(Boolean(asset.shared));
    setModel(asset.model || '');
    setSerialNumber(asset.serialNumber || '');
    setOpen(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const draft = buildOfficeAsset({
      id: editing?.id || `ast-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      assetCode: code,
      name,
      group: category,
      entity,
      value,
      purchaseDate,
      supplier,
      warrantyUntil,
      location,
      room,
      department,
      holderName,
      holderPosition,
      conditionNote,
      status,
      shared,
      purchaseRequestId: editing?.purchaseRequestId,
      model,
      serialNumber,
      nowIso: new Date().toISOString(),
    });
    if (editing?.status === 'LIQUIDATED' && status !== 'LIQUIDATED') {
      props.onShowToast('Tài sản đã thanh lý. Không đổi tình trạng tại danh mục.', 'error');
      return;
    }
    const issue = officeAssetIssue(draft);
    if (issue) { props.onShowToast(issue, 'error'); return; }
    if (duplicateCode(draft.assetCode, props.assets, draft.id)) {
      props.onShowToast('Mã tài sản đã tồn tại.', 'error');
      return;
    }
    const next: ERPAsset = editing ? { ...editing, ...draft, assignmentHistory: editing.assignmentHistory || [] } : draft;
    setBusy(true);
    const ok = await run(() => props.saveAsset(next), props.onShowToast, `Đã lưu thẻ ${next.assetCode}.`);
    setBusy(false);
    if (ok) {
      props.audit(editing ? 'SUA_THE_TAI_SAN' : 'TAO_THE_TAI_SAN', next.id, next.assetCode, next.name, next.entity);
      setOpen(false);
    }
  };

  const printQr = async (asset: ERPAsset) => {
    try {
      const qrSvg = await generateQrSvg(props.getPublicAssetQrUrl(asset.assetCode), 150);
      printHtmlDocument(`Tem QR ${asset.assetCode}`, buildAssetQrLabelHtml({
        companyName: getCompanyProfile(asset.entity).upperName,
        entity: asset.entity,
        assetCode: asset.assetCode,
        name: asset.name,
        qrSvg,
      }));
    } catch (error) {
      props.onShowToast(error instanceof Error ? error.message : 'Không in được tem QR.', 'error');
    }
  };

  return (
    <Shell
      title="Danh mục tài sản văn phòng"
      hint="Đồ dùng, nội thất, thiết bị CNTT, phương tiện và công cụ. Thiết bị đo, SMT và khuôn vẫn ở tab Thiết bị kỹ thuật."
      action={props.manager ? <button type="button" className={primary} onClick={startNew}>Thêm tài sản</button> : undefined}
    >
      {!props.manager && <p className="text-xs text-slate-500">Bạn xem được danh mục. Phòng Hành chính - Nhân sự và Ban Giám đốc thêm, sửa thẻ.</p>}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
        <input className={input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm mã, tên, người dùng, phòng" />
        <select className={input} value={group} onChange={(event) => setGroup(event.target.value)}>
          <option value="">Mọi nhóm</option>
          {OFFICE_GROUPS.map((item) => <option key={item}>{item}</option>)}
        </select>
        <p className="self-center text-xs text-slate-500">{shown.length} thẻ</p>
      </div>
      {open && props.manager && (
        <form onSubmit={save} className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-3">
          <EntityPick value={entity} enabled={props.canPickEntity && !editing} onChange={(value) => {
            setEntity(value);
            if (!editing) setCode(nextOfficeCode(value, props.assets.map((asset) => asset.assetCode)));
          }} />
          <Field label="Mã"><input className={input} value={code} onChange={(event) => setCode(event.target.value)} required /></Field>
          <Field label="Nhóm">
            <select className={input} value={category} onChange={(event) => setCategory(event.target.value as (typeof OFFICE_GROUPS)[number])}>
              {OFFICE_GROUPS.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Tên"><input className={input} value={name} onChange={(event) => setName(event.target.value)} required /></Field>
          <Field label="Nguyên giá (đồng)"><input className={input} type="number" min={0} value={value} onChange={(event) => setValue(Number(event.target.value))} /></Field>
          <Field label="Ngày mua"><input className={input} type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} required /></Field>
          <Field label="Nhà cung cấp"><input className={input} value={supplier} onChange={(event) => setSupplier(event.target.value)} /></Field>
          <Field label="Bảo hành đến"><input className={input} type="date" value={/^\d{4}-\d{2}-\d{2}/.test(warrantyUntil) ? warrantyUntil.slice(0, 10) : ''} onChange={(event) => setWarrantyUntil(event.target.value)} /></Field>
          <Field label="Vị trí"><input className={input} value={location} onChange={(event) => setLocation(event.target.value)} /></Field>
          <Field label="Phòng sử dụng"><input className={input} value={room} onChange={(event) => setRoom(event.target.value)} /></Field>
          <Field label="Bộ phận"><input className={input} value={department} onChange={(event) => setDepartment(event.target.value)} /></Field>
          <Field label="Người sử dụng">
            <input className={input} list="office-people" value={holderName} onChange={(event) => {
              const person = props.people.find((item) => item.fullName === event.target.value);
              setHolderName(event.target.value);
              if (person) {
                setHolderPosition(person.title);
                if (!department) setDepartment(person.departmentName);
              }
            }} />
          </Field>
          <Field label="Chức danh"><input className={input} value={holderPosition} onChange={(event) => setHolderPosition(event.target.value)} /></Field>
          <Field label="Tình trạng">
            <select className={input} value={status} disabled={editing?.status === 'LIQUIDATED'} onChange={(event) => setStatus(event.target.value as ERPAsset['status'])}>
              {editing?.status === 'LIQUIDATED'
                ? <option value="LIQUIDATED">Đã thanh lý</option>
                : (['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'BROKEN'] as const).map((item) => <option key={item} value={item}>{assetStatusLabel(item)}</option>)}
            </select>
          </Field>
          <Field label="Mô tả tình trạng"><input className={input} value={conditionNote} onChange={(event) => setConditionNote(event.target.value)} /></Field>
          <Field label="Model"><input className={input} value={model} onChange={(event) => setModel(event.target.value)} /></Field>
          <Field label="Số serial"><input className={input} value={serialNumber} onChange={(event) => setSerialNumber(event.target.value)} /></Field>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} />
            Dùng chung (xe, máy chiếu…)
          </label>
          <div className="flex items-end gap-2 md:col-span-3">
            <button className={primary} disabled={busy} type="submit">{busy ? 'Đang lưu…' : 'Lưu thẻ'}</button>
            <button className={ghost} type="button" onClick={() => setOpen(false)}>Đóng</button>
          </div>
        </form>
      )}
      <datalist id="office-people">
        {props.people.map((person) => <option key={person.id} value={person.fullName} />)}
      </datalist>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 text-[11px] uppercase text-slate-600">
            <tr>
              {['Mã', 'Nhóm', 'Tên', 'Nguyên giá', 'Ngày mua', 'Nhà cung cấp', 'Bảo hành', 'Vị trí / phòng', 'Người dùng', 'Tình trạng', ''].map((head) => <th key={head} className="p-2">{head}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((asset) => (
              <tr key={asset.id} className="align-top">
                <td className="p-2 font-mono font-bold text-blue-700">{asset.assetCode}</td>
                <td className="p-2">{asset.category}</td>
                <td className="p-2 font-semibold">{asset.name}{asset.shared ? ' · dùng chung' : ''}</td>
                <td className="p-2 text-right">
                  {vnd(asset.value)}
                  {bookText(asset.id) && <div className="text-[11px] text-slate-500">{bookText(asset.id)}</div>}
                </td>
                <td className="p-2">{formatViDate(asset.purchaseDate)}</td>
                <td className="p-2">{asset.supplier || '—'}</td>
                <td className="p-2">{formatViDate(asset.warrantyUntil)}</td>
                <td className="p-2">{asset.location}{asset.room ? ` · ${asset.room}` : ''}</td>
                <td className="p-2">{asset.holderName}</td>
                <td className="p-2">{assetStatusLabel(asset.status)}{asset.conditionNote ? ` · ${asset.conditionNote}` : ''}</td>
                <td className="p-2">
                  <div className="flex gap-1">
                    <button type="button" className={ghost} onClick={() => void printQr(asset)}><QrCode className="h-3.5 w-3.5" /></button>
                    {props.manager && <button type="button" className={ghost} onClick={() => startEdit(asset)}>Sửa</button>}
                  </div>
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={11}>Chưa có tài sản văn phòng trong phạm vi đang xem.</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}

function deptLabel(code: string): string {
  return officeAssetVisibleDeptName(code, DOC_DEPARTMENTS.find((item) => item.code === code)?.label || code);
}

function Purchase(props: PanelProps) {
  const docs = recent(props.docs.filter((doc) => doc.kind === 'PURCHASE'));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [departmentCode, setDepartmentCode] = useState(props.departmentCode || 'PHONG_HANH_CHINH_NHAN_SU');
  const [entity, setEntity] = useState<OfficeEntity>(props.entityForNew);
  const [items, setItems] = useState<PurchaseItem[]>([{ id: nid('it'), name: '', group: 'Đồ dùng văn phòng', qty: 1, estimate: 0 }]);
  const [docId, setDocId] = useState('');
  const [createdAt, setCreatedAt] = useState('');
  const [receiveId, setReceiveId] = useState('');
  const [take, setTake] = useState<Record<string, number>>({});
  const [location, setLocation] = useState('Kho hành chính');
  const [room, setRoom] = useState('');
  const [supplier, setSupplier] = useState('');
  const [warrantyUntil, setWarrantyUntil] = useState(addCycle(todayIso(), 12, 'MONTH'));

  const blank = () => {
    setDocId(nid('oap'));
    setCreatedAt(new Date().toISOString());
    setTitle('');
    setReason('');
    setDepartmentCode(props.departmentCode || 'PHONG_HANH_CHINH_NHAN_SU');
    setEntity(props.entityForNew);
    setItems([{ id: nid('it'), name: '', group: 'Đồ dùng văn phòng', qty: 1, estimate: 0 }]);
    setOpen(true);
  };

  const openDoc = (doc: OfficeDoc) => {
    setDocId(doc.id);
    setCreatedAt(doc.createdAt);
    setTitle(doc.title);
    setReason(doc.reason || '');
    setDepartmentCode(doc.departmentCode);
    setEntity(doc.entity);
    setItems(doc.items?.length ? doc.items : [{ id: nid('it'), name: '', group: 'Đồ dùng văn phòng', qty: 1, estimate: 0 }]);
    setOpen(true);
  };

  const draft = (): OfficeDoc => ({
    id: docId,
    kind: 'PURCHASE',
    entity,
    ownerUid: props.uid,
    ownerName: props.actorName,
    departmentCode,
    departmentName: deptLabel(departmentCode),
    title,
    status: 'DRAFT',
    reason,
    items,
    estimate: purchaseTotal(items),
    createdAt: createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const persist = async (doc: OfficeDoc, message: string, approval: boolean) => {
    const issue = purchaseIssue(doc);
    if (issue) { props.onShowToast(issue, 'error'); return; }
    if (!props.uid || !doc.id) { props.onShowToast('Cần đăng nhập lại.', 'error'); return; }
    setBusy(true);
    const stored = docs.find((item) => item.id === doc.id);
    const draftCopy = (source: OfficeDoc): OfficeDoc => {
      const next = { ...source, status: 'DRAFT', approvalId: '' };
      delete next.approvalState;
      return next;
    };
    try {
      if (stored?.status === 'SUBMITTED') await props.saveDoc(draftCopy(stored));
      // Nháp không đổi gì thì không ghi lại: máy chủ từ chối lượt ghi chỉ đổi giờ, và việc trình duyệt dừng theo.
      if (!stored || !sameOfficeDoc(draftCopy(stored), draftCopy(doc))) await props.saveDoc(draftCopy(doc));
      if (!approval) {
        props.onShowToast(message, 'success');
        props.audit('LUU_DE_XUAT_MUA', doc.id, doc.title, doc.reason || '', doc.entity);
        setOpen(false);
        return;
      }
      const approvalId = await props.submitApproval({ ...doc, status: 'SUBMITTED' });
      await props.saveDoc({ ...doc, status: 'SUBMITTED', approvalId });
      props.onShowToast(message, 'success');
      props.audit('TRINH_MUA_SAM', doc.id, doc.title, doc.reason || '', doc.entity);
      setOpen(false);
    } catch (error) {
      props.onShowToast(officeSaveError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const receive = async (doc: OfficeDoc) => {
    const source = (doc.items || []).map((item) => {
      const copy = { ...item };
      delete copy.received;
      return copy;
    });
    const progressed = applyGot(source, doc.got);
    const requested = progressed
      .map((item) => ({ itemId: item.id, qty: take[item.id] ?? remainingQty(item) }))
      .filter((line) => line.qty > 0);
    const expanded = expandReceipt(doc.id, progressed, requested);
    if (!expanded.ok) { props.onShowToast(expanded.message, 'error'); return; }
    setBusy(true);
    try {
      const codes = await allocateOfficeCodes(doc.entity, expanded.rows.length);
      const now = new Date().toISOString();
      const cards = expanded.rows.map((row, index) => buildOfficeAsset({
        id: row.assetId,
        assetCode: codes[index],
        name: row.name,
        group: row.group,
        entity: doc.entity,
        value: row.unitCost,
        purchaseDate: todayIso(),
        supplier,
        warrantyUntil,
        location,
        room,
        department: officeAssetVisibleDeptName(doc.departmentCode, doc.departmentName),
        holderName: 'Kho hành chính',
        holderPosition: '',
        conditionNote: 'Mới nhận',
        status: 'AVAILABLE',
        shared: row.group === 'Phương tiện',
        purchaseRequestId: doc.id,
        quantityNote: row.quantityNote,
        nowIso: now,
      }));
      const done = receiptDone(expanded.items);
      const got = expanded.items.reduce((sum, item) => sum + Math.max(0, Math.floor(item.received || 0)), 0);
      await commitReceipt({
        ...doc,
        items: source,
        got: formatGot(expanded.items),
        supplier,
        status: done ? 'RECEIVED' : 'PURCHASED',
        result: done ? `Đã nhận đủ ${got} chiếc.` : `Đã nhận ${got} chiếc. Phần còn lại vẫn nhận được.`,
      }, cards);
      props.audit('NHAN_HANG_TAI_SAN', doc.id, doc.title, done ? 'Đủ' : 'Một phần', doc.entity);
      props.onShowToast(done ? 'Đã nhận đủ và tạo thẻ.' : 'Đã nhận một phần. Đề xuất vẫn mở để nhận tiếp.', 'success');
      if (done) setReceiveId('');
    } catch (error) {
      props.onShowToast(officeSaveError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell
      title="Đề xuất mua sắm"
      hint="Ghi dòng hàng, số lượng, dự toán, lý do và phòng đề xuất. Trình qua Mục 19. Sau khi duyệt, hành chính xác nhận đã mua rồi nhận hàng để sinh thẻ."
      action={<button type="button" className={primary} onClick={blank}>Đề xuất mới</button>}
    >
      {open && (
        <form className="space-y-3 rounded-xl bg-slate-50 p-4" onSubmit={(event) => { event.preventDefault(); void persist(draft(), 'Đã lưu nháp.', false); }}>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <EntityPick value={entity} enabled={props.canPickEntity && !docs.some((item) => item.id === docId)} onChange={setEntity} />
            <Field label="Tên đề xuất"><input className={input} value={title} onChange={(event) => setTitle(event.target.value)} required /></Field>
            <Field label="Phòng đề xuất">
              <select className={input} value={departmentCode} disabled={!props.manager} onChange={(event) => setDepartmentCode(event.target.value)}>
                {DOC_DEPARTMENTS.map((item) => <option key={item.code} value={item.code}>{deptLabel(item.code)}</option>)}
              </select>
            </Field>
            <Field label="Lý do"><input className={input} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
          </div>
          {items.map((item, index) => (
            <div key={item.id} className="grid grid-cols-1 gap-2 md:grid-cols-5">
              <input className={input} placeholder="Tên hàng" value={item.name} onChange={(event) => setItems(items.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
              <select className={input} value={item.group} onChange={(event) => setItems(items.map((row, i) => i === index ? { ...row, group: event.target.value as PurchaseItem['group'] } : row))}>
                {OFFICE_GROUPS.map((group) => <option key={group}>{group}</option>)}
              </select>
              <input className={input} type="number" min={1} value={item.qty} onChange={(event) => setItems(items.map((row, i) => i === index ? { ...row, qty: Math.floor(Number(event.target.value)) } : row))} />
              <input className={input} type="number" min={0} placeholder="Dự toán" value={item.estimate} onChange={(event) => setItems(items.map((row, i) => i === index ? { ...row, estimate: Number(event.target.value) } : row))} />
              <button type="button" className={ghost} onClick={() => setItems(items.filter((_, i) => i !== index))}>Xóa dòng</button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={ghost} onClick={() => setItems([...items, { id: nid('it'), name: '', group: 'Đồ dùng văn phòng', qty: 1, estimate: 0 }])}>Thêm dòng</button>
            <span className="text-xs font-bold text-slate-700">Tổng dự toán: {vnd(purchaseTotal(items))}</span>
            <button className={ghost} disabled={busy} type="submit">Lưu nháp</button>
            <button className={primary} disabled={busy} type="button" onClick={() => void persist(draft(), 'Đã trình phê duyệt.', true)}>Trình duyệt</button>
            <button className={ghost} type="button" onClick={() => setOpen(false)}>Đóng</button>
          </div>
        </form>
      )}
      <DocTable docs={docs} approvals={props.approvals} deptName={(doc) => officeAssetVisibleDeptName(doc.departmentCode, doc.departmentName)} extra={(doc) => {
        const approval = approvalFor(doc, props.approvals);
        const own = doc.ownerUid === props.uid;
        return (
          <div className="flex flex-wrap gap-1">
            {own && (doc.status === 'DRAFT' || approval?.status === 'Từ chối' || doc.approvalState === 'REJECTED') && (
              <button type="button" className={ghost} disabled={busy} onClick={() => openDoc(doc)}>Sửa</button>
            )}
            {props.manager && canMarkPurchased(doc, approval?.status) && (
              <button type="button" className={primary} disabled={busy} onClick={() => void run(() => props.saveDoc({ ...doc, status: 'PURCHASED' }), props.onShowToast, 'Đã chuyển sang đã mua.').then((ok) => { if (ok) props.audit('DA_MUA', doc.id, doc.title, 'Đã mua', doc.entity); })}>Đã mua</button>
            )}
            {props.manager && canReceiveGoods(doc) && (
              <button type="button" className={primary} onClick={() => { setReceiveId(doc.id); setSupplier(doc.supplier || ''); }}>Nhận hàng</button>
            )}
          </div>
        );
      }} />
      {receiveId && (() => {
        const doc = docs.find((item) => item.id === receiveId);
        if (!doc) return null;
        return (
          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-xs font-bold text-emerald-900">Nhận hàng · {doc.title}. Mỗi chiếc thành một thẻ; lô trên 20 chiếc gom một thẻ. Lô lớn được ghi theo từng phần.</p>
            {applyGot(doc.items || [], doc.got).map((item) => {
              const left = remainingQty(item);
              return (
                <label key={item.id} className="flex items-center gap-2 text-xs">
                  <span className="w-48">{item.name}</span>
                  <input className={`${input} w-24`} type="number" min={0} max={left} value={take[item.id] ?? left} onChange={(event) => setTake({ ...take, [item.id]: Math.floor(Number(event.target.value)) })} />
                  <span>/ còn {left}</span>
                </label>
              );
            })}
            <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
              <input className={input} placeholder="Nhà cung cấp" value={supplier} onChange={(event) => setSupplier(event.target.value)} />
              <input className={input} placeholder="Vị trí" value={location} onChange={(event) => setLocation(event.target.value)} />
              <input className={input} placeholder="Phòng" value={room} onChange={(event) => setRoom(event.target.value)} />
              <input className={input} type="date" value={warrantyUntil} onChange={(event) => setWarrantyUntil(event.target.value)} />
            </div>
            <div className="flex gap-2">
              <button type="button" className={primary} disabled={busy} onClick={() => void receive(doc)}>Tạo thẻ tài sản</button>
              <button type="button" className={ghost} onClick={() => setReceiveId('')}>Đóng</button>
            </div>
          </div>
        );
      })()}
    </Shell>
  );
}

function DocTable({ docs, approvals, extra, deptName }: { docs: OfficeDoc[]; approvals: ERPApprovalRequest[]; extra?: (doc: OfficeDoc) => React.ReactNode; deptName?: (doc: OfficeDoc) => string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-100 text-[11px] uppercase text-slate-600">
          <tr>{['Hồ sơ', 'Phòng', 'Trạng thái', 'Chi tiết', ''].map((head) => <th key={head} className="p-2">{head}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {docs.map((doc) => {
            const approval = approvalFor(doc, approvals);
            return (
              <tr key={doc.id} className="align-top">
                <td className="p-2"><div className="font-semibold">{doc.title}</div><div className="text-slate-500">{doc.ownerName} · {doc.entity}</div></td>
                <td className="p-2">{deptName ? deptName(doc) : doc.departmentName}</td>
                <td className="p-2">{officeStatusLabel(doc, approval?.status)}</td>
                <td className="p-2 text-slate-600">{doc.reason || doc.note || doc.result || ''}</td>
                <td className="p-2">{extra?.(doc)}</td>
              </tr>
            );
          })}
          {docs.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={5}>Chưa có hồ sơ.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function Movement(props: PanelProps) {
  const [assetId, setAssetId] = useState('');
  const [kind, setKind] = useState<'CAP_PHAT' | 'THU_HOI' | 'DIEU_CHUYEN'>('CAP_PHAT');
  const [personId, setPersonId] = useState('');
  const [toDepartment, setToDepartment] = useState(officeAssetVisibleDeptName(props.departmentCode, props.departmentName));
  const [location, setLocation] = useState('Kho hành chính');
  const [room, setRoom] = useState('');
  const [condition, setCondition] = useState('Còn sử dụng được');
  const [purpose, setPurpose] = useState('');
  const [busy, setBusy] = useState(false);
  const asset = props.assets.find((item) => item.id === assetId);
  const person = props.people.find((item) => item.id === personId);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!asset || !isOfficeAsset(asset)) { props.onShowToast('Chọn tài sản văn phòng.', 'error'); return; }
    const blocked = movementBlocked(asset);
    if (blocked) { props.onShowToast(blocked, 'error'); return; }
    const toPerson = kind === 'THU_HOI' ? 'Kho hành chính' : (person?.fullName || '');
    const giver = movementFrom(asset, kind, props.actorName, officeAssetVisibleDeptName(props.departmentCode, props.departmentName));
    const record = buildMovementRecord({
      id: nid('mv'),
      kind,
      date: new Date().toLocaleDateString('vi-VN'),
      fromPerson: giver.fromPerson,
      fromDepartment: giver.fromDepartment,
      toPerson,
      toPosition: kind === 'THU_HOI' ? '' : (person?.title || ''),
      toDepartment: kind === 'THU_HOI' ? 'Văn phòng' : officeAssetVisibleDeptName('', toDepartment),
      location,
      room,
      condition,
      purpose: purpose || movementLabel(kind),
    });
    const issue = movementIssue(record);
    if (issue) { props.onShowToast(issue, 'error'); return; }
    const next = applyMovement(asset, record, new Date().toISOString());
    setBusy(true);
    try {
      await props.saveAsset(next);
      try {
        await props.fileMovementApproval(next, record.id, `${movementLabel(kind)} ${next.assetCode} cho ${record.toPerson}`);
      } catch {
        props.onShowToast('Đã ghi biên bản và đổi người giữ. Tờ trình chưa gửi được — không bấm lưu lại.', 'info');
        printMovementA4(next, officePrintRecord(record, next.holderDept));
        return;
      }
      props.audit(kind, next.id, next.assetCode, record.purpose, next.entity);
      props.onShowToast(`Đã ghi ${movementLabel(kind).toLowerCase()} và trình biên bản.`, 'success');
      printMovementA4(next, officePrintRecord(record, next.holderDept));
    } catch (error) {
      props.onShowToast(officeSaveError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Cấp phát, thu hồi, điều chuyển" hint="Biên bản cấp phát dùng mẫu A4 sẵn có. Thu hồi và điều chuyển giữa phòng có biên bản riêng. Lịch sử nằm trên thẻ tài sản.">
      {!props.manager && <p className="text-xs text-slate-500">Chỉ Phòng Hành chính - Nhân sự và Ban Giám đốc lập biên bản. Bạn vẫn xem được lịch sử ở từng thẻ.</p>}
      {props.manager && (
        <form onSubmit={save} className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-3">
          <Field label="Tài sản">
            <select className={input} value={assetId} onChange={(event) => setAssetId(event.target.value)} required>
              <option value="">Chọn</option>
              {activeOfficeAssets(props.assets).map((item) => (
                <option key={item.id} value={item.id}>{item.assetCode} — {item.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Hình thức">
            <select className={input} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
              <option value="CAP_PHAT">Cấp phát</option>
              <option value="THU_HOI">Thu hồi</option>
              <option value="DIEU_CHUYEN">Điều chuyển</option>
            </select>
          </Field>
          {kind !== 'THU_HOI' && (
            <Field label="Người nhận">
              <select className={input} value={personId} onChange={(event) => {
                setPersonId(event.target.value);
                const picked = props.people.find((item) => item.id === event.target.value);
                if (picked) setToDepartment(officeAssetVisibleDeptName('', picked.departmentName));
              }} required>
                <option value="">Chọn người nhận</option>
                {props.people.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}
              </select>
            </Field>
          )}
          {kind !== 'THU_HOI' && <Field label="Phòng nhận"><input className={input} value={toDepartment} onChange={(event) => setToDepartment(event.target.value)} /></Field>}
          <Field label="Vị trí"><input className={input} value={location} onChange={(event) => setLocation(event.target.value)} /></Field>
          <Field label="Phòng"><input className={input} value={room} onChange={(event) => setRoom(event.target.value)} /></Field>
          <Field label="Tình trạng"><input className={input} value={condition} onChange={(event) => setCondition(event.target.value)} /></Field>
          <Field label="Lý do"><input className={input} value={purpose} onChange={(event) => setPurpose(event.target.value)} /></Field>
          <div className="flex items-end"><button className={primary} disabled={busy} type="submit">{busy ? 'Đang lưu…' : 'Lưu và in biên bản'}</button></div>
        </form>
      )}
      {asset && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-700">Lịch sử {asset.assetCode}</p>
          {(asset.assignmentHistory || []).map((record) => (
            <div key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-xs">
              <div>
                <span className="font-bold text-blue-700">{movementLabel(record.movementKind)} · {record.handoverCode}</span>
                <span className="text-slate-500"> · {record.date} · {record.toPerson} · {officeAssetVisibleDeptName('', record.toDepartment)}</span>
              </div>
              <button type="button" className={ghost} onClick={() => printMovementA4(asset, officePrintRecord(record, asset.holderDept))}><Printer className="mr-1 inline h-3.5 w-3.5" />In A4</button>
            </div>
          ))}
          {(asset.assignmentHistory || []).length === 0 && <p className="text-xs text-slate-500">Chưa có lần bàn giao nào.</p>}
        </div>
      )}
    </Shell>
  );
}

function Usage(props: PanelProps) {
  const shared = activeOfficeAssets(props.assets).filter((asset) => asset.shared);
  const logs = recent(props.docs.filter((doc) => doc.kind === 'USAGE'));
  const [assetId, setAssetId] = useState(shared[0]?.id || '');
  const [startAt, setStartAt] = useState(`${todayIso()}T08:00`);
  const [endAt, setEndAt] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const asset = shared.find((item) => item.id === assetId);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const doc: OfficeDoc = {
      id: nid('oau'),
      kind: 'USAGE',
      entity: asset?.entity || props.entityForNew,
      ownerUid: props.uid,
      ownerName: props.actorName,
      departmentCode: props.departmentCode,
      departmentName: props.departmentName,
      title: asset ? `Dùng ${asset.assetCode}` : 'Nhật ký',
      status: 'LOGGED',
      assetId,
      assetCode: asset?.assetCode,
      startAt,
      endAt,
      note,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const issue = usageIssue(doc);
    if (issue) { props.onShowToast(issue, 'error'); return; }
    setBusy(true);
    const ok = await run(() => props.saveDoc(doc), props.onShowToast, 'Đã ghi nhật ký.');
    setBusy(false);
    if (ok) props.audit('NHAT_KY_SU_DUNG', doc.id, doc.assetCode || '', doc.title, doc.entity);
  };

  return (
    <Shell title="Nhật ký sử dụng tài sản dùng chung" hint="Ghi khi mượn xe, máy chiếu hoặc tài sản đã đánh dấu dùng chung. Không bắt buộc với tài sản cấp riêng.">
      {shared.length === 0 && <p className="text-xs text-slate-500">Chưa có tài sản dùng chung. Hành chính đánh dấu trên danh mục.</p>}
      <form onSubmit={save} className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Tài sản">
          <select className={input} value={assetId} onChange={(event) => setAssetId(event.target.value)}>
            {shared.map((item) => <option key={item.id} value={item.id}>{item.assetCode} — {item.name} — đang giữ: {item.holderName || 'chưa giao'}</option>)}
          </select>
        </Field>
        {asset && <p className="text-xs text-slate-600">Đang giữ: <strong>{asset.holderName || 'chưa giao'}</strong>{asset.holderDept ? ` · ${asset.holderDept}` : ''}</p>}
        <Field label="Ghi chú"><input className={input} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        <Field label="Bắt đầu"><input className={input} type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} /></Field>
        <Field label="Kết thúc (nếu đã trả)"><input className={input} type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} /></Field>
        <button className={primary} disabled={busy || shared.length === 0} type="submit">Ghi nhật ký</button>
      </form>
      <ul className="space-y-1 text-xs">
        {logs.map((log) => (
          <li key={log.id} className="rounded-lg border border-slate-200 p-2">
            <strong>{log.assetCode}</strong> · {log.ownerName} · {log.startAt?.replace('T', ' ')}{log.endAt ? ` → ${log.endAt.replace('T', ' ')}` : ''} {log.note ? `· ${log.note}` : ''}
          </li>
        ))}
      </ul>
    </Shell>
  );
}

function Maintenance(props: PanelProps) {
  const today = todayIso();
  const plans = recent(props.docs.filter((doc) => doc.kind === 'PLAN'));
  const repairs = recent(props.docs.filter((doc) => doc.kind === 'REPAIR'));
  const buckets = dueBuckets(plans, today);
  const choices = activeOfficeAssets(props.assets);
  const [assetId, setAssetId] = useState(choices[0]?.id || '');
  const [title, setTitle] = useState('Bảo dưỡng định kỳ');
  const [every, setEvery] = useState(6);
  const [unit, setUnit] = useState<'DAY' | 'MONTH'>('MONTH');
  const [nextDue, setNextDue] = useState(addCycle(today, 6, 'MONTH'));
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [historyAsset, setHistoryAsset] = useState('');
  const asset = props.assets.find((item) => item.id === assetId);

  const savePlan = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!asset || !isOfficeAsset(asset)) { props.onShowToast('Chọn tài sản văn phòng.', 'error'); return; }
    const doc: OfficeDoc = {
      id: nid('oam'),
      kind: 'PLAN',
      entity: asset?.entity || props.entityForNew,
      ownerUid: props.uid,
      ownerName: props.actorName,
      departmentCode: props.departmentCode,
      departmentName: props.departmentName,
      title,
      status: 'ACTIVE',
      assetId,
      assetCode: asset?.assetCode,
      cycleEvery: every,
      cycleUnit: unit,
      nextDue,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const issue = planIssue(doc);
    if (issue) { props.onShowToast(issue, 'error'); return; }
    setBusy(true);
    const ok = await run(() => props.saveDoc(doc), props.onShowToast, 'Đã tạo kế hoạch bảo dưỡng.');
    setBusy(false);
    if (ok) props.audit('TAO_KE_HOACH_BAO_DUONG', doc.id, doc.assetCode || '', doc.title, doc.entity);
  };

  const saveRepair = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!asset || !isOfficeAsset(asset)) { props.onShowToast('Chọn tài sản văn phòng.', 'error'); return; }
    const doc: OfficeDoc = {
      id: nid('oar'),
      kind: 'REPAIR',
      entity: asset?.entity || props.entityForNew,
      ownerUid: props.uid,
      ownerName: props.actorName,
      departmentCode: props.departmentCode,
      departmentName: props.departmentName,
      title: asset ? `Sửa ${asset.assetCode}` : 'Phiếu sửa chữa',
      status: 'OPEN',
      assetId,
      assetCode: asset?.assetCode,
      reason,
      photo,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const issue = repairIssue(doc);
    if (issue) { props.onShowToast(issue, 'error'); return; }
    setBusy(true);
    const ok = await run(() => props.saveDoc(doc), props.onShowToast, 'Đã gửi phiếu. Hành chính - Nhân sự sẽ xử lý.');
    setBusy(false);
    if (ok) {
      props.audit('PHIEU_SUA_CHUA', doc.id, doc.assetCode || '', reason, doc.entity);
      setReason('');
      setPhoto('');
    }
  };

  const history = useMemo(() => {
    const planNotes = plans.filter((plan) => !historyAsset || plan.assetId === historyAsset).flatMap((plan) => (plan.history || []).map((entry) => ({
      id: `${plan.id}-${entry.at}-${entry.note}`,
      when: entry.at,
      text: `${plan.assetCode}: ${entry.note || 'Đã bảo dưỡng'} · ${entry.by} · ${vnd(entry.cost)}`,
    })));
    const repairNotes = repairs.filter((item) => item.status === 'DONE' && (!historyAsset || item.assetId === historyAsset)).map((item) => ({
      id: item.id,
      when: item.updatedAt.slice(0, 10),
      text: `${item.assetCode}: ${item.result || ''} · ${item.supplier || 'Không nhà cung cấp'} · ${vnd(item.cost || 0)}`,
    }));
    return [...planNotes, ...repairNotes].sort((a, b) => b.when.localeCompare(a.when));
  }, [plans, repairs, historyAsset]);

  return (
    <Shell title="Bảo trì, bảo dưỡng và sửa chữa" hint="Kế hoạch theo chu kỳ ngày hoặc tháng, hạn kế tiếp tự tính. Ai cũng gửi được phiếu hỏng kèm ảnh. Hành chính ghi kết quả, chi phí và nhà cung cấp.">
      {(buckets.overdue.length > 0 || buckets.upcoming.length > 0) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          Nhắc việc: {buckets.overdue.length} kế hoạch quá hạn, {buckets.upcoming.length} sắp đến hạn trong 7 ngày.
          <ul className="mt-1 list-disc pl-4">
            {buckets.overdue.map((plan) => <li key={plan.id}>{plan.assetCode} · {plan.title} · {dueLabel(plan.nextDue || '', today)} ({formatViDate(plan.nextDue)})</li>)}
            {buckets.upcoming.map((plan) => <li key={plan.id}>{plan.assetCode} · {plan.title} · {dueLabel(plan.nextDue || '', today)} ({formatViDate(plan.nextDue)})</li>)}
          </ul>
        </div>
      )}
      {props.manager && (
        <form onSubmit={savePlan} className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-3">
          <Field label="Tài sản">
            <select className={input} value={assetId} onChange={(event) => setAssetId(event.target.value)}>
              {choices.map((item) => <option key={item.id} value={item.id}>{item.assetCode} — {item.name}</option>)}
            </select>
          </Field>
          <Field label="Tên kế hoạch"><input className={input} value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
          <Field label="Chu kỳ">
            <div className="flex gap-2">
              <input className={input} type="number" min={1} max={120} value={every} onChange={(event) => {
                const value = Math.floor(Number(event.target.value));
                setEvery(value);
                setNextDue(addCycle(today, value, unit));
              }} />
              <select className={input} value={unit} onChange={(event) => {
                const value = event.target.value as 'DAY' | 'MONTH';
                setUnit(value);
                setNextDue(addCycle(today, every, value));
              }}>
                <option value="DAY">Ngày</option>
                <option value="MONTH">Tháng</option>
              </select>
            </div>
          </Field>
          <Field label="Hạn kế tiếp"><input className={input} type="date" value={nextDue} onChange={(event) => setNextDue(event.target.value)} /></Field>
          <div className="flex items-end"><button className={primary} disabled={busy} type="submit">Lưu kế hoạch</button></div>
        </form>
      )}
      <ul className="space-y-2 text-xs">
        {plans.map((plan) => (
          <li key={plan.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2">
            <span><strong>{plan.assetCode}</strong> · {plan.title} · mỗi {plan.cycleEvery} {plan.cycleUnit === 'DAY' ? 'ngày' : 'tháng'} · {dueLabel(plan.nextDue || '', today)} {formatViDate(plan.nextDue)}</span>
            {props.manager && plan.status === 'ACTIVE' && (
              <button type="button" className={ghost} onClick={() => {
                // Bấm Hủy ở hộp hỏi là không ghi, không được tính là đã bảo dưỡng.
                const note = window.prompt('Ghi chú lần bảo dưỡng', 'Đã bảo dưỡng');
                if (note === null) return;
                const typed = window.prompt('Chi phí (đồng)', '0');
                if (typed === null) return;
                const cost = parseVnd(typed);
                if (cost === null) { props.onShowToast('Chi phí không đọc được. Ghi số tiền bằng chữ số, ví dụ 1500000.', 'error'); return; }
                const next = completePlan(plan, today, note, props.actorName, cost, new Date().toISOString());
                void run(() => props.saveDoc(next), props.onShowToast, 'Đã ghi nhận và tính hạn mới.').then((ok) => {
                  if (ok) props.audit('BAO_DUONG_XONG', plan.id, plan.assetCode || '', note, plan.entity);
                });
              }}>Đã bảo dưỡng</button>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={saveRepair} className="space-y-3 rounded-xl border border-slate-200 p-4">
        <p className="text-xs font-bold text-slate-800">Phiếu yêu cầu sửa chữa</p>
        <Field label="Tài sản">
          <select className={input} value={assetId} onChange={(event) => setAssetId(event.target.value)}>
            {choices.map((item) => <option key={item.id} value={item.id}>{item.assetCode} — {item.name}</option>)}
          </select>
        </Field>
        <textarea className={input} rows={3} placeholder="Mô tả hỏng" value={reason} onChange={(event) => setReason(event.target.value)} />
        <input type="file" accept="image/*" className="text-xs" onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          void compressPhoto(file).then(setPhoto).catch((error: unknown) => props.onShowToast(error instanceof Error ? error.message : 'Không đọc được ảnh.', 'error'));
        }} />
        {photo && <p className="text-xs text-emerald-700">Đã đính kèm ảnh.</p>}
        <button className={primary} disabled={busy} type="submit">Gửi phiếu</button>
      </form>
      <ul className="space-y-2 text-xs">
        {repairs.map((ticket) => <RepairRow key={ticket.id} ticket={ticket} props={props} busy={busy} setBusy={setBusy} asset={props.assets.find((item) => item.id === ticket.assetId)} />)}
      </ul>
      <Field label="Lịch sử bảo trì theo tài sản">
        <select className={input} value={historyAsset} onChange={(event) => setHistoryAsset(event.target.value)}>
          <option value="">Tất cả</option>
          {props.assets.filter(isOfficeAsset).map((item) => <option key={item.id} value={item.id}>{item.assetCode}</option>)}
        </select>
      </Field>
      <ul className="space-y-1 text-xs text-slate-600">
        {history.map((entry) => <li key={entry.id}>{formatViDate(entry.when)} · {entry.text}</li>)}
        {history.length === 0 && <li>Chưa có lần bảo dưỡng hoặc sửa chữa đã xong.</li>}
      </ul>
    </Shell>
  );
}

function RepairRow({ ticket, props, busy, setBusy, asset }: { ticket: OfficeDoc; props: PanelProps; busy: boolean; setBusy: (value: boolean) => void; asset?: ERPAsset }) {
  const [result, setResult] = useState(ticket.result || '');
  const [cost, setCost] = useState(ticket.cost || 0);
  const [supplier, setSupplier] = useState(ticket.supplier || '');
  const [nextStatus, setNextStatus] = useState(ticket.status === 'OPEN' ? 'IN_PROGRESS' : 'DONE');
  const [assetStatus, setAssetStatus] = useState<ERPAsset['status']>('IN_USE');
  if (!props.manager && ticket.ownerUid !== props.uid) return null;
  return (
    <li className="space-y-2 rounded-lg border border-slate-200 p-3">
      <div className="font-semibold">{ticket.assetCode} · {officeStatusLabel(ticket)} · {ticket.ownerName}</div>
      <p>{ticket.reason}</p>
      {ticket.photo && <img src={ticket.photo} alt="Ảnh hỏng" className="max-h-40 rounded border" />}
      {props.manager && ticket.status !== 'DONE' && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
          <input className={input} placeholder="Kết quả" value={result} onChange={(event) => setResult(event.target.value)} />
          <input className={input} type="number" min={0} value={cost} onChange={(event) => setCost(Number(event.target.value))} />
          <input className={input} placeholder="Nhà cung cấp" value={supplier} onChange={(event) => setSupplier(event.target.value)} />
          <select className={input} value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
            <option value="IN_PROGRESS">Đang xử lý</option>
            <option value="DONE">Đã xong</option>
          </select>
          {nextStatus === 'DONE' && (
            <select className={input} value={assetStatus} onChange={(event) => setAssetStatus(event.target.value as ERPAsset['status'])}>
              <option value="IN_USE">Đưa lại vào sử dụng</option>
              <option value="AVAILABLE">Về kho</option>
              <option value="MAINTENANCE">Vẫn bảo trì</option>
              <option value="BROKEN">Vẫn hỏng</option>
            </select>
          )}
          <button type="button" className={primary} disabled={busy} onClick={() => {
            if (nextStatus === 'DONE') {
              const issue = repairCloseIssue(result, cost);
              if (issue) { props.onShowToast(issue, 'error'); return; }
            }
            setBusy(true);
            void (async () => {
              const ok = await run(async () => {
                if (nextStatus === 'DONE' && asset) await props.saveAsset({ ...asset, status: assetStatus, updatedAt: new Date().toISOString() });
                await props.saveDoc({ ...ticket, status: nextStatus, result, cost, supplier });
              }, props.onShowToast, 'Đã cập nhật phiếu sửa chữa.');
              if (ok) props.audit('XU_LY_SUA_CHUA', ticket.id, ticket.assetCode || '', result || nextStatus, ticket.entity);
              setBusy(false);
            })();
          }}>Lưu xử lý</button>
        </div>
      )}
      {ticket.status === 'DONE' && <p className="text-slate-600">Kết quả: {ticket.result} · {ticket.supplier || '—'} · {vnd(ticket.cost || 0)}</p>}
    </li>
  );
}

function Stocktake(props: PanelProps) {
  const sessions = recent(props.docs.filter((doc) => doc.kind === 'STOCKTAKE'));
  const [title, setTitle] = useState(`Kiểm kê ${todayIso()}`);
  const [includeTechnical, setIncludeTechnical] = useState(false);
  const [departmentName, setDepartmentName] = useState('');
  const [entity, setEntity] = useState<OfficeEntity>(props.entityForNew);
  const [openId, setOpenId] = useState('');
  const [scan, setScan] = useState('');
  const [busy, setBusy] = useState(false);
  const [localLines, setLocalLines] = useState<OfficeDoc['lines']>([]);
  const dirty = useRef(false);
  const names = useMemo(() => stockDepartmentNames([
    ...DOC_DEPARTMENTS.map((item) => item.label),
    ...props.assets.map((asset) => asset.department),
    ...props.assets.map((asset) => asset.holderDept),
  ]), [props.assets]);
  const current = sessions.find((doc) => doc.id === openId);
  useEffect(() => {
    if (dirty.current) return;
    setLocalLines(current?.lines || []);
  }, [openId, current?.updatedAt, current?.lines]);

  const create = async () => {
    if (!props.manager) return;
    const seeded = seedStockLines(props.assets, entity, departmentName, includeTechnical);
    const lines = seeded.lines;
    const doc: OfficeDoc = {
      id: nid('oas'),
      kind: 'STOCKTAKE',
      entity,
      ownerUid: props.uid,
      ownerName: props.actorName,
      departmentCode: props.departmentCode,
      departmentName: departmentName || 'Toàn pháp nhân',
      title: title.trim() || 'Kiểm kê',
      status: 'OPEN',
      rev: 1,
      lines,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setBusy(true);
    const note = seeded.omitted > 0
      ? `Đã mở phiên ${lines.length} tài sản. Còn ${seeded.omitted} tài sản ngoài 400 dòng, không bị ghi thiếu khi chốt.`
      : `Đã mở phiên với ${lines.length} tài sản${includeTechnical ? '' : ' văn phòng'}.`;
    const ok = await run(() => props.saveDoc(doc), props.onShowToast, note);
    setBusy(false);
    if (ok) {
      props.audit('MO_KIEM_KE', doc.id, doc.title, doc.departmentName, doc.entity);
      setOpenId(doc.id);
    }
  };

  const updateLines = async (doc: OfficeDoc, lines: OfficeDoc['lines'], message: string) => {
    // Xét trạng thái đã lưu, không xét bản truyền vào: nút "Chốt phiên" truyền { ...current, status: 'CLOSED' }.
    const stored = sessions.find((item) => item.id === doc.id);
    if (stored?.status === 'CLOSED') return false;
    const latest = stored || doc;
    const merged = latest.updatedAt !== doc.updatedAt
      ? mergeStockLines(doc.lines || [], lines || [], latest.lines || [])
      : lines;
    dirty.current = true;
    setLocalLines(merged);
    setBusy(true);
    try {
      await saveStocktakeDoc(latest, { ...latest, ...doc, lines: merged, rev: (latest.rev || 0) + 1, status: doc.status });
      if (message) props.onShowToast(message, 'success');
      return true;
    } catch (error) {
      props.onShowToast(officeSaveError(error), 'error');
      return false;
    } finally {
      dirty.current = false;
      setBusy(false);
    }
  };

  if (!props.manager) {
    return <Shell title="Kiểm kê định kỳ" hint="Phòng Hành chính - Nhân sự và Ban Giám đốc mở phiên kiểm kê theo pháp nhân hoặc phòng."><p className="text-xs text-slate-500">Bạn không lập phiên kiểm kê.</p></Shell>;
  }

  return (
    <Shell title="Kiểm kê định kỳ" hint="Mặc định chỉ tài sản văn phòng, để máy đo, SMT và khuôn không bị ghi thiếu khi chốt. Tick thêm nếu muốn kiểm cả thiết bị kỹ thuật. Chốt phiên thì mục chưa tick trong phiên thành thiếu.">
      <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
        <EntityPick value={entity} enabled={props.canPickEntity} onChange={setEntity} />
        <Field label="Phòng">
          <select className={input} value={departmentName} onChange={(event) => setDepartmentName(event.target.value)}>
            <option value="">Toàn pháp nhân</option>
            {names.map((name) => <option key={name}>{name}</option>)}
          </select>
        </Field>
        <Field label="Tên phiên"><input className={input} value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
        <label className="flex items-end gap-2 text-xs font-semibold text-slate-700">
          <input type="checkbox" checked={includeTechnical} onChange={(event) => setIncludeTechnical(event.target.checked)} />
          Gồm thiết bị kỹ thuật
        </label>
        <div className="flex items-end"><button type="button" className={primary} disabled={busy} onClick={() => void create()}>Mở phiên</button></div>
      </div>
      <ul className="space-y-1 text-xs">
        {sessions.map((doc) => {
          const summary = stockSummary(doc.lines || []);
          return (
            <li key={doc.id}>
              <button type="button" className="text-left font-semibold text-blue-700" onClick={() => setOpenId(doc.id)}>{doc.title}</button>
              <span className="text-slate-500"> · {doc.departmentName} · {officeStatusLabel(doc)} · đủ {summary.DU}, thừa {summary.THUA}, thiếu {summary.THIEU}, hỏng {summary.HONG}</span>
            </li>
          );
        })}
      </ul>
      {current && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input className={`${input} max-w-md`} placeholder="Quét hoặc dán mã / đường dẫn QR" value={scan} disabled={current.status === 'CLOSED'} onChange={(event) => setScan(event.target.value)} onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              const applied = applyScan(localLines || [], props.assets, scan);
              props.onShowToast(applied.message, 'info');
              void updateLines(current, applied.lines, '');
              setScan('');
            }} />
            {current.status === 'OPEN' && (
              <button type="button" className={primary} disabled={busy} onClick={() => void updateLines({ ...current, status: 'CLOSED' }, closeStockLines(localLines || []), 'Đã chốt. Mục chưa tick được ghi thiếu.')}>Chốt phiên</button>
            )}
            <button type="button" className={ghost} onClick={() => printStocktakeA4({ ...current, lines: localLines })}>In biên bản A4</button>
            <button type="button" className={ghost} onClick={() => {
              void downloadXlsx(`kiem-ke-${current.id}.xlsx`, stocktakeSheet({ ...current, lines: localLines }), { sheetName: 'Kiểm kê' })
                .then(() => props.onShowToast('Đã tải Excel.', 'success'))
                .catch((error: unknown) => props.onShowToast(xlsxFailureMessage(error), 'error'));
            }}>Tải Excel</button>
          </div>
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-100"><tr>{['Mã', 'Tên', 'Kết quả', 'Ghi chú'].map((head) => <th key={head} className="p-2">{head}</th>)}</tr></thead>
              <tbody>
                {(localLines || []).map((line, index) => (
                  <tr key={`${line.assetCode}-${index}`} className="border-t border-slate-100">
                    <td className="p-2 font-mono">{line.assetCode}</td>
                    <td className="p-2">{line.name}</td>
                    <td className="p-2">
                      <select className={input} value={line.result} disabled={current.status === 'CLOSED'} onChange={(event) => {
                        const result = event.target.value as StockResult;
                        void updateLines(current, (localLines || []).map((item, i) => i === index ? { ...item, result } : item), '');
                      }}>
                        {(['CHUA', 'DU', 'THUA', 'THIEU', 'HONG'] as const).map((result) => <option key={result} value={result}>{stockResultLabel(result)}</option>)}
                      </select>
                    </td>
                    <td className="p-2">{line.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Shell>
  );
}

function Disposal(props: PanelProps) {
  const docs = recent(props.docs.filter((doc) => doc.kind === 'DISPOSAL'));
  const [assetId, setAssetId] = useState('');
  const [reason, setReason] = useState('');
  const [estimate, setEstimate] = useState(0);
  const [busy, setBusy] = useState(false);
  const asset = props.assets.find((item) => item.id === assetId);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!asset || !isOfficeAsset(asset)) { props.onShowToast('Chọn tài sản văn phòng.', 'error'); return; }
    const doc: OfficeDoc = {
      id: nid('oad'),
      kind: 'DISPOSAL',
      entity: asset?.entity || props.entityForNew,
      ownerUid: props.uid,
      ownerName: props.actorName,
      departmentCode: props.departmentCode,
      departmentName: props.departmentName,
      title: asset ? `Thanh lý ${asset.assetCode}` : 'Thanh lý',
      status: 'DRAFT',
      assetId,
      assetCode: asset?.assetCode,
      reason,
      estimate,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const issue = disposalIssue(doc);
    if (issue) { props.onShowToast(issue, 'error'); return; }
    setBusy(true);
    try {
      await props.saveDoc(doc);
      const approvalId = await props.submitApproval({ ...doc, status: 'SUBMITTED' });
      await props.saveDoc({ ...doc, status: 'SUBMITTED', approvalId });
      props.audit('DE_NGHI_THANH_LY', doc.id, doc.assetCode || '', reason, doc.entity);
      props.onShowToast('Đã trình đề nghị thanh lý.', 'success');
      setReason('');
    } catch (error) {
      props.onShowToast(officeSaveError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Thanh lý tài sản" hint="Đề nghị đi qua Mục 19. Khi đã duyệt, hành chính chốt thanh lý và thẻ chuyển trạng thái đã thanh lý.">
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Tài sản">
          <select className={input} value={assetId} onChange={(event) => setAssetId(event.target.value)} required>
            <option value="">Chọn</option>
            {activeOfficeAssets(props.assets).map((item) => <option key={item.id} value={item.id}>{item.assetCode} — {item.name}</option>)}
          </select>
        </Field>
        <Field label="Giá trị thanh lý dự kiến"><input className={input} type="number" min={0} value={estimate} onChange={(event) => setEstimate(Number(event.target.value))} /></Field>
        <Field label="Lý do"><input className={input} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
        <div className="flex items-end"><button className={primary} disabled={busy} type="submit">Trình thanh lý</button></div>
      </form>
      <DocTable docs={docs} approvals={props.approvals} extra={(doc) => {
        const approval = approvalFor(doc, props.approvals);
        const target = props.assets.find((item) => item.id === doc.assetId);
        const canClose = Boolean(props.manager && canCloseDisposal(doc, approval?.status) && target && isOfficeAsset(target));
        const canRefresh = Boolean(props.manager && doc.status === 'DONE' && target);
        if (!canClose && !canRefresh) return null;
        return (
          <div className="flex flex-wrap gap-1">
            {canClose && target && (
              <button type="button" className={primary} disabled={busy} onClick={() => {
                setBusy(true);
                void (async () => {
                  const liquidated = { ...applyLiquidation(target, new Date().toISOString()), verifyToken: target.verifyToken };
                  const ok = await run(
                    () => commitDisposal({ ...doc, status: 'DONE' }, liquidated),
                    props.onShowToast,
                    'Đã thanh lý tài sản.',
                  );
                  if (ok) {
                    props.audit('THANH_LY', doc.id, target.assetCode, doc.reason || '', doc.entity);
                    if (!await refreshAssetQr(liquidated)) props.onShowToast('Đã thanh lý. Mã QR chưa cập nhật, bấm Làm mới QR.', 'info');
                  }
                  setBusy(false);
                })();
              }}>Chốt thanh lý</button>
            )}
            {canRefresh && target && (
              <button type="button" className={ghost} disabled={busy} onClick={() => {
                setBusy(true);
                void refreshAssetQr({ ...target, status: 'LIQUIDATED', verifyToken: target.verifyToken }).then((qr) => {
                  props.onShowToast(qr ? 'Đã làm mới mã QR.' : 'Không làm mới được mã QR.', qr ? 'success' : 'error');
                  setBusy(false);
                });
              }}>Làm mới QR</button>
            )}
          </div>
        );
      }} />
    </Shell>
  );
}
