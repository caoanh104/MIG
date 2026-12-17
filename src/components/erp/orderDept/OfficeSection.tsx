/**
 * Làn P. Văn phòng trên hồ sơ đơn: pháp chế rà soát hợp đồng, đóng dấu và sổ văn bản của đơn,
 * nhân lực (cảnh báo từ kế hoạch), lưu trữ hồ sơ khi đơn xong.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { auth } from '../../../lib/firebase';
import { issueOutgoing, registerIncoming, saveOfficeDoc } from '../../../lib/officeRegisterApi';
import { subscribeOrderRegisters, subscribeSeals } from '../../../lib/orderDeptApi';
import { buildApprovalRequest } from '../../../utils/approvals';
import {
  DOC_TYPE_LABEL,
  IN_STATUS_LABEL,
  OUT_STATUS_LABEL,
  SEAL_REQ_STATUS_LABEL,
  approvalIdFor,
  buildOutgoing,
  buildSealRequest,
  incomingIssue,
  isOfficeManager,
  keeperConfirm,
  officeId,
  officePatchAfterDecision,
  outgoingIssue,
  sealReqIssue,
  todayIso,
  type DocType,
  type OfficeDoc,
  type OutgoingDoc,
  type SealRecord,
  type SealRequest
} from '../../../utils/officeRegister';
import {
  ARCHIVE_FORM_LABEL,
  ARCHIVE_STATUS_LABEL,
  LEGAL_STATUS_LABEL,
  ORDER_DOC_KINDS,
  ORDER_DOC_KIND_LABEL,
  orderLink,
  vnTime,
  type DeptDoc,
  type OrderDocKind
} from '../../../utils/orderOffice';
import {
  ARCHIVE_CHECKLIST,
  ARCHIVE_CONTRACT_STATUSES,
  ARCHIVE_DEFAULT_YEARS,
  isOfficeStaff
} from '../../../../functions/src/orderDept';
import { entityOk, isActive, isBoard, memberOf } from '../../../../functions/src/orderFlow';
import { Badge, Block, Field, ghost, input, primary, danger, toneOf, type SectionProps } from './common';

type Row = OfficeDoc & { orderDocKind?: string; contractId?: string };

function officeError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message && !error.message.startsWith('{')) return error.message;
  return fallback;
}

export function OfficeSection({
  contract,
  who,
  busy,
  run,
  onToast,
  legal,
  archive,
  headcountAlert
}: SectionProps & { legal: DeptDoc | null; archive: DeptDoc | null; headcountAlert: string }) {
  const nowMs = Date.now();
  const sales = isActive(who) && entityOk(who, contract.entity) && (isBoard(who) || memberOf(who, 'PHONG_KINH_DOANH', nowMs));
  const office = isOfficeStaff(who, nowMs) && entityOk(who, contract.entity);

  return (
    <div className="space-y-3">
      <LegalBlock contract={contract} who={who} busy={busy} run={run} onToast={onToast} legal={legal} sales={sales} office={office} />
      <RegisterBlock contract={contract} onToast={onToast} />
      {headcountAlert && (
        <Block title="Nhân lực cho đơn" step="V–VI, tuyển dụng / điều chuyển">
          <p className="rounded-lg bg-amber-50 p-2 text-amber-800">
            Kế hoạch đã duyệt đang thiếu người. {headcountAlert} P. Văn phòng lập đề nghị tuyển dụng hoặc điều chuyển ở mục 25
            (Tuyển dụng &amp; KPI), ghi số hợp đồng {contract.code}.
          </p>
        </Block>
      )}
      <ArchiveBlock key={String(archive?.updatedAt || 'new')} contract={contract} who={who} busy={busy} run={run} onToast={onToast} archive={archive} sales={sales} office={office} />
    </div>
  );
}

function LegalBlock({
  contract,
  who,
  busy,
  run,
  legal,
  sales,
  office
}: SectionProps & { legal: DeptDoc | null; sales: boolean; office: boolean }) {
  const [note, setNote] = useState('');
  const [result, setResult] = useState<'OK' | 'FIX'>('OK');
  const status = legal ? String(legal.status) : '';
  const canRequest = sales && status !== 'REQUESTED';
  const canReview = office && status === 'REQUESTED' && legal?.requestedByUid !== who.uid;
  return (
    <Block title="Pháp chế rà soát hợp đồng" step="IV. Chuẩn bị hợp đồng">
      {!legal && <p className="text-slate-500">Chưa có đề nghị rà soát. Kinh doanh gửi trước khi trình Ban TGĐ duyệt hợp đồng.</p>}
      {legal && (
        <div className="space-y-1">
          <Badge text={LEGAL_STATUS_LABEL[status] || status} tone={toneOf(status)} />
          <p>
            Lần {String(legal.round || 1)} · {String(legal.requestedBy || '')} đề nghị lúc {vnTime(legal.requestedAt)}
            {legal.requestNote ? `: ${String(legal.requestNote)}` : ''}
          </p>
          {legal.reviewedBy ? (
            <p>
              {String(legal.reviewedBy)} rà soát lúc {vnTime(legal.reviewedAt)}
              {legal.reviewNote ? `: ${String(legal.reviewNote)}` : ''}
            </p>
          ) : null}
        </div>
      )}
      {canReview && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-2">
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-1">
              <input type="radio" checked={result === 'OK'} onChange={() => setResult('OK')} /> Đạt
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" checked={result === 'FIX'} onChange={() => setResult('FIX')} /> Cần sửa
            </label>
          </div>
          <Field label={result === 'FIX' ? 'Điểm cần sửa (bắt buộc)' : 'Ý kiến (không bắt buộc)'}>
            <textarea rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={async () => {
              const done = await run(
                { action: 'legalReview', contractId: contract.id, result, note, ifMatch: legal?.updatedAt },
                'Đã ghi ý kiến pháp chế.'
              );
              if (done) setNote('');
            }}
          >
            Ghi ý kiến rà soát
          </button>
        </div>
      )}
      {canRequest && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1">
            <Field label="Điểm cần Văn phòng xem (không bắt buộc)">
              <input className={input} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <button
            type="button"
            className={ghost}
            disabled={busy}
            onClick={async () => {
              const done = await run({ action: 'legalRequest', contractId: contract.id, note }, 'Đã gửi đề nghị rà soát cho P. Văn phòng.');
              if (done) setNote('');
            }}
          >
            {legal ? 'Gửi rà soát lại' : 'Đề nghị Văn phòng rà soát'}
          </button>
        </div>
      )}
    </Block>
  );
}

type Mode = '' | 'SEAL' | 'IN' | 'OUT';

function rowLabel(row: Row): { kind: string; status: string } {
  if (row.kind === 'REQ') return { kind: 'Đề nghị đóng dấu', status: SEAL_REQ_STATUS_LABEL[(row as SealRequest).status] || row.status };
  if (row.kind === 'IN') return { kind: 'Văn bản đến', status: IN_STATUS_LABEL[row.status as keyof typeof IN_STATUS_LABEL] || row.status };
  if (row.kind === 'OUT') return { kind: 'Văn bản đi', status: OUT_STATUS_LABEL[row.status as keyof typeof OUT_STATUS_LABEL] || row.status };
  return { kind: row.kind, status: row.status };
}

/** Đóng dấu và sổ văn bản đến / đi của đơn: dùng sổ Công văn & Con dấu (Mục 26), gắn số hợp đồng. */
function RegisterBlock({ contract, onToast }: { contract: SectionProps['contract']; onToast: SectionProps['onToast'] }) {
  const { currentUser, approvals, upsertApproval } = useERP();
  const uid = auth.currentUser?.uid || currentUser?.id || '';
  const actor = currentUser?.fullName || 'Nhân sự';
  const manager = isOfficeManager(currentUser);
  const ref = useMemo(() => ({ id: contract.id, code: contract.code, entity: contract.entity }), [contract.id, contract.code, contract.entity]);
  const [rows, setRows] = useState<Row[]>([]);
  const [seals, setSeals] = useState<SealRecord[]>([]);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<Mode>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeOrderRegisters(currentUser, uid, ref, (next) => setRows(next as Row[]), setError), [currentUser, uid, ref]);
  useEffect(
    () => subscribeSeals(currentUser, ref, (next) => setSeals((next as SealRecord[]).filter((s) => s.status !== 'S')), () => undefined),
    [currentUser, ref]
  );

  // Phiếu Mục 19 đã có kết quả: cập nhật trạng thái hồ sơ (như sổ công văn làm).
  useEffect(() => {
    if (!uid) return;
    for (const row of rows) {
      if ((row.kind !== 'OUT' && row.kind !== 'REQ') || row.status !== 'C' || !('approvalId' in row) || !row.approvalId) continue;
      if (!manager && row.createdByUid !== uid) continue;
      const apr = approvals.find((item) => item.id === row.approvalId);
      if (!apr || apr.status === 'Chờ phê duyệt') continue;
      const patch = officePatchAfterDecision(row, apr.status === 'Đã phê duyệt', new Date().toISOString(), apr.id);
      if (!patch) continue;
      const next = { ...row, ...patch, updatedAt: new Date().toISOString(), updatedBy: actor } as OfficeDoc;
      void saveOfficeDoc(next).catch(() => undefined);
    }
  }, [approvals, rows, uid, manager, actor]);

  const act = async (work: () => Promise<void>, ok: string, fail: string) => {
    setBusy(true);
    try {
      await work();
      onToast(ok, 'success');
      setMode('');
    } catch (e) {
      onToast(officeError(e, fail), 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendApproval = async (row: OutgoingDoc | SealRequest, title: string) => {
    if (!currentUser) throw new Error('Cần đăng nhập.');
    const approval = buildApprovalRequest({
      id: approvalIdFor(row.id),
      title,
      dept: currentUser.departmentName || 'Văn phòng',
      requester: actor,
      requesterUid: uid,
      entity: row.entity,
      sourceType: 'erp_office_registers',
      sourceId: row.id,
      moduleCode: '26_CONG_VAN'
    });
    const titleFit = approval.title.length <= 300 ? approval.title : `${approval.title.slice(0, 299)}…`;
    await upsertApproval({ ...approval, title: titleFit, createdByUid: row.createdByUid, kind: row.kind as typeof approval.kind });
    await saveOfficeDoc({ ...row, status: 'C', approvalId: approval.id, updatedAt: new Date().toISOString(), updatedBy: actor });
  };

  const canWrite = !!currentUser && (currentUser.entity === 'ALL' || currentUser.entity === contract.entity || currentUser.departmentCode === 'BAN_TONG_GIAM_DOC');

  return (
    <Block title="Đóng dấu, sổ văn bản của đơn" step="III–IX, văn thư và con dấu">
      <p className="text-slate-500">
        Mỗi đề nghị đóng dấu ghi ai đề nghị, văn bản nào, ai duyệt (phiếu Mục 19) và giờ người giữ dấu đóng. Hồ sơ cũng hiện ở Mục 26.
      </p>
      {error && <p className="rounded-lg bg-amber-50 p-2 text-amber-800">{error}</p>}
      {rows.length === 0 ? (
        <p className="text-slate-500">Chưa có đề nghị đóng dấu hay văn bản nào gắn với đơn này{manager ? '' : ' (bạn chỉ thấy hồ sơ có tên mình)'}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead className="text-[11px] text-slate-500">
              <tr>
                <th className="py-1">Loại</th>
                <th>Chứng từ</th>
                <th>Nội dung</th>
                <th>Người lập</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const label = rowLabel(row);
                const req = row.kind === 'REQ' ? (row as SealRequest) : null;
                const out = row.kind === 'OUT' ? (row as OutgoingDoc) : null;
                const apr = 'approvalId' in row && row.approvalId ? approvals.find((a) => a.id === row.approvalId) : undefined;
                const stamp = req ? keeperConfirm(req, uid, new Date().toISOString()) : null;
                return (
                  <tr key={row.id} className="border-t border-slate-100 align-top">
                    <td className="py-1">{label.kind}</td>
                    <td>{ORDER_DOC_KIND_LABEL[(row.orderDocKind || 'KHAC') as OrderDocKind] || row.orderDocKind}</td>
                    <td>
                      {row.summary}
                      {out?.symbol ? <div className="text-[11px] text-slate-500">Số {out.symbol}</div> : null}
                      {'regNo' in row && row.kind === 'IN' && row.regNo ? <div className="text-[11px] text-slate-500">Số đến {row.regNo}</div> : null}
                      {req?.stampedAt ? <div className="text-[11px] text-slate-500">Đóng lúc {vnTime(req.stampedAt)} ({req.keeperName})</div> : null}
                      {apr?.approvedBy ? <div className="text-[11px] text-slate-500">Duyệt: {apr.approvedBy}</div> : null}
                    </td>
                    <td>
                      {row.createdByName}
                      <div className="text-[11px] text-slate-500">{vnTime(row.createdAt)}</div>
                    </td>
                    <td>
                      <Badge text={label.status} tone={toneOf(row.status)} />
                    </td>
                    <td className="space-y-1 text-right">
                      {(req || out) && row.createdByUid === uid && (row.status === 'R' || row.status === 'N' || (row.status === 'C' && !('approvalId' in row && row.approvalId))) && (
                        <button
                          type="button"
                          className={ghost}
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () => sendApproval(row as OutgoingDoc | SealRequest, `${req ? 'Đóng dấu' : 'Công văn đi'} ${contract.code}: ${row.summary}`),
                              'Đã gửi phiếu duyệt. Ban Giám đốc xử lý ở Mục 19.',
                              'Không gửi được phiếu duyệt.'
                            )
                          }
                        >
                          {row.status === 'R' ? 'Gửi lại' : 'Gửi duyệt'}
                        </button>
                      )}
                      {req && stamp && req.mode === 'DONG' && (
                        <button
                          type="button"
                          className={primary}
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () => saveOfficeDoc({ ...req, ...stamp, updatedAt: new Date().toISOString(), updatedBy: actor }),
                              'Đã ghi giờ đóng dấu.',
                              'Không ghi được.'
                            )
                          }
                        >
                          Đã đóng dấu
                        </button>
                      )}
                      {out && manager && out.status === 'A' && (
                        <button
                          type="button"
                          className={primary}
                          disabled={busy}
                          onClick={() => void act(async () => { await issueOutgoing(out, { uid, name: actor }, new Date().toISOString()); }, 'Đã cấp số văn bản đi.', 'Không cấp được số.')}
                        >
                          Cấp số, phát hành
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canWrite && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ghost} onClick={() => setMode(mode === 'SEAL' ? '' : 'SEAL')}>
            Đề nghị đóng dấu
          </button>
          <button type="button" className={ghost} onClick={() => setMode(mode === 'OUT' ? '' : 'OUT')}>
            Soạn văn bản đi
          </button>
          {manager && (
            <button type="button" className={ghost} onClick={() => setMode(mode === 'IN' ? '' : 'IN')}>
              Vào sổ văn bản đến
            </button>
          )}
        </div>
      )}
      {mode === 'SEAL' && (
        <SealRequestForm
          seals={seals}
          busy={busy}
          code={contract.code}
          onSubmit={(form) =>
            act(
              async () => {
                const seal = seals.find((s) => s.id === form.sealId);
                const draft = {
                  id: officeId('REQ'),
                  entity: contract.entity,
                  mode: 'DONG' as const,
                  sealId: form.sealId,
                  sealName: seal?.summary || '',
                  keeperUid: seal?.keeperUid || '',
                  keeperName: seal?.keeperName || '',
                  summary: `${contract.code}: ${ORDER_DOC_KIND_LABEL[form.kind]} – ${form.title}`.slice(0, 1000),
                  pages: form.pages,
                  copies: form.copies,
                  reason: form.reason,
                  libraryFileId: '',
                  libraryTitle: ''
                };
                const issue = sealReqIssue(draft);
                if (issue) throw new Error(issue);
                const row = { ...buildSealRequest(draft, { uid, name: actor }, new Date().toISOString()), ...orderLink(contract, form.kind) };
                await saveOfficeDoc(row);
                await sendApproval(row, `Đóng dấu ${contract.code}: ${ORDER_DOC_KIND_LABEL[form.kind]} – ${form.title}`);
              },
              'Đã gửi đề nghị đóng dấu và phiếu duyệt.',
              'Không tạo được đề nghị.'
            )
          }
        />
      )}
      {mode === 'OUT' && (
        <OutgoingForm
          busy={busy}
          onSubmit={(form) =>
            act(
              async () => {
                const draft = {
                  id: officeId('OUT'),
                  entity: contract.entity,
                  docDate: form.docDate,
                  signerName: form.signerName,
                  signerUid: '',
                  recipient: form.recipient,
                  summary: `${contract.code}: ${form.summary}`,
                  libraryFileId: '',
                  libraryTitle: '',
                  note: ''
                };
                const issue = outgoingIssue(draft);
                if (issue) throw new Error(issue);
                await saveOfficeDoc({ ...buildOutgoing(draft, { uid, name: actor }, new Date().toISOString()), ...orderLink(contract, form.kind) });
              },
              'Đã lưu nháp văn bản đi. Bấm Gửi duyệt khi sẵn sàng.',
              'Không lưu được văn bản đi.'
            )
          }
        />
      )}
      {mode === 'IN' && manager && (
        <IncomingForm
          busy={busy}
          onSubmit={(form) =>
            act(
              async () => {
                const inputDoc = {
                  id: officeId('IN'),
                  entity: contract.entity,
                  year: form.receivedOn.slice(0, 4),
                  seq: 0,
                  receivedOn: form.receivedOn,
                  docNo: form.docNo,
                  sender: form.sender,
                  summary: `${contract.code}: ${form.summary}`,
                  docType: form.docType,
                  urgency: 'THUONG' as const,
                  secrecy: 'THUONG' as const,
                  assigneeUid: '',
                  assigneeName: '',
                  dueOn: '',
                  libraryFileId: '',
                  libraryTitle: '',
                  note: ''
                };
                const issue = incomingIssue(inputDoc);
                if (issue) throw new Error(issue);
                const link = orderLink(contract, form.kind);
                await registerIncoming(inputDoc, { uid, name: actor }, new Date().toISOString(), { ...link });
              },
              'Đã vào sổ văn bản đến.',
              'Không vào sổ được.'
            )
          }
        />
      )}
    </Block>
  );
}

function KindPick({ value, onChange }: { value: OrderDocKind; onChange: (v: OrderDocKind) => void }) {
  return (
    <Field label="Chứng từ của đơn">
      <select className={input} value={value} onChange={(e) => onChange(e.target.value as OrderDocKind)}>
        {ORDER_DOC_KINDS.map((k) => (
          <option key={k} value={k}>
            {ORDER_DOC_KIND_LABEL[k]}
          </option>
        ))}
      </select>
    </Field>
  );
}

function SealRequestForm({
  seals,
  busy,
  code,
  onSubmit
}: {
  seals: SealRecord[];
  busy: boolean;
  code: string;
  onSubmit: (form: { sealId: string; kind: OrderDocKind; title: string; pages: number; copies: number; reason: string }) => Promise<void>;
}) {
  const [sealId, setSealId] = useState('');
  const [kind, setKind] = useState<OrderDocKind>('HOP_DONG');
  const [title, setTitle] = useState('');
  const [pages, setPages] = useState(1);
  const [copies, setCopies] = useState(2);
  const [reason, setReason] = useState('');
  if (!seals.length) return <p className="text-slate-500">Chưa có con dấu nào trong danh mục của pháp nhân. Văn phòng thêm dấu ở Mục 26.</p>;
  return (
    <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-2">
      <Field label="Con dấu">
        <select className={input} value={sealId} onChange={(e) => setSealId(e.target.value)}>
          <option value="">Chọn dấu</option>
          {seals.map((s) => (
            <option key={s.id} value={s.id}>
              {s.summary} (giữ: {s.keeperName})
            </option>
          ))}
        </select>
      </Field>
      <KindPick value={kind} onChange={setKind} />
      <Field label="Tên văn bản">
        <input className={input} value={title} placeholder={`Ví dụ: Hợp đồng ${code}`} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Số trang">
          <input type="number" min={1} className={input} value={pages} onChange={(e) => setPages(Number(e.target.value))} />
        </Field>
        <Field label="Số bản">
          <input type="number" min={1} className={input} value={copies} onChange={(e) => setCopies(Number(e.target.value))} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Lý do">
          <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <button type="button" className={primary} disabled={busy || !title.trim()} onClick={() => void onSubmit({ sealId, kind, title: title.trim(), pages, copies, reason })}>
          Gửi đề nghị đóng dấu
        </button>
      </div>
    </div>
  );
}

function OutgoingForm({
  busy,
  onSubmit
}: {
  busy: boolean;
  onSubmit: (form: { kind: OrderDocKind; docDate: string; recipient: string; signerName: string; summary: string }) => Promise<void>;
}) {
  const [kind, setKind] = useState<OrderDocKind>('BB_NGHIEM_THU');
  const [docDate, setDocDate] = useState(todayIso());
  const [recipient, setRecipient] = useState('');
  const [signerName, setSignerName] = useState('');
  const [summary, setSummary] = useState('');
  return (
    <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-2">
      <KindPick value={kind} onChange={setKind} />
      <Field label="Ngày văn bản">
        <input type="date" className={input} value={docDate} onChange={(e) => setDocDate(e.target.value)} />
      </Field>
      <Field label="Nơi nhận">
        <input className={input} value={recipient} onChange={(e) => setRecipient(e.target.value)} />
      </Field>
      <Field label="Người ký">
        <input className={input} value={signerName} onChange={(e) => setSignerName(e.target.value)} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Trích yếu">
          <input className={input} value={summary} onChange={(e) => setSummary(e.target.value)} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <button type="button" className={primary} disabled={busy} onClick={() => void onSubmit({ kind, docDate, recipient, signerName, summary })}>
          Lưu nháp văn bản đi
        </button>
      </div>
    </div>
  );
}

function IncomingForm({
  busy,
  onSubmit
}: {
  busy: boolean;
  onSubmit: (form: { kind: OrderDocKind; receivedOn: string; docNo: string; sender: string; summary: string; docType: DocType }) => Promise<void>;
}) {
  const [kind, setKind] = useState<OrderDocKind>('PO');
  const [receivedOn, setReceivedOn] = useState(todayIso());
  const [docNo, setDocNo] = useState('');
  const [sender, setSender] = useState('');
  const [summary, setSummary] = useState('');
  const [docType, setDocType] = useState<DocType>('CV');
  return (
    <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-2">
      <KindPick value={kind} onChange={setKind} />
      <Field label="Ngày đến">
        <input type="date" className={input} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
      </Field>
      <Field label="Số, ký hiệu văn bản">
        <input className={input} value={docNo} onChange={(e) => setDocNo(e.target.value)} />
      </Field>
      <Field label="Nơi gửi">
        <input className={input} value={sender} onChange={(e) => setSender(e.target.value)} />
      </Field>
      <Field label="Loại văn bản">
        <select className={input} value={docType} onChange={(e) => setDocType(e.target.value as DocType)}>
          {(Object.keys(DOC_TYPE_LABEL) as DocType[]).map((k) => (
            <option key={k} value={k}>
              {DOC_TYPE_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Trích yếu">
        <input className={input} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </Field>
      <div className="sm:col-span-2">
        <button type="button" className={primary} disabled={busy} onClick={() => void onSubmit({ kind, receivedOn, docNo, sender, summary, docType })}>
          Vào sổ đến
        </button>
      </div>
    </div>
  );
}

interface ItemDraft {
  key: string;
  label: string;
  on: boolean;
  form: 'GOC' | 'SAO' | 'DIEN_TU';
  copies: number;
}

function ArchiveBlock({
  contract,
  who,
  busy,
  run,
  archive,
  sales,
  office
}: SectionProps & { archive: DeptDoc | null; sales: boolean; office: boolean }) {
  const [items, setItems] = useState<ItemDraft[]>(() => {
    const prev = Array.isArray(archive?.items) ? (archive!.items as ItemDraft[]) : [];
    if (prev.length) return prev.map((i) => ({ ...i, on: true }));
    return ARCHIVE_CHECKLIST.map((c) => ({ key: c.key, label: c.label, on: true, form: 'GOC', copies: 1 }));
  });
  const [extra, setExtra] = useState('');
  const [note, setNote] = useState('');
  const [location, setLocation] = useState('');
  const [electronicRef, setElectronicRef] = useState('');
  const [years, setYears] = useState(ARCHIVE_DEFAULT_YEARS);
  const [reason, setReason] = useState('');
  const status = archive ? String(archive.status) : '';
  const closed = ARCHIVE_CONTRACT_STATUSES.includes(contract.status || '');
  const canHand = sales && closed && (!archive || status === 'RETURNED');
  const canReceive = office && status === 'HANDED' && archive?.handedByUid !== who.uid;
  const saved = Array.isArray(archive?.items) ? (archive!.items as ItemDraft[]) : [];

  return (
    <Block title="Lưu trữ hồ sơ đơn" step="Kết thúc đơn, văn thư lưu trữ">
      {!archive && !closed && <p className="text-slate-500">Khi hợp đồng hoàn thành, thanh lý hoặc chấm dứt, Kinh doanh bàn giao bộ hồ sơ cho Văn phòng lưu.</p>}
      {archive && (
        <div className="space-y-1">
          <Badge text={ARCHIVE_STATUS_LABEL[status] || status} tone={toneOf(status)} />
          <p>
            {String(archive.handedBy || '')} bàn giao lúc {vnTime(archive.handedAt)}
            {archive.handoverNote ? `: ${String(archive.handoverNote)}` : ''}
          </p>
          {status === 'RETURNED' && <p className="text-rose-700">Văn phòng trả lại: {String(archive.returnReason || '')}</p>}
          {status === 'ARCHIVED' && (
            <p>
              Nơi lưu: <b>{String(archive.location)}</b>
              {archive.electronicRef ? ` · Bản điện tử: ${String(archive.electronicRef)}` : ''} · Lưu {String(archive.retentionYears)} năm, đến{' '}
              {String(archive.retainUntil)} · {String(archive.archivedBy)} nhận lúc {vnTime(archive.archivedAt)}
            </p>
          )}
          <ul className="list-disc pl-5">
            {saved.map((i) => (
              <li key={i.key}>
                {i.label} — {ARCHIVE_FORM_LABEL[i.form] || i.form}, {i.copies} bản
              </li>
            ))}
          </ul>
        </div>
      )}
      {canHand && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-2">
          <p className="font-semibold">Danh mục hồ sơ bàn giao (bỏ chọn mục không có)</p>
          {items.map((item, idx) => (
            <div key={item.key} className="flex flex-wrap items-center gap-2">
              <label className="flex min-w-[220px] flex-1 items-center gap-1">
                <input
                  type="checkbox"
                  checked={item.on}
                  onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, on: e.target.checked } : x)))}
                />
                {item.label}
              </label>
              <select
                aria-label={`Hình thức ${item.label}`}
                className="rounded-lg border border-slate-300 px-1 py-1"
                value={item.form}
                onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, form: e.target.value as ItemDraft['form'] } : x)))}
              >
                {Object.entries(ARCHIVE_FORM_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Số bản ${item.label}`}
                type="number"
                min={1}
                className="w-16 rounded-lg border border-slate-300 px-1 py-1"
                value={item.copies}
                onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, copies: Number(e.target.value) } : x)))}
              />
            </div>
          ))}
          <div className="flex gap-2">
            <input className={input} placeholder="Thêm hồ sơ khác" value={extra} onChange={(e) => setExtra(e.target.value)} />
            <button
              type="button"
              className={ghost}
              disabled={!extra.trim()}
              onClick={() => {
                setItems([...items, { key: `x${items.length + 1}`, label: extra.trim(), on: true, form: 'GOC', copies: 1 }]);
                setExtra('');
              }}
            >
              Thêm
            </button>
          </div>
          <Field label="Ghi chú">
            <input className={input} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={() =>
              void run(
                {
                  action: 'archiveHandover',
                  contractId: contract.id,
                  items: items.filter((i) => i.on).map(({ key, label, form, copies }) => ({ key, label, form, copies })),
                  note,
                  ifMatch: archive?.updatedAt
                },
                'Đã bàn giao hồ sơ đơn cho P. Văn phòng.'
              )
            }
          >
            Bàn giao hồ sơ cho Văn phòng
          </button>
        </div>
      )}
      {canReceive && (
        <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-3">
          <Field label="Nơi lưu (tủ, kệ, hộp)">
            <input className={input} value={location} onChange={(e) => setLocation(e.target.value)} />
          </Field>
          <Field label="Bản điện tử (mã, thư mục)">
            <input className={input} value={electronicRef} onChange={(e) => setElectronicRef(e.target.value)} />
          </Field>
          <Field label="Hạn lưu (năm)">
            <input type="number" min={1} className={input} value={years} onChange={(e) => setYears(Number(e.target.value))} />
          </Field>
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <button
              type="button"
              className={primary}
              disabled={busy}
              onClick={() =>
                void run(
                  { action: 'archiveReceive', contractId: contract.id, decision: 'ACCEPT', location, electronicRef, retentionYears: years, ifMatch: archive?.updatedAt },
                  'Đã nhận và lưu hồ sơ đơn.'
                )
              }
            >
              Nhận, lưu hồ sơ
            </button>
          </div>
          <div className="sm:col-span-3">
            <Field label="Thiếu hồ sơ nào thì ghi và trả lại">
              <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
          <div>
            <button
              type="button"
              className={danger}
              disabled={busy}
              onClick={() =>
                void run({ action: 'archiveReceive', contractId: contract.id, decision: 'RETURN', reason, ifMatch: archive?.updatedAt }, 'Đã trả lại để Kinh doanh bổ sung.')
              }
            >
              Trả lại
            </button>
          </div>
        </div>
      )}
    </Block>
  );
}
