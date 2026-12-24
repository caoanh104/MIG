import React, { useEffect, useState } from 'react';
import type { ERPEmployee, ERPUserAccount } from '../../../types/erp';
import {
  CANDIDATE_STAGES,
  candidateIssue,
  deptHeadIds,
  samePerson,
  hrDocId,
  hrStatusLabel,
  hrTitle,
  makeHrDoc,
  recruitIssue,
  scoreIssue,
  touchHrDoc,
  type HrDoc,
  type HrEntity
} from '../../../utils/hrOffice';
import { Field, ghostBtn, inputCls, Pill, primaryBtn } from './ui';

interface Props {
  rows: HrDoc[];
  entity: HrEntity;
  dept: string;
  uid: string;
  profileId?: string;
  manager: boolean;
  people: ERPUserAccount[];
  onSave: (doc: HrDoc | HrDoc[], summary: string) => Promise<void>;
  onSubmit: (doc: HrDoc) => Promise<void>;
  onHire: (candidate: HrDoc, form: { fullName: string; degree: ERPEmployee['degree']; position: string; department: string; phone: string; email: string }) => Promise<void>;
  onError: (message: string) => void;
}

const degrees: ERPEmployee['degree'][] = ['Kỹ sư', 'Cử nhân', 'Thạc sĩ', 'Tiến sĩ', 'Chuyên viên / KTV'];

export function RecruitTab({ rows, entity, dept, uid, profileId = '', manager, people, onSave, onSubmit, onHire, onError }: Props) {
  const mine = (id: string) => samePerson(id, uid, profileId);
  const requests = rows.filter((row) => row.kind === 'REQ').sort((a, b) => b.up.localeCompare(a.up));
  const [openId, setOpenId] = useState<string | null>(requests[0]?.id || null);
  const [title, setTitle] = useState('');
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!openId && requests[0]) setOpenId(requests[0].id);
  }, [openId, requests]);
  const request = requests.find((row) => row.id === openId) || null;
  const candidates = request ? rows.filter((row) => row.kind === 'CAN' && row.body.ref === request.id) : [];

  const create = async () => {
    const issue = recruitIssue(title, qty, reason);
    if (issue) return onError(issue);
    setBusy(true);
    try {
      const heads = deptHeadIds(people, dept).filter((id) => !mine(id));
      await onSave(makeHrDoc({
        kind: 'REQ', entity, status: 'D', dept, owner: uid, by: uid, viewers: heads, title: title.trim(), note: description.trim(),
        body: { qty, reason: reason.trim() }
      }), `Lập yêu cầu tuyển ${title.trim()}`);
      setTitle(''); setReason(''); setDescription('');
    } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <div className="space-y-3">
        <form className="space-y-2 rounded-xl border border-slate-200 p-3" onSubmit={(event) => { event.preventDefault(); void create(); }}>
          <p className="text-xs font-bold text-slate-800">Yêu cầu tuyển dụng</p>
          <Field label="Vị trí"><input className={inputCls} value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
          <Field label="Số lượng"><input className={inputCls} type="number" min={1} max={500} value={qty} onChange={(event) => setQty(Number(event.target.value))} /></Field>
          <Field label="Lý do"><input className={inputCls} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
          <Field label="Mô tả"><textarea className={inputCls} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
          <button className={primaryBtn} disabled={busy} type="submit">Lưu nháp</button>
        </form>
        <ul className="space-y-1">
          {requests.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => setOpenId(row.id)} className={`w-full rounded-lg border px-3 py-2 text-left text-xs ${row.id === openId ? 'border-rose-300 bg-rose-50' : 'border-slate-200'}`}>
                <span className="font-semibold">{hrTitle(row)}</span>
                <span className="mt-1 block text-slate-500">{hrStatusLabel('REQ', row.status)} · {String(row.body.qty || '')} người</span>
              </button>
            </li>
          ))}
          {!requests.length && <li className="text-xs text-slate-500">Chưa có yêu cầu nào trong phạm vi bạn được xem.</li>}
        </ul>
      </div>
      <div className="space-y-4">
        {request && (
          <RequestDetail
            request={request}
            candidates={candidates}
            interviews={rows.filter((row) => row.kind === 'INT')}
            manager={manager}
            uid={uid}
            profileId={profileId}
            people={people}
            busy={busy}
            setBusy={setBusy}
            onSave={onSave}
            onSubmit={onSubmit}
            onHire={onHire}
            onError={onError}
          />
        )}
        <AssignedInterviews rows={rows} requests={requests} uid={uid} profileId={profileId} manager={manager} people={people} busy={busy} setBusy={setBusy} onSave={onSave} onHire={onHire} onError={onError} />
      </div>
    </div>
  );
}

function AssignedInterviews({
  rows, requests, uid, profileId = '', manager, people, busy, setBusy, onSave, onHire, onError
}: {
  rows: HrDoc[];
  requests: HrDoc[];
  uid: string;
  profileId?: string;
  manager: boolean;
  people: ERPUserAccount[];
  busy: boolean;
  setBusy: (value: boolean) => void;
  onSave: Props['onSave'];
  onHire: Props['onHire'];
  onError: Props['onError'];
}) {
  const requestIds = new Set(requests.map((row) => row.id));
  const mine = (id: string) => samePerson(id, uid, profileId);
  const assigned = rows.filter((row) => row.kind === 'CAN' && row.viewers.some(mine) && !requestIds.has(String(row.body.ref || '')));
  if (!assigned.length) return null;
  return (
    <section className="space-y-2">
      <h4 className="text-sm font-bold text-slate-900">Hồ sơ được giao phỏng vấn</h4>
      <p className="text-xs text-slate-500">Bạn được mời chấm các hồ sơ này dù không thấy yêu cầu tuyển của phòng khác.</p>
      {assigned.map((candidate) => (
        <CandidateCard
          key={candidate.id}
          candidate={candidate}
          interviews={rows.filter((row) => row.kind === 'INT' && row.body.ref === candidate.id)}
          manager={manager}
          uid={uid}
          profileId={profileId}
          people={people}
          busy={busy}
          setBusy={setBusy}
          hiring={false}
          onHireOpen={() => undefined}
          onSave={onSave}
          onHire={onHire}
          onError={onError}
        />
      ))}
    </section>
  );
}

function RequestDetail({
  request, candidates, interviews, manager, uid, profileId = '', people, busy, setBusy, onSave, onSubmit, onHire, onError
}: {
  request: HrDoc;
  candidates: HrDoc[];
  interviews: HrDoc[];
  manager: boolean;
  uid: string;
  profileId?: string;
  people: ERPUserAccount[];
  busy: boolean;
  setBusy: (value: boolean) => void;
  onSave: Props['onSave'];
  onSubmit: Props['onSubmit'];
  onHire: Props['onHire'];
  onError: Props['onError'];
}) {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [source, setSource] = useState('Giới thiệu');
  const [cvLink, setCvLink] = useState('');
  const [hireId, setHireId] = useState<string | null>(null);

  const addCandidate = async () => {
    const issue = candidateIssue(name, contact, cvLink);
    if (issue) return onError(issue);
    setBusy(true);
    try {
      await onSave(makeHrDoc({
        kind: 'CAN', entity: request.entity, status: 'N', dept: request.dept, by: uid, title: name.trim(),
        body: { ref: request.id, contact: contact.trim(), source: source.trim(), cvLink: cvLink.trim() }
      }), `Thêm ứng viên cho ${hrTitle(request)}`);
      setName(''); setContact(''); setCvLink('');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">{hrTitle(request)}</h4>
          <p className="text-xs text-slate-500">{String(request.body.reason || '')} · {String(request.body.qty || '')} người</p>
        </div>
        <div className="flex gap-2">
          <Pill>{hrStatusLabel('REQ', request.status)}</Pill>
          {(request.status === 'D' || request.status === 'P') && (samePerson(request.owner, uid, profileId) || manager) && (
            <button type="button" className={primaryBtn} disabled={busy} onClick={() => { setBusy(true); onSubmit(request).finally(() => setBusy(false)); }}>{request.status === 'P' ? 'Gửi lại tờ trình' : 'Gửi duyệt'}</button>
          )}
        </div>
      </div>
      {request.body.note ? <p className="whitespace-pre-wrap text-xs text-slate-700">{String(request.body.note)}</p> : null}
      {manager && request.status === 'A' && (
        <form className="grid gap-2 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void addCandidate(); }}>
          <Field label="Họ tên ứng viên"><input className={inputCls} value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <Field label="Liên hệ"><input className={inputCls} value={contact} onChange={(event) => setContact(event.target.value)} /></Field>
          <Field label="Nguồn"><input className={inputCls} value={source} onChange={(event) => setSource(event.target.value)} /></Field>
          <Field label="Liên kết CV"><input className={inputCls} value={cvLink} placeholder="https://" onChange={(event) => setCvLink(event.target.value)} /></Field>
          <button className={ghostBtn} disabled={busy} type="submit">Thêm hồ sơ ứng viên</button>
        </form>
      )}
      {request.status !== 'A' && manager && <p className="text-xs text-slate-500">Hồ sơ ứng viên mở sau khi yêu cầu được duyệt.</p>}
      <div className="space-y-3">
        {candidates.map((candidate) => (
          <CandidateCard
            key={candidate.id}
            candidate={candidate}
            interviews={interviews.filter((row) => row.body.ref === candidate.id)}
            manager={manager}
            uid={uid}
            profileId={profileId}
            people={people}
            busy={busy}
            setBusy={setBusy}
            hiring={hireId === candidate.id}
            onHireOpen={() => setHireId(candidate.id)}
            onSave={onSave}
            onHire={onHire}
            onError={onError}
          />
        ))}
      </div>
    </div>
  );
}

function CandidateCard({
  candidate, interviews, manager, uid, profileId = '', people, busy, setBusy, hiring, onHireOpen, onSave, onHire, onError
}: {
  candidate: HrDoc;
  interviews: HrDoc[];
  manager: boolean;
  uid: string;
  profileId?: string;
  people: ERPUserAccount[];
  busy: boolean;
  setBusy: (value: boolean) => void;
  hiring: boolean;
  onHireOpen: () => void;
  onSave: Props['onSave'];
  onHire: Props['onHire'];
  onError: Props['onError'];
}) {
  const [when, setWhen] = useState('');
  const [place, setPlace] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [fullName, setFullName] = useState(hrTitle(candidate));
  const [degree, setDegree] = useState<ERPEmployee['degree']>('Kỹ sư');
  const [position, setPosition] = useState('');
  const [department, setDepartment] = useState('');
  const [phone, setPhone] = useState(String(candidate.body.contact || ''));
  const [email, setEmail] = useState('');
  const mine = (id: string) => samePerson(id, uid, profileId);
  const canScore = manager || candidate.viewers.some(mine) || interviews.some((row) => row.viewers.some(mine));

  const addInterview = async () => {
    if (!when) return onError('Chọn thời gian phỏng vấn.');
    if (!picked.length) return onError('Chọn người phỏng vấn.');
    setBusy(true);
    try {
      const names = people.filter((person) => picked.includes(person.id)).map((person) => person.fullName);
      const interviewId = hrDocId();
      const viewers = Array.from(new Set([...candidate.viewers, ...picked]));
      await onSave([
        makeHrDoc({
          id: interviewId, kind: 'INT', entity: candidate.entity, status: 'O', dept: candidate.dept, by: uid, viewers: picked,
          title: `Phỏng vấn ${hrTitle(candidate)}`,
          body: { ref: candidate.id, at: when, place, names, score: null, comment: '' }
        }),
        touchHrDoc(candidate, { viewers, body: { ...candidate.body } })
      ], `Đặt lịch phỏng vấn ${hrTitle(candidate)}`);
      setPicked([]);
    } finally { setBusy(false); }
  };

  return (
    <article className="space-y-2 rounded-lg border border-slate-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{hrTitle(candidate)}</p>
          <p className="text-xs text-slate-500">{String(candidate.body.contact || '')} · {String(candidate.body.source || '')}</p>
          {/^https?:\/\//i.test(String(candidate.body.cvLink || '')) ? <a className="text-xs text-rose-700 underline" href={String(candidate.body.cvLink).trim()} target="_blank" rel="noreferrer noopener">Mở CV</a> : null}
        </div>
        {manager ? (
          <select className={inputCls} style={{ width: 140 }} value={candidate.status} onChange={(event) => { setBusy(true); onSave(touchHrDoc(candidate, { status: event.target.value }), `Chuyển ${hrTitle(candidate)} sang ${hrStatusLabel('CAN', event.target.value)}`).finally(() => setBusy(false)); }}>
            {CANDIDATE_STAGES.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
          </select>
        ) : <Pill>{hrStatusLabel('CAN', candidate.status)}</Pill>}
      </div>
      {manager && (
        <div className="grid gap-2 md:grid-cols-2">
          <Field label="Thời gian"><input className={inputCls} type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} /></Field>
          <Field label="Địa điểm"><input className={inputCls} value={place} onChange={(event) => setPlace(event.target.value)} /></Field>
          <Field label="Người phỏng vấn">
            <select className={inputCls} multiple value={picked} onChange={(event) => setPicked(Array.from(event.target.selectedOptions).map((option) => option.value))}>
              {people.filter((person) => person.status === 'ACTIVE' && person.accountKind !== 'CUSTOMER').map((person) => (
                <option key={person.id} value={person.id}>{person.fullName}</option>
              ))}
            </select>
          </Field>
          <div className="self-end"><button type="button" className={ghostBtn} disabled={busy} onClick={() => void addInterview()}>Thêm lịch</button></div>
        </div>
      )}
      {interviews.map((interview) => (
        <InterviewScore
          key={interview.id}
          interview={interview}
          candidateName={hrTitle(candidate)}
          canEdit={canScore && (interview.viewers.some(mine) || manager)}
          busy={busy}
          setBusy={setBusy}
          onSave={onSave}
          onError={onError}
        />
      ))}
      {manager && candidate.status === 'H' && !candidate.body.employeeRecordId && (
        <div>
          {!hiring ? <button type="button" className={primaryBtn} onClick={onHireOpen}>Tạo hồ sơ nhân sự (chờ duyệt Mục 16)</button> : (
            <form className="grid gap-2 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); setBusy(true); onHire(candidate, { fullName, degree, position, department, phone, email }).finally(() => setBusy(false)); }}>
              <Field label="Họ tên"><input className={inputCls} value={fullName} onChange={(event) => setFullName(event.target.value)} required /></Field>
              <Field label="Học vị">
                <select className={inputCls} value={degree} onChange={(event) => setDegree(event.target.value as ERPEmployee['degree'])}>
                  {degrees.map((item) => <option key={item}>{item}</option>)}
                </select>
              </Field>
              <Field label="Chức danh"><input className={inputCls} value={position} onChange={(event) => setPosition(event.target.value)} required /></Field>
              <Field label="Phòng ban"><input className={inputCls} value={department} onChange={(event) => setDepartment(event.target.value)} required /></Field>
              <Field label="Điện thoại"><input className={inputCls} value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
              <Field label="Email"><input className={inputCls} value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
              <p className="md:col-span-2 text-[11px] text-slate-500">Hồ sơ được tạo ở trạng thái chờ duyệt, kèm tờ trình Mục 16. Không kích hoạt nhân sự khi chưa có phê duyệt.</p>
              <button className={primaryBtn} disabled={busy} type="submit">Gửi hồ sơ chờ duyệt</button>
            </form>
          )}
        </div>
      )}
      {candidate.body.employeeRecordId ? <p className="text-xs text-emerald-700">Đã trình hồ sơ nhân sự {String(candidate.body.employeeCode || candidate.body.employeeRecordId)}.</p> : null}
    </article>
  );
}

function InterviewScore({
  interview, candidateName, canEdit, busy, setBusy, onSave, onError
}: {
  interview: HrDoc;
  candidateName: string;
  canEdit: boolean;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onSave: Props['onSave'];
  onError: Props['onError'];
}) {
  const stored = typeof interview.body.score === 'number' ? interview.body.score : 0;
  const [score, setScore] = useState(stored);
  const [comment, setComment] = useState(String(interview.body.comment || ''));
  const save = async () => {
    const issue = scoreIssue(score);
    if (issue) return onError(issue);
    setBusy(true);
    try {
      await onSave(touchHrDoc(interview, { body: { ...interview.body, score, comment: comment.trim() } }), `Nhận xét phỏng vấn ${candidateName}`);
    } finally { setBusy(false); }
  };
  return (
    <div className="rounded-lg bg-slate-50 p-2 text-xs">
      <p>{String(interview.body.at || '')} · {String(interview.body.place || '')} · {(interview.body.names as string[] | undefined)?.join(', ')}</p>
      <p>Điểm: {interview.body.score == null ? 'chưa chấm' : String(interview.body.score)} · {String(interview.body.comment || '')}</p>
      {canEdit && (
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={inputCls} style={{ width: 80 }} type="number" min={0} max={10} step={0.5} value={score} onChange={(event) => setScore(Number(event.target.value))} />
          <input className={inputCls} style={{ flex: 1 }} placeholder="Nhận xét" value={comment} onChange={(event) => setComment(event.target.value)} />
          <button type="button" className={ghostBtn} disabled={busy} onClick={() => void save()}>Lưu điểm</button>
        </div>
      )}
    </div>
  );
}
