import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Download, Plus, Printer, Search, Stamp } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { openLibraryFile, subscribeLibrary } from '../../../lib/libraryApi';
import { issueOutgoing, registerIncoming, saveOfficeDoc, saveSymbolPrefix, subscribeOffice, subscribeReminders } from '../../../lib/officeRegisterApi';
import { escapeHtmlStrict } from '../../../config/company';
import { printHtmlDocument } from '../../../utils/printUtils';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import { buildApprovalRequest } from '../../../utils/approvals';
import { currentVersion, type LibraryFile } from '../../../utils/library';
import {
  DOC_TYPE_LABEL,
  IN_STATUS_LABEL,
  LEGAL_STATUS_LABEL,
  OUT_STATUS_LABEL,
  PAPER_TYPE_LABEL,
  REMINDER_LABEL,
  SEAL_MODE_LABEL,
  SEAL_REQ_STATUS_LABEL,
  SEAL_STATUS_LABEL,
  SEAL_TYPE_LABEL,
  SECRECY_LABEL,
  URGENCY_LABEL,
  approvalIdFor,
  buildIncoming,
  buildLegal,
  buildOutgoing,
  buildSeal,
  buildSealRequest,
  canHandlerAdvance,
  canIssueOutgoing,
  defaultPrefix,
  handlerNextStatus,
  incomingDue,
  isIsoDate,
  incomingExportRows,
  incomingIssue,
  isBroadOfficeReader,
  isOfficeManager,
  keeperConfirm,
  legalExportRows,
  legalIssue,
  legalReminder,
  legalReminders,
  officeEntityOf,
  officeId,
  officePatchAfterDecision,
  outgoingExportRows,
  outgoingIssue,
  overdueIncoming,
  prefixIssue,
  sealExportRows,
  sealIssue,
  sealReqIssue,
  todayIso,
  type DocType,
  type IncomingDoc,
  type LegalPaper,
  type OfficeCounter,
  type OfficeDoc,
  type OfficeEntity,
  type OutgoingDoc,
  type PaperType,
  type SealMode,
  type SealRecord,
  type SealRequest,
  type SealType,
  type Secrecy,
  type Urgency,
} from '../../../utils/officeRegister';

interface Props {
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

type Tab = 'IN' | 'OUT' | 'SEAL' | 'LEGAL';
type Person = { uid: string; name: string };

const inputCls = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const btn = 'rounded-lg bg-amber-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50';
const ghost = 'rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700';
const ENTITIES: OfficeEntity[] = ['MIG', 'MVN', 'MSG'];

function officeError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : '';
  const code = String((error as { code?: string })?.code || '');
  if (code.includes('permission-denied') || /permission|evaluation error|false for/i.test(message)) {
    return 'Không ghi được vì quyền chưa cho phép thao tác này.';
  }
  return message || fallback;
}

function tone(flag: string): string {
  if (flag === 'OVERDUE' || flag === 'EXPIRED' || flag === 'R') return 'bg-rose-100 text-rose-800';
  if (flag === 'SOON' || flag === 'D30' || flag === 'KHAN' || flag === 'HOA_TOC' || flag === 'C' || flag === 'W') return 'bg-amber-100 text-amber-900';
  if (flag === 'D60' || flag === 'P' || flag === 'M') return 'bg-sky-100 text-sky-800';
  if (flag === 'X' || flag === 'H' || flag === 'K' || flag === 'T' || flag === 'A') return 'bg-emerald-100 text-emerald-800';
  return 'bg-slate-100 text-slate-700';
}

function Pill({ k, text }: { k: string; text: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone(k)}`}>{text}</span>;
}

/** Sổ công văn đến/đi, con dấu và hạn giấy tờ pháp lý. */
const OfficeRegisterPanel: React.FC<Props> = ({ onShowToast }) => {
  const { currentUser, userAccounts, recordAuditLog, upsertApproval, canExportPrint, approvals } = useERP();
  const uid = auth.currentUser?.uid || '';
  const manager = isOfficeManager(currentUser);
  const broad = manager && isBroadOfficeReader(currentUser);
  const [tab, setTab] = useState<Tab>('IN');
  const [entity, setEntity] = useState<OfficeEntity>(officeEntityOf(currentUser));
  const [rows, setRows] = useState<OfficeDoc[]>([]);
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [error, setError] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [dueCapped, setDueCapped] = useState(false);
  const [dueIncoming, setDueIncoming] = useState<IncomingDoc[]>([]);
  const [duePapers, setDuePapers] = useState<LegalPaper[]>([]);
  const [pageSize, setPageSize] = useState(40);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const actor = currentUser?.fullName || 'Nhân sự';
  const today = todayIso();

  const userId = currentUser?.id || '';
  const homeEntity = officeEntityOf(currentUser);
  useEffect(() => {
    setEntity(homeEntity);
  }, [userId]);
  useEffect(() => {
    if (!broad) setEntity(homeEntity);
  }, [broad, homeEntity]);

  useEffect(() => {
    setError('');
    setTruncated(false);
    return subscribeOffice(currentUser, uid, pageSize, entity, setRows, setError, setTruncated);
  }, [currentUser, uid, pageSize, entity]);

  useEffect(() => subscribeLibrary(currentUser, uid, setFiles, () => undefined), [currentUser, uid]);

  useEffect(() => {
    setDueCapped(false);
    return subscribeReminders(currentUser, uid, entity, setDueIncoming, setDuePapers, () => undefined, setDueCapped);
  }, [currentUser, uid, entity]);

  useEffect(() => {
    if (!uid) return;
    for (const row of rows) {
      if ((row.kind !== 'OUT' && row.kind !== 'REQ') || row.status !== 'C' || !('approvalId' in row) || !row.approvalId) continue;
      const apr = approvals.find((item) => item.id === row.approvalId);
      if (!apr || apr.status === 'Chờ phê duyệt') continue;
      // Người giữ dấu cũng được cập nhật (máy chủ cho phép người trong uids): không phải chờ người đề nghị mở Mục 26.
      if (!manager && row.createdByUid !== uid && !(row.kind === 'REQ' && 'keeperUid' in row && row.keeperUid === uid)) continue;
      if (apr.id !== row.approvalId) continue;
      const patch = officePatchAfterDecision(row, apr.status === 'Đã phê duyệt', new Date().toISOString(), apr.id);
      if (!patch) continue;
      const next = { ...row, status: patch.status, ...(patch.borrowedAt ? { borrowedAt: patch.borrowedAt } : {}), updatedAt: new Date().toISOString(), updatedBy: actor } as OfficeDoc;
      void saveOfficeDoc(next).catch(() => undefined);
    }
  }, [approvals, rows, uid, manager, actor]);

  const mine = rows.filter((row) => row.entity === entity);
  const incoming = mine.filter((row): row is IncomingDoc => row.kind === 'IN');
  const outgoing = mine.filter((row): row is OutgoingDoc => row.kind === 'OUT');
  const seals = mine.filter((row): row is SealRecord => row.kind === 'SEAL');
  const requests = mine.filter((row): row is SealRequest => row.kind === 'REQ');
  const papers = mine.filter((row): row is LegalPaper => row.kind === 'LEGAL');
  const late = overdueIncoming(dueIncoming, today);
  const soonPapers = legalReminders(duePapers, today);
  const outCounters = mine.filter((row): row is OfficeCounter => row.kind === 'COUNTER' && row.book === 'OUT' && row.entity === entity);
  const people = useMemo(() => (userAccounts || [])
    .filter((u) => u.status === 'ACTIVE' && u.accountKind !== 'CUSTOMER' && (u.entity === entity || u.entity === 'ALL' || !u.entity))
    .map((u) => ({ uid: u.id, name: u.fullName || u.email || u.id })), [userAccounts, entity]);
  const library = files.filter((file) => file.entity === entity && file.status !== 'ARCHIVED');
  const q = search.trim().toLowerCase();
  const hit = (parts: string[]) => !q || parts.some((part) => part.toLowerCase().includes(q));

  const audit = async (targetId: string, targetCode: string, summary: string) => {
    try {
      await recordAuditLog({ moduleCode: '26_CONG_VAN', action: 'CAP_NHAT_CONG_VAN', targetId, targetCode: targetCode.slice(0, 60), summary, entity });
    } catch {
      // Nhật ký lỗi không chặn sổ.
    }
  };

  const save = async (row: OfficeDoc, summary: string) => {
    setBusy(true);
    try {
      await saveOfficeDoc(row);
      await audit(row.id, row.summary || row.id, summary);
      onShowToast(summary, 'success');
      setCreating(false);
    } catch (e) {
      onShowToast(officeError(e, 'Không ghi được sổ.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (fileId: string) => {
    const file = files.find((item) => item.id === fileId);
    const path = file ? currentVersion(file)?.path : '';
    if (!file || !path) {
      onShowToast('Không thấy tệp trong thư viện Văn thư. Mở phân hệ 22 để kiểm tra quyền xem.', 'info');
      return;
    }
    try {
      await openLibraryFile(file.id, path);
    } catch (e) {
      onShowToast(e instanceof Error ? e.message : 'Không mở được tệp.', 'error');
    }
  };

  const exportBook = async (name: string, sheet: string, data: Parameters<typeof downloadXlsx>[1]) => {
    if (!canExportPrint) {
      onShowToast('Tài khoản chưa được xuất dữ liệu.', 'error');
      return;
    }
    try {
      await downloadXlsx(name, data, { sheetName: sheet });
      onShowToast('Đã tải file Excel.', 'success');
    } catch (e) {
      onShowToast(xlsxFailureMessage(e), 'error');
    }
  };

  const sendApproval = async (row: OutgoingDoc | SealRequest, title: string) => {
    if (!currentUser) return;
    setBusy(true);
    try {
      const approval = buildApprovalRequest({
        id: approvalIdFor(row.id),
        title,
        dept: currentUser.departmentName || 'Văn phòng',
        requester: actor,
        requesterUid: uid,
        entity: row.entity,
        sourceType: 'erp_office_registers',
        sourceId: row.id,
        moduleCode: '26_CONG_VAN',
      });
      const titleFit = approval.title.length <= 300 ? approval.title : `${approval.title.slice(0, 299)}…`;
      await upsertApproval({ ...approval, title: titleFit, createdByUid: row.createdByUid, kind: row.kind as typeof approval.kind });
      await saveOfficeDoc({ ...row, status: 'C', approvalId: approval.id, updatedAt: new Date().toISOString(), updatedBy: actor });
      await audit(row.id, row.summary, `Gửi duyệt ${title}`);
      onShowToast('Đã gửi phiếu duyệt. Ban Giám đốc xử lý ở phân hệ Công việc & Phê duyệt.', 'success');
    } catch (e) {
      onShowToast(officeError(e, 'Không gửi được phiếu duyệt.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Stamp className="h-4 w-4 text-amber-700" /> Công văn & Con dấu
          </h3>
          <p className="max-w-3xl text-xs text-slate-500">
            Sổ công văn đến, sổ công văn đi, quản lý con dấu và hạn giấy tờ pháp lý theo từng công ty.
            Tệp scan gắn từ thư viện Văn thư (phân hệ 22). Phát hành công văn đi và đóng dấu phải qua phiếu phê duyệt.
          </p>
        </div>
        {broad && (
          <label className="text-xs text-slate-600">
            Pháp nhân
            <select className={`${inputCls} mt-1`} value={entity} onChange={(e) => setEntity(e.target.value as OfficeEntity)}>
              {ENTITIES.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
        )}
      </div>
      {error && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
      {truncated && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          Đang hiện {pageSize} dòng mới nhất.
          <button type="button" className="ml-2 font-bold underline" onClick={() => setPageSize((n) => n + 40)}>Xem thêm</button>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {([
          ['IN', `Công văn đến${late.length ? ` (${late.length} quá hạn)` : ''}`],
          ['OUT', 'Công văn đi'],
          ['SEAL', 'Con dấu'],
          ['LEGAL', `Giấy tờ pháp lý${soonPapers.length ? ` (${soonPapers.length} sắp hạn)` : ''}`],
        ] as Array<[Tab, string]>).map(([id, label]) => (
          <button key={id} type="button" onClick={() => { setTab(id); setCreating(false); }}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === id ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
          <input className={`${inputCls} pl-7`} placeholder="Tìm số, trích yếu, cơ quan, người xử lý…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button type="button" className={btn} onClick={() => setCreating(true)}><Plus className="mr-1 inline h-3.5 w-3.5" />Ghi sổ</button>
        <button type="button" className={ghost} onClick={() => {
          if (tab === 'IN') void exportBook(`so-cong-van-den-${entity}.xlsx`, 'Cong van den', incomingExportRows(incoming));
          if (tab === 'OUT') void exportBook(`so-cong-van-di-${entity}.xlsx`, 'Cong van di', outgoingExportRows(outgoing));
          if (tab === 'SEAL') void exportBook(`so-con-dau-${entity}.xlsx`, 'Con dau', sealExportRows(seals, requests));
          if (tab === 'LEGAL') void exportBook(`giay-to-phap-ly-${entity}.xlsx`, 'Giay to', legalExportRows(papers, today));
        }}><Download className="mr-1 inline h-3.5 w-3.5" />Xuất Excel</button>
      </div>

      {tab === 'IN' && late.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
          <p className="flex items-center gap-1 font-bold"><Bell className="h-3.5 w-3.5" /> Quá hạn xử lý ({late.length})</p>
          <ul className="mt-1 space-y-1">{late.map((row) => <li key={row.id}>{row.regNo} — {row.summary} — hạn {row.dueOn} — {row.assigneeName || 'chưa giao'}</li>)}</ul>
        </div>
      )}
      {dueCapped && (tab === 'IN' || tab === 'LEGAL') && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Đã đủ 200 hồ sơ đang mở của pháp nhân này. Có thể còn việc quá hạn chưa hiện.</p>
      )}
      {tab === 'LEGAL' && soonPapers.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          <p className="flex items-center gap-1 font-bold"><Bell className="h-3.5 w-3.5" /> Nhắc hạn 30/60 ngày ({soonPapers.length})</p>
          <ul className="mt-1 space-y-1">{soonPapers.map((row) => <li key={row.id}>{row.summary} — hết hạn {row.expiresOn} — {REMINDER_LABEL[legalReminder(row.expiresOn, today, row.status)]}</li>)}</ul>
        </div>
      )}

      {creating && tab === 'IN' && (manager ? (
        <IncomingForm key={entity} busy={busy} people={people} library={library} entity={entity} onCancel={() => setCreating(false)} onSubmit={async (form) => {
          const issue = incomingIssue({ ...form, seq: 1 });
          if (issue) { onShowToast(issue, 'error'); return; }
          setBusy(true);
          try {
            const row = await registerIncoming({ ...form, year: form.receivedOn.slice(0, 4) }, { uid, name: actor }, new Date().toISOString());
            await audit(row.id, row.regNo, `Vào sổ công văn đến ${row.regNo}`);
            onShowToast(`Đã vào sổ số ${row.regNo}.`, 'success');
            setCreating(false);
          } catch (e) {
            onShowToast(officeError(e, 'Không vào sổ được.'), 'error');
          } finally { setBusy(false); }
        }} />
      ) : <p className="text-xs text-slate-500">Chỉ Hành chính - Nhân sự và Ban Giám đốc ghi sổ công văn đến.</p>)}

      {creating && tab === 'OUT' && (
        <OutgoingForm key={entity} busy={busy} people={people} library={library} entity={entity} manager={manager}
          counters={outCounters}
          onPrefix={manager ? async (year, prefix) => {
            const issue = prefixIssue(prefix);
            if (issue) { onShowToast(issue, 'error'); return; }
            setBusy(true);
            try {
              await saveSymbolPrefix({ entity, year, prefix, actorUid: uid, actorName: actor, now: new Date().toISOString() });
              onShowToast(`Đã đặt ký hiệu ${prefix.toUpperCase()} cho năm ${year}. Số đã cấp không đổi.`, 'success');
            } catch (e) {
              onShowToast(officeError(e, 'Không đổi được ký hiệu.'), 'error');
            } finally { setBusy(false); }
          } : undefined}
          onCancel={() => setCreating(false)}
          onSubmit={async (form) => {
            const issue = outgoingIssue(form);
            if (issue) { onShowToast(issue, 'error'); return; }
            setBusy(true);
            try {
              const row = buildOutgoing(form, { uid, name: actor }, new Date().toISOString());
              await saveOfficeDoc(row);
              await audit(row.id, row.symbol, `Vào sổ công văn đi ${row.symbol}`);
              onShowToast('Đã lưu nháp. Số đi được cấp khi phát hành, sau khi được duyệt.', 'success');
              setCreating(false);
            } catch (e) {
              onShowToast(officeError(e, 'Không vào sổ được.'), 'error');
            } finally { setBusy(false); }
          }} />
      )}

      {creating && tab === 'SEAL' && (manager ? (
        <SealForm busy={busy} entity={entity} people={people} onCancel={() => setCreating(false)} onSubmit={async (form) => {
          const issue = sealIssue(form);
          if (issue) { onShowToast(issue, 'error'); return; }
          await save(buildSeal(form, { uid, name: actor }, new Date().toISOString()), `Thêm con dấu ${form.name}`);
        }} />
      ) : <p className="text-xs text-slate-500">Danh mục dấu do Hành chính - Nhân sự quản lý. Bạn vẫn gửi được đề nghị đóng dấu hoặc mượn dấu bên dưới.</p>)}

      {tab === 'SEAL' && (
        <SealRequestForm busy={busy} seals={seals.filter((s) => s.status !== 'S')} library={library} onSubmit={async (form) => {
          const issue = sealReqIssue(form);
          if (issue) { onShowToast(issue, 'error'); return; }
          const row = buildSealRequest(form, { uid, name: actor }, new Date().toISOString());
          setBusy(true);
          try {
            await saveOfficeDoc(row);
            setBusy(false);
            await sendApproval(row, `${form.mode === 'MUON' ? 'Mượn dấu' : 'Đóng dấu'}: ${form.summary}`);
          } catch (e) {
            setBusy(false);
            onShowToast(officeError(e, 'Không tạo được đề nghị.'), 'error');
          }
        }} />
      )}

      {creating && tab === 'LEGAL' && (manager ? (
        <LegalForm busy={busy} library={library} entity={entity} onCancel={() => setCreating(false)} onSubmit={async (form) => {
          const issue = legalIssue(form);
          if (issue) { onShowToast(issue, 'error'); return; }
          await save(buildLegal(form, { uid, name: actor }, new Date().toISOString()), `Thêm giấy tờ ${form.name}`);
        }} />
      ) : <p className="text-xs text-slate-500">Chỉ Hành chính - Nhân sự và Ban Giám đốc cập nhật giấy tờ pháp lý.</p>)}

      {tab === 'IN' && (
        <Table>
          <tr>{['Số đến', 'Ngày đến', 'Số/ký hiệu', 'Cơ quan gửi', 'Trích yếu', 'Khẩn / mật', 'Người xử lý', 'Hạn', 'Trạng thái', ''].map((h) => <th key={h}>{h}</th>)}</tr>
          {incoming.filter((row) => hit([row.regNo, row.docNo, row.sender, row.summary, row.assigneeName])).map((row) => {
            const due = incomingDue(row, today);
            const next = handlerNextStatus(row.status);
            return (
              <tr key={row.id}>
                <td className="font-mono">{row.regNo}</td>
                <td>{row.receivedOn}</td>
                <td>{row.docNo}</td>
                <td>{row.sender}</td>
                <td>{row.summary}{row.libraryFileId && <button type="button" className="ml-1 text-amber-800 underline" onClick={() => void openFile(row.libraryFileId)}>Tệp</button>}</td>
                <td><Pill k={row.urgency} text={URGENCY_LABEL[row.urgency]} /> <Pill k={row.secrecy} text={SECRECY_LABEL[row.secrecy]} /></td>
                <td>{row.assigneeName || '—'}</td>
                <td>{row.dueOn || '—'} {due === 'OVERDUE' && <Pill k="OVERDUE" text="Quá hạn" />}{due === 'SOON' && <Pill k="SOON" text="Sắp đến hạn" />}</td>
                <td><Pill k={row.status} text={IN_STATUS_LABEL[row.status]} /></td>
                <td className="space-x-1 whitespace-nowrap">
                  <button type="button" className={ghost} onClick={() => printIncoming(row)}><Printer className="inline h-3 w-3" /></button>
                  {canHandlerAdvance(row, uid) && next && <button type="button" className={ghost} disabled={busy} onClick={() => void save({ ...row, status: next, updatedAt: new Date().toISOString(), updatedBy: actor }, `${IN_STATUS_LABEL[next]} ${row.regNo}`)}>{IN_STATUS_LABEL[next]}</button>}
                  {manager && row.status !== 'L' && <button type="button" className={ghost} disabled={busy} onClick={() => void save({ ...row, status: 'L', updatedAt: new Date().toISOString(), updatedBy: actor }, `Lưu ${row.regNo}`)}>Lưu</button>}
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      {tab === 'OUT' && (
        <Table>
          <tr>{['Số đi', 'Ký hiệu', 'Người ký', 'Nơi nhận', 'Trích yếu', 'Trạng thái', ''].map((h) => <th key={h}>{h}</th>)}</tr>
          {outgoing.filter((row) => hit([row.regNo, row.symbol, row.signerName, row.recipient, row.summary])).map((row) => (
            <tr key={row.id}>
              <td className="font-mono">{row.regNo}</td>
              <td className="font-mono">{row.symbol || 'Chưa cấp số'}</td>
              <td>{row.signerName}</td>
              <td>{row.recipient}</td>
              <td>{row.summary}{row.libraryFileId && <button type="button" className="ml-1 text-amber-800 underline" onClick={() => void openFile(row.libraryFileId)}>Tệp</button>}</td>
              <td><Pill k={row.status} text={OUT_STATUS_LABEL[row.status]} /></td>
              <td className="space-x-1 whitespace-nowrap">
                <button type="button" className={ghost} onClick={() => printOutgoing(row)}><Printer className="inline h-3 w-3" /></button>
                {(row.createdByUid === uid || manager) && (row.status === 'N' || row.status === 'R' || (row.status === 'C' && !row.approvalId)) && (
                  <button type="button" className={ghost} disabled={busy} onClick={() => void sendApproval(row, `Công văn đi: ${row.summary} (${row.docDate})`)}>{row.status === 'R' ? 'Gửi lại' : 'Gửi duyệt'}</button>
                )}
                {manager && canIssueOutgoing(row) && (
                  <button type="button" className={btn} disabled={busy} onClick={() => {
                    setBusy(true);
                    void issueOutgoing(row, { uid, name: actor }, new Date().toISOString())
                      .then((issued) => { void audit(issued.id, issued.symbol, `Phát hành ${issued.symbol}`); onShowToast(`Đã phát hành ${issued.symbol}.`, 'success'); })
                      .catch((e: unknown) => onShowToast(officeError(e, 'Không phát hành được.'), 'error'))
                      .finally(() => setBusy(false));
                  }}>Phát hành</button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}

      {tab === 'SEAL' && (
        <div className="space-y-4">
          <h4 className="text-sm font-bold text-slate-800">Danh mục dấu</h4>
          <Table>
            <tr>{['Tên dấu', 'Loại', 'Người giữ', 'Trạng thái', ''].map((h) => <th key={h}>{h}</th>)}</tr>
            {seals.filter((row) => hit([row.summary, row.keeperName, SEAL_TYPE_LABEL[row.sealType]])).map((row) => (
              <tr key={row.id}>
                <td>{row.summary}</td>
                <td>{SEAL_TYPE_LABEL[row.sealType]}</td>
                <td>{row.keeperName}</td>
                <td><Pill k={row.status} text={SEAL_STATUS_LABEL[row.status]} /></td>
                <td>
                  {row.keeperUid === uid && row.status === 'G' && <button type="button" className={ghost} disabled={busy} onClick={() => void save({ ...row, status: 'M', updatedAt: new Date().toISOString(), updatedBy: actor }, `Cho mượn ${row.summary}`)}>Đang cho mượn</button>}
                  {row.keeperUid === uid && row.status === 'M' && <button type="button" className={ghost} disabled={busy} onClick={() => void save({ ...row, status: 'G', updatedAt: new Date().toISOString(), updatedBy: actor }, `Đã nhận lại ${row.summary}`)}>Đã nhận lại</button>}
                </td>
              </tr>
            ))}
          </Table>
          <h4 className="text-sm font-bold text-slate-800">Đề nghị đóng dấu / mượn — sổ mượn trả</h4>
          <Table>
            <tr>{['Hình thức', 'Dấu', 'Văn bản', 'Trang × bản', 'Lý do', 'Người đề nghị', 'Trạng thái', ''].map((h) => <th key={h}>{h}</th>)}</tr>
            {requests.filter((row) => hit([row.summary, row.sealName, row.reason, row.createdByName])).map((row) => {
              const confirm = keeperConfirm(row, uid, new Date().toISOString());
              return (
                <tr key={row.id}>
                  <td>{SEAL_MODE_LABEL[row.mode]}</td>
                  <td>{row.sealName}</td>
                  <td>{row.summary}</td>
                  <td>{row.pages} × {row.copies}</td>
                  <td>{row.reason}</td>
                  <td>{row.createdByName}</td>
                  <td><Pill k={row.status} text={SEAL_REQ_STATUS_LABEL[row.status]} /></td>
                  <td className="whitespace-nowrap">
                    {row.createdByUid === uid && (row.status === 'R' || (row.status === 'C' && !row.approvalId)) && <button type="button" className={ghost} disabled={busy} onClick={() => void sendApproval(row, `${SEAL_MODE_LABEL[row.mode]}: ${row.summary}`)}>{row.status === 'R' ? 'Gửi lại' : 'Gửi duyệt'}</button>}
                    {confirm && (
                      <button type="button" className={btn} disabled={busy} onClick={() => void save({
                        ...row, ...confirm, updatedAt: new Date().toISOString(), updatedBy: actor,
                      }, confirm.status === 'K' ? `Đã đóng dấu ${row.sealName}` : `Đã trả dấu ${row.sealName}`)}>
                        {confirm.status === 'K' ? 'Xác nhận đã đóng' : 'Xác nhận đã trả'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        </div>
      )}

      {tab === 'LEGAL' && (
        <Table>
          <tr>{['Giấy tờ', 'Loại', 'Số', 'Nơi cấp', 'Hết hạn', 'Nhắc', 'Trạng thái', ''].map((h) => <th key={h}>{h}</th>)}</tr>
          {papers.filter((row) => hit([row.summary, row.docNo, row.issuer])).map((row) => {
            const band = legalReminder(row.expiresOn, today, row.status);
            return (
              <tr key={row.id}>
                <td>{row.summary}{row.libraryFileId && <button type="button" className="ml-1 text-amber-800 underline" onClick={() => void openFile(row.libraryFileId)}>Tệp</button>}</td>
                <td>{PAPER_TYPE_LABEL[row.paperType]}</td>
                <td>{row.docNo || '—'}</td>
                <td>{row.issuer || '—'}</td>
                <td>{row.expiresOn}</td>
                <td><Pill k={band} text={REMINDER_LABEL[band]} /></td>
                <td><Pill k={row.status} text={LEGAL_STATUS_LABEL[row.status]} /></td>
                <td>{manager && row.status === 'V' && <button type="button" className={ghost} disabled={busy} onClick={() => void save({ ...row, status: 'L', updatedAt: new Date().toISOString(), updatedBy: actor }, `Lưu ${row.summary}`)}>Lưu hồ sơ</button>}</td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
};

function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left text-xs">
        <tbody className="[&_th]:border-b [&_th]:border-slate-200 [&_th]:px-2 [&_th]:py-2 [&_th]:font-semibold [&_th]:text-slate-500 [&_td]:border-b [&_td]:border-slate-100 [&_td]:px-2 [&_td]:py-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs text-slate-600">{label}<div className="mt-1">{children}</div></label>;
}

function FilePick({ library, value, onChange }: { library: LibraryFile[]; value: string; onChange: (id: string, title: string) => void }) {
  return (
    <Field label="Tệp scan (thư viện Văn thư)">
      <select className={inputCls} value={value} onChange={(e) => {
        const file = library.find((item) => item.id === e.target.value);
        onChange(file?.id || '', file?.title || '');
      }}>
        <option value="">Chưa gắn tệp — tải lên ở phân hệ Văn thư rồi chọn lại</option>
        {library.map((file) => <option key={file.id} value={file.id}>{file.title}</option>)}
      </select>
    </Field>
  );
}

function PersonPick({ label, people, value, onChange }: { label: string; people: Person[]; value: string; onChange: (uid: string, name: string) => void }) {
  return (
    <Field label={label}>
      <select className={inputCls} value={value} onChange={(e) => {
        const person = people.find((item) => item.uid === e.target.value);
        onChange(person?.uid || '', person?.name || '');
      }}>
        <option value="">— Chọn —</option>
        {people.map((person) => <option key={person.uid} value={person.uid}>{person.name}</option>)}
      </select>
    </Field>
  );
}

function IncomingForm({ busy, people, library, entity, onCancel, onSubmit }: {
  busy: boolean; people: Person[]; library: LibraryFile[]; entity: OfficeEntity; onCancel: () => void;
  onSubmit: (form: Parameters<typeof buildIncoming>[0]) => Promise<void>;
}) {
  const [receivedOn, setReceivedOn] = useState(todayIso());
  const [docNo, setDocNo] = useState('');
  const [sender, setSender] = useState('');
  const [summary, setSummary] = useState('');
  const [docType, setDocType] = useState<DocType>('CV');
  const [urgency, setUrgency] = useState<Urgency>('THUONG');
  const [secrecy, setSecrecy] = useState<Secrecy>('THUONG');
  const [assigneeUid, setAssigneeUid] = useState('');
  const [assigneeName, setAssigneeName] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [libraryFileId, setLibraryFileId] = useState('');
  const [libraryTitle, setLibraryTitle] = useState('');
  const [note, setNote] = useState('');
  return (
    <form className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      void onSubmit({ id: officeId('IN'), entity, year: receivedOn.slice(0, 4), seq: 1, receivedOn, docNo, sender, summary, docType, urgency, secrecy, assigneeUid, assigneeName, dueOn, libraryFileId, libraryTitle, note });
    }}>
      <Field label="Ngày đến"><input type="date" className={inputCls} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} required /></Field>
      <Field label="Số, ký hiệu văn bản"><input className={inputCls} value={docNo} onChange={(e) => setDocNo(e.target.value)} required /></Field>
      <Field label="Cơ quan gửi"><input className={inputCls} value={sender} onChange={(e) => setSender(e.target.value)} required /></Field>
      <Field label="Trích yếu"><input className={inputCls} value={summary} onChange={(e) => setSummary(e.target.value)} required /></Field>
      <Field label="Loại văn bản"><select className={inputCls} value={docType} onChange={(e) => setDocType(e.target.value as DocType)}>{Object.entries(DOC_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Độ khẩn"><select className={inputCls} value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency)}>{Object.entries(URGENCY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Độ mật"><select className={inputCls} value={secrecy} onChange={(e) => setSecrecy(e.target.value as Secrecy)}>{Object.entries(SECRECY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <PersonPick label="Người xử lý" people={people} value={assigneeUid} onChange={(id, name) => { setAssigneeUid(id); setAssigneeName(name); }} />
      <Field label="Hạn xử lý"><input type="date" className={inputCls} value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></Field>
      <FilePick library={library} value={libraryFileId} onChange={(id, title) => { setLibraryFileId(id); setLibraryTitle(title); }} />
      <Field label="Ghi chú"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex gap-2 md:col-span-2"><button className={btn} disabled={busy} type="submit">Vào sổ đến</button><button className={ghost} type="button" onClick={onCancel}>Đóng</button></div>
    </form>
  );
}

function OutgoingForm({ busy, people, library, entity, manager, counters, onPrefix, onCancel, onSubmit }: {
  busy: boolean; people: Person[]; library: LibraryFile[]; entity: OfficeEntity; manager: boolean;
  counters: OfficeCounter[];
  onPrefix?: (year: string, prefix: string) => Promise<void>; onCancel: () => void;
  onSubmit: (form: Parameters<typeof buildOutgoing>[0]) => Promise<void>;
}) {
  const [docDate, setDocDate] = useState(todayIso());
  const year = isIsoDate(docDate) ? docDate.slice(0, 4) : '';
  const counter = counters.find((item) => item.year === year);
  const prefix = counter?.prefix || defaultPrefix(entity);
  const [mark, setMark] = useState(prefix);
  const [signerUid, setSignerUid] = useState('');
  const [signerName, setSignerName] = useState('');
  const [recipient, setRecipient] = useState('');
  const [summary, setSummary] = useState('');
  const [libraryFileId, setLibraryFileId] = useState('');
  const [libraryTitle, setLibraryTitle] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => setMark(prefix), [prefix]);
  return (
    <form className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      void onSubmit({ id: officeId('OUT'), entity, docDate, signerName, signerUid, recipient, summary, libraryFileId, libraryTitle, note });
    }}>
      <Field label="Ngày văn bản"><input type="date" className={inputCls} value={docDate} onChange={(e) => setDocDate(e.target.value)} required /></Field>
      {manager ? (
        <Field label={`Ký hiệu năm ${year || '…'} (ví dụ CV-MIG)`}>
          <div className="flex gap-2">
            <input className={inputCls} value={mark} onChange={(e) => setMark(e.target.value.toUpperCase())} />
            {onPrefix && year && <button type="button" className={ghost} disabled={busy} onClick={() => void onPrefix(year, mark)}>Lưu ký hiệu</button>}
          </div>
        </Field>
      ) : <p className="text-[11px] text-slate-500">Ký hiệu do văn thư đặt và chỉ được cấp lúc phát hành.</p>}
      <PersonPick label="Người ký" people={people} value={signerUid} onChange={(id, name) => { setSignerUid(id); setSignerName(name); }} />
      <Field label="Nơi nhận"><input className={inputCls} value={recipient} onChange={(e) => setRecipient(e.target.value)} required /></Field>
      <Field label="Trích yếu"><input className={inputCls} value={summary} onChange={(e) => setSummary(e.target.value)} required /></Field>
      <FilePick library={library} value={libraryFileId} onChange={(id, title) => { setLibraryFileId(id); setLibraryTitle(title); }} />
      <Field label="Ghi chú"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <p className="text-[11px] text-slate-500 md:col-span-2">{manager
        ? `Nháp chưa có số. Phát hành dùng ký hiệu đã lưu ${prefix}. ${mark.trim().toUpperCase() !== prefix ? 'Ô ký hiệu khác với ký hiệu đã lưu. Bấm Lưu ký hiệu trước, nếu không số đi sẽ không dùng ô này.' : 'Năm lấy từ ngày văn bản.'}`
        : 'Nháp chưa có số. Năm ký hiệu lấy từ ngày văn bản.'}</p>
      <div className="flex gap-2 md:col-span-2"><button className={btn} disabled={busy} type="submit">Lưu nháp sổ đi</button><button className={ghost} type="button" onClick={onCancel}>Đóng</button></div>
    </form>
  );
}

function SealForm({ busy, entity, people, onCancel, onSubmit }: {
  busy: boolean; entity: OfficeEntity; people: Person[]; onCancel: () => void;
  onSubmit: (form: Parameters<typeof buildSeal>[0]) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [sealType, setSealType] = useState<SealType>('CONG_TY');
  const [keeperUid, setKeeperUid] = useState('');
  const [keeperName, setKeeperName] = useState('');
  const [note, setNote] = useState('');
  return (
    <form className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      void onSubmit({ id: officeId('SEAL'), entity, name, sealType, keeperUid, keeperName, note });
    }}>
      <Field label="Tên dấu"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
      <Field label="Loại"><select className={inputCls} value={sealType} onChange={(e) => setSealType(e.target.value as SealType)}>{Object.entries(SEAL_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <PersonPick label="Người giữ dấu" people={people} value={keeperUid} onChange={(id, who) => { setKeeperUid(id); setKeeperName(who); }} />
      <Field label="Ghi chú"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex gap-2 md:col-span-2"><button className={btn} disabled={busy} type="submit">Thêm dấu</button><button className={ghost} type="button" onClick={onCancel}>Đóng</button></div>
    </form>
  );
}

function SealRequestForm({ busy, seals, library, onSubmit }: {
  busy: boolean; seals: SealRecord[]; library: LibraryFile[];
  onSubmit: (form: Parameters<typeof buildSealRequest>[0]) => Promise<void>;
}) {
  const [mode, setMode] = useState<SealMode>('DONG');
  const [sealId, setSealId] = useState('');
  const [summary, setSummary] = useState('');
  const [pages, setPages] = useState(1);
  const [copies, setCopies] = useState(1);
  const [reason, setReason] = useState('');
  const [libraryFileId, setLibraryFileId] = useState('');
  const [libraryTitle, setLibraryTitle] = useState('');
  const seal = seals.find((item) => item.id === sealId);
  if (!seals.length) return <p className="text-xs text-slate-500">Chưa có con dấu đang dùng trong pháp nhân này.</p>;
  return (
    <form className="grid grid-cols-1 gap-3 rounded-xl border border-dashed border-amber-300 p-3 md:grid-cols-3" onSubmit={(e) => {
      e.preventDefault();
      if (!seal) return;
      void onSubmit({
        id: officeId('REQ'), entity: seal.entity, mode, sealId: seal.id, sealName: seal.summary,
        keeperUid: seal.keeperUid, keeperName: seal.keeperName, summary, pages, copies, reason, libraryFileId, libraryTitle,
      });
    }}>
      <Field label="Hình thức"><select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value as SealMode)}>{Object.entries(SEAL_MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Con dấu"><select className={inputCls} value={sealId} onChange={(e) => setSealId(e.target.value)} required><option value="">—</option>{seals.map((item) => <option key={item.id} value={item.id}>{item.summary} ({item.keeperName})</option>)}</select></Field>
      <Field label="Văn bản"><input className={inputCls} value={summary} onChange={(e) => setSummary(e.target.value)} required /></Field>
      <Field label="Số trang"><input type="number" min={1} className={inputCls} value={pages} onChange={(e) => setPages(Number(e.target.value))} /></Field>
      <Field label="Số bản"><input type="number" min={1} className={inputCls} value={copies} onChange={(e) => setCopies(Number(e.target.value))} /></Field>
      <Field label="Lý do"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
      <FilePick library={library} value={libraryFileId} onChange={(id, title) => { setLibraryFileId(id); setLibraryTitle(title); }} />
      <div className="md:col-span-3"><button className={btn} disabled={busy} type="submit">Gửi Ban Giám đốc duyệt</button></div>
    </form>
  );
}

function LegalForm({ busy, library, entity, onCancel, onSubmit }: {
  busy: boolean; library: LibraryFile[]; entity: OfficeEntity; onCancel: () => void;
  onSubmit: (form: Parameters<typeof buildLegal>[0]) => Promise<void>;
}) {
  const [paperType, setPaperType] = useState<PaperType>('GIAY_PHEP');
  const [name, setName] = useState('');
  const [docNo, setDocNo] = useState('');
  const [issuer, setIssuer] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [note, setNote] = useState('');
  const [libraryFileId, setLibraryFileId] = useState('');
  const [libraryTitle, setLibraryTitle] = useState('');
  return (
    <form className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      void onSubmit({ id: officeId('LEGAL'), entity, paperType, name, docNo, issuer, expiresOn, note, libraryFileId, libraryTitle });
    }}>
      <Field label="Tên giấy tờ"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
      <Field label="Loại"><select className={inputCls} value={paperType} onChange={(e) => setPaperType(e.target.value as PaperType)}>{Object.entries(PAPER_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Số"><input className={inputCls} value={docNo} onChange={(e) => setDocNo(e.target.value)} /></Field>
      <Field label="Nơi cấp"><input className={inputCls} value={issuer} onChange={(e) => setIssuer(e.target.value)} /></Field>
      <Field label="Ngày hết hiệu lực"><input type="date" className={inputCls} value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} required /></Field>
      <FilePick library={library} value={libraryFileId} onChange={(id, title) => { setLibraryFileId(id); setLibraryTitle(title); }} />
      <Field label="Ghi chú"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex gap-2 md:col-span-2"><button className={btn} disabled={busy} type="submit">Lưu giấy tờ</button><button className={ghost} type="button" onClick={onCancel}>Đóng</button></div>
    </form>
  );
}

function printIncoming(row: IncomingDoc) {
  const e = escapeHtmlStrict;
  printHtmlDocument(`Công văn đến ${row.regNo}`, `<div class="a4-container"><h1 style="text-align:center;font-size:16pt">SỔ CÔNG VĂN ĐẾN</h1><p style="text-align:center">${e(row.entity)} — Số đến ${e(row.regNo)}</p><table>
    <tr><th>Ngày đến</th><td>${e(row.receivedOn)}</td><th>Số, ký hiệu</th><td>${e(row.docNo)}</td></tr>
    <tr><th>Cơ quan gửi</th><td colspan="3">${e(row.sender)}</td></tr>
    <tr><th>Trích yếu</th><td colspan="3">${e(row.summary)}</td></tr>
    <tr><th>Loại</th><td>${e(DOC_TYPE_LABEL[row.docType])}</td><th>Độ khẩn / mật</th><td>${e(URGENCY_LABEL[row.urgency])} / ${e(SECRECY_LABEL[row.secrecy])}</td></tr>
    <tr><th>Người xử lý</th><td>${e(row.assigneeName)}</td><th>Hạn xử lý</th><td>${e(row.dueOn)}</td></tr>
    <tr><th>Trạng thái</th><td colspan="3">${e(IN_STATUS_LABEL[row.status])}</td></tr>
  </table></div>`);
}

function printOutgoing(row: OutgoingDoc) {
  const e = escapeHtmlStrict;
  printHtmlDocument(`Công văn đi ${row.symbol}`, `<div class="a4-container"><h1 style="text-align:center;font-size:16pt">SỔ CÔNG VĂN ĐI</h1><p style="text-align:center">${e(row.entity)} — ${e(row.symbol)}</p><table>
    <tr><th>Số đi</th><td>${e(row.regNo)}</td><th>Ký hiệu</th><td>${e(row.symbol)}</td></tr>
    <tr><th>Người ký</th><td>${e(row.signerName)}</td><th>Nơi nhận</th><td>${e(row.recipient)}</td></tr>
    <tr><th>Trích yếu</th><td colspan="3">${e(row.summary)}</td></tr>
    <tr><th>Trạng thái</th><td colspan="3">${e(OUT_STATUS_LABEL[row.status])}</td></tr>
  </table></div>`);
}

export default OfficeRegisterPanel;
