import React, { useState } from 'react';
import { Modal } from '../../common/Modal';
import { X } from 'lucide-react';
import type { ERPEmployee } from '../../../types/erp';
import { EmployeeDossierPanel } from './EmployeeDossierPanel';
import {
  EmployeeHr,
  EmployeePrivate,
  GENDERS,
  LABOUR_BOOK_DEFAULTS,
  PART_TIME_CONTRACT,
  isPartTimeContract,
  labourDepartments,
  partTimeMonths,
  partTimeType,
  suggestContractExpiry,
  LabourAnnex,
  LabourRaise,
  hrFieldIssues,
  personalFieldIssues
} from '../../../utils/labourBook';

const INPUT = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const LABEL = 'mb-1 block text-[11px] font-semibold text-slate-600';

export interface LabourDraft {
  employee: ERPEmployee;
  priv: EmployeePrivate;
  hr: EmployeeHr;
}

type Tab = 'personal' | 'papers' | 'files' | 'contracts' | 'pay' | 'end';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'personal', label: 'Cá nhân' },
  { id: 'papers', label: 'CCCD & thuế' },
  { id: 'files', label: 'Hồ sơ' },
  { id: 'contracts', label: 'Hợp đồng' },
  { id: 'pay', label: 'Lương & bảo hiểm' },
  { id: 'end', label: 'Chấm dứt' }
];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

export const LabourBookEditor: React.FC<{
  initial: LabourDraft;
  isNew: boolean;
  readOnly: boolean;
  entityLocked: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (draft: LabourDraft) => void;
  onPublish?: () => void;
}> = ({ initial, isNew, readOnly, entityLocked, saving, onClose, onSubmit, onPublish }) => {
  const [tab, setTab] = useState<Tab>('personal');
  const [employee, setEmployee] = useState(initial.employee);
  const [priv, setPriv] = useState(initial.priv);
  const [hr, setHr] = useState(initial.hr);
  const [issues, setIssues] = useState<string[]>([]);
  const lock = readOnly;

  const setEmp = (patch: Partial<ERPEmployee>) => setEmployee((prev) => ({ ...prev, ...patch }));
  const setPrivField = (patch: Partial<EmployeePrivate>) => setPriv((prev) => ({ ...prev, ...patch }));
  const setHrField = (patch: Partial<EmployeeHr>) => setHr((prev) => ({ ...prev, ...patch }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const nextPriv = {
      ...priv,
      cccdNo: priv.cccdNo.replace(/\D/g, ''),
      taxCode: priv.taxCode.replace(/\D/g, ''),
      entity: employee.entity,
      profileId: employee.profileId ?? '',
      employeeId: employee.id,
      id: employee.id
    };
    const nextHr = {
      ...hr,
      entity: employee.entity,
      profileId: employee.profileId ?? '',
      employeeId: employee.id,
      id: employee.id,
      annexes: hr.annexes.filter((row) => row.no || row.signDate || row.content).slice(0, 30),
      raises: hr.raises.filter((row) => row.amount > 0 || row.decision.trim()).slice(0, 30)
    };
    const requiredIssues = [
      !employee.fullName.trim() ? 'Cần họ và tên.' : '',
      !employee.position.trim() ? 'Cần chức danh.' : '',
      !employee.department.trim() ? 'Cần bộ phận.' : ''
    ].filter(Boolean);
    const found = [...requiredIssues, ...personalFieldIssues(employee, nextPriv), ...hrFieldIssues(nextHr)];
    setIssues(found);
    if (found.length > 0 || lock) return;
    onSubmit({ employee, priv: nextPriv, hr: nextHr });
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <form onSubmit={submit} className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3 text-white">
          <div>
            <h4 className="text-sm font-bold">{lock ? 'Xem sổ lao động' : isNew ? 'Thêm hồ sơ lao động' : 'Sổ quản lý lao động'}</h4>
            <p className="text-[11px] text-slate-300">{employee.fullName || 'Hồ sơ mới'} · {employee.code}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-3 py-2">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${tab === item.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="space-y-3 overflow-y-auto p-4 text-xs">
          {lock && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
              Phòng Tài chính – Kế toán được xem để đối chiếu. Không sửa và không xuất file.
            </p>
          )}
          {tab === 'personal' && (
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Họ và tên">
                <input required={!lock} disabled={lock} className={INPUT} value={employee.fullName} onChange={(e) => setEmp({ fullName: e.target.value })} maxLength={200} />
              </Field>
              <Field label="Mã nhân sự">
                <input disabled={lock || !isNew} className={INPUT} value={employee.code} onChange={(e) => setEmp({ code: e.target.value })} maxLength={64} />
              </Field>
              <Field label="Giới tính">
                <select disabled={lock} className={INPUT} value={employee.gender || ''} onChange={(e) => setEmp({ gender: e.target.value as ERPEmployee['gender'] })}>
                  <option value="">Chưa chọn</option>
                  {GENDERS.map((gender) => <option key={gender} value={gender}>{gender}</option>)}
                </select>
              </Field>
              <Field label="Quốc tịch">
                <input disabled={lock} className={INPUT} value={employee.nationality || ''} onChange={(e) => setEmp({ nationality: e.target.value })} maxLength={64} />
              </Field>
              <Field label="Số điện thoại">
                <input disabled={lock} className={INPUT} value={employee.phone} onChange={(e) => setEmp({ phone: e.target.value })} maxLength={32} />
              </Field>
              <Field label="Email">
                <input disabled={lock} className={INPUT} value={employee.email} onChange={(e) => setEmp({ email: e.target.value })} maxLength={200} />
              </Field>
              <Field label="Học vị (phục vụ gom nhóm, không in trong sổ)">
                <select disabled={lock} className={INPUT} value={employee.degree} onChange={(e) => setEmp({ degree: e.target.value as ERPEmployee['degree'] })}>
                  {['Tiến sĩ', 'Thạc sĩ', 'Kỹ sư', 'Cử nhân', 'Chuyên viên / KTV'].map((degree) => <option key={degree}>{degree}</option>)}
                </select>
              </Field>
              <Field label="Pháp nhân">
                <select disabled={lock || entityLocked} className={INPUT} value={employee.entity} onChange={(e) => setEmp({ entity: e.target.value as ERPEmployee['entity'] })}>
                  <option value="MIG">MIG</option>
                  <option value="MVN">MVN</option>
                  <option value="MSG">MSG</option>
                </select>
              </Field>
              <Field label="Chức danh">
                <input required={!lock} disabled={lock} className={INPUT} value={employee.position} onChange={(e) => setEmp({ position: e.target.value })} />
              </Field>
              <Field label="Bộ phận">
                <select required={!lock} disabled={lock} className={INPUT} value={employee.department} onChange={(e) => setEmp({ department: e.target.value })}>
                  <option value="">Chọn bộ phận</option>
                  {departmentOptions(employee.entity, employee.department).map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </Field>
              <Field label="Trình độ chuyên môn kỹ thuật">
                <input disabled={lock} className={INPUT} value={employee.qualification || ''} onChange={(e) => setEmp({ qualification: e.target.value })} maxLength={300} />
              </Field>
              <Field label="Bậc trình độ kỹ năng nghề">
                <input disabled={lock} className={INPUT} value={employee.skillLevel || ''} onChange={(e) => setEmp({ skillLevel: e.target.value })} maxLength={64} />
              </Field>
            </div>
          )}
          {tab === 'papers' && (
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Ngày tháng năm sinh">
                <input disabled={lock} type="date" className={INPUT} value={priv.dateOfBirth} onChange={(e) => setPrivField({ dateOfBirth: e.target.value })} />
              </Field>
              <Field label="Nơi thường trú">
                <input disabled={lock} className={INPUT} value={priv.permanentAddress} onChange={(e) => setPrivField({ permanentAddress: e.target.value })} maxLength={500} />
              </Field>
              <Field label="Chỗ ở hiện nay" >
                <input disabled={lock} className={`${INPUT} md:col-span-2`} value={priv.currentAddress} onChange={(e) => setPrivField({ currentAddress: e.target.value })} maxLength={500} />
              </Field>
              <Field label="Số CCCD">
                <input disabled={lock} className={INPUT} inputMode="numeric" value={priv.cccdNo} onChange={(e) => setPrivField({ cccdNo: e.target.value })} />
              </Field>
              <Field label="Ngày cấp CCCD">
                <input disabled={lock} type="date" className={INPUT} value={priv.cccdIssueDate} onChange={(e) => setPrivField({ cccdIssueDate: e.target.value })} />
              </Field>
              <Field label="Nơi cấp CCCD">
                <input disabled={lock} className={INPUT} value={priv.cccdIssuePlace} onChange={(e) => setPrivField({ cccdIssuePlace: e.target.value })} maxLength={200} />
              </Field>
              <Field label="Mã số thuế">
                <input disabled={lock} className={INPUT} inputMode="numeric" value={priv.taxCode} onChange={(e) => setPrivField({ taxCode: e.target.value })} />
                <span className="mt-1 block text-[11px] text-slate-500">Nhận 10, 12 hoặc 13 chữ số. Mã số thuế cá nhân hiện nay thường trùng số CCCD 12 số.</span>
              </Field>
              <Field label="Ngày đăng ký thuế">
                <input disabled={lock} type="date" className={INPUT} value={priv.taxRegDate} onChange={(e) => setPrivField({ taxRegDate: e.target.value })} />
              </Field>
              <Field label="Nơi đăng ký thuế">
                <input disabled={lock} className={INPUT} value={priv.taxRegPlace} onChange={(e) => setPrivField({ taxRegPlace: e.target.value })} maxLength={200} />
              </Field>
            </div>
          )}
          {tab === 'files' && (
            employee.id ? (
              <EmployeeDossierPanel
                employeeId={employee.id}
                entity={employee.entity}
                canWrite={!lock}
              />
            ) : (
              <p className="text-xs text-slate-500">Hãy lưu hồ sơ nhân viên trước khi tải giấy tờ.</p>
            )
          )}
          {tab === 'contracts' && (
            <div className="space-y-4">
              <ContractTrio title="Hợp đồng dịch vụ" prefix="Số HĐDV" value={hr.serviceContract} disabled={lock} onChange={(serviceContract) => setHrField({ serviceContract })} />
              <ContractTrio title="Thử việc" prefix="Số HĐTV" value={hr.probation} disabled={lock} onChange={(probation) => setHrField({ probation })} />
              <TypedContract title="Hợp đồng lao động ký lần đầu" value={hr.contract1} disabled={lock} onChange={(contract1) => setHrField({ contract1 })} />
              <TypedContract title="Hợp đồng lao động lần 2" value={hr.contract2} disabled={lock} onChange={(contract2) => setHrField({ contract2 })} />
              <TypedContract title="Hợp đồng lao động lần 3" value={hr.contract3} disabled={lock} onChange={(contract3) => setHrField({ contract3 })} />
              <p className="text-[11px] text-slate-500">Hợp đồng xác định thời hạn tự điền ngày hết hạn theo ngày ký, vẫn sửa được. Phụ lục không dùng cho lần ký thứ 3. Không ghi số tiền lương vào nội dung phụ lục.</p>
              <AnnexEditor rows={hr.annexes} disabled={lock} onChange={(annexes) => setHrField({ annexes })} />
            </div>
          )}
          {tab === 'pay' && (
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Mức lương chính (đồng)">
                  <input disabled={lock} type="number" min={0} className={INPUT} value={hr.baseSalary} onChange={(e) => setHrField({ baseSalary: Number(e.target.value) })} />
                </Field>
                <Field label={`${LABOUR_BOOK_DEFAULTS.insuranceSalaryColumn} (đồng)`}>
                  <input disabled={lock} type="number" min={0} className={INPUT} value={hr.insuranceSalary} onChange={(e) => setHrField({ insuranceSalary: Number(e.target.value) })} />
                </Field>
                <Field label="Mã số BHXH">
                  <input disabled={lock} className={INPUT} value={hr.insuranceCode} onChange={(e) => setHrField({ insuranceCode: e.target.value })} maxLength={32} />
                </Field>
                <Field label="Mức đóng (đồng/tháng)">
                  <input disabled={lock} type="number" min={0} className={INPUT} value={hr.insuranceFee} onChange={(e) => setHrField({ insuranceFee: Number(e.target.value) })} />
                </Field>
                <Field label={LABOUR_BOOK_DEFAULTS.insuranceStartColumn}>
                  <input disabled={lock} type="month" className={INPUT} value={hr.insuranceStartMonth} onChange={(e) => setHrField({ insuranceStartMonth: e.target.value })} />
                </Field>
              </div>
              <RaiseEditor rows={hr.raises} disabled={lock} onChange={(raises) => setHrField({ raises })} />
              <p className="text-[11px] text-slate-500">
                {(hr as EmployeeHr & { payIssued?: boolean }).payIssued
                  ? 'Mức lương đang được công bố cho người lao động. Lưu thay đổi sẽ đưa về bản nháp, cần công bố lại.'
                  : 'Mức lương đang là bản nháp. Người lao động chưa thấy số tiền cho đến khi bấm Công bố lương.'}
              </p>
              {!lock && onPublish && !(hr as EmployeeHr & { payIssued?: boolean }).payIssued && (
                <button type="button" disabled={saving} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-60" onClick={onPublish}>
                  Công bố lương
                </button>
              )}
            </div>
          )}
          {tab === 'end' && (
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Thời điểm chấm dứt">
                <input disabled={lock} type="date" className={INPUT} value={hr.termination.date} onChange={(e) => setHrField({ termination: { ...hr.termination, date: e.target.value } })} />
              </Field>
              <Field label="Lý do">
                <input disabled={lock} className={INPUT} value={hr.termination.reason} onChange={(e) => setHrField({ termination: { ...hr.termination, reason: e.target.value } })} maxLength={500} />
              </Field>
            </div>
          )}
          {issues.length > 0 && (
            <ul className="list-disc space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
              {issues.map((issue) => <li key={issue}>{issue}</li>)}
            </ul>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button type="button" onClick={onClose} className="rounded-lg bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Đóng</button>
          {!lock && (
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
              {saving ? 'Đang lưu...' : 'Lưu hồ sơ'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
};

function ContractTrio({
  title,
  prefix,
  value,
  disabled,
  onChange
}: {
  title: string;
  prefix: string;
  value: { no: string; signDate: string; expiryDate: string };
  disabled: boolean;
  onChange: (value: { no: string; signDate: string; expiryDate: string }) => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <h5 className="mb-2 text-xs font-bold text-slate-800">{title}</h5>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={prefix}>
          <input disabled={disabled} className={INPUT} value={value.no} maxLength={64} onChange={(e) => onChange({ ...value, no: e.target.value })} />
        </Field>
        <Field label="Ngày ký">
          <input disabled={disabled} type="date" className={INPUT} value={value.signDate} onChange={(e) => onChange({ ...value, signDate: e.target.value })} />
        </Field>
        <Field label="Ngày hết hạn">
          <input disabled={disabled} type="date" className={INPUT} value={value.expiryDate} onChange={(e) => onChange({ ...value, expiryDate: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

function TypedContract({
  title,
  value,
  disabled,
  onChange
}: {
  title: string;
  value: EmployeeHr['contract1'];
  disabled: boolean;
  onChange: (value: EmployeeHr['contract1']) => void;
}) {
  const selectedType = isPartTimeContract(value.type) ? PART_TIME_CONTRACT : value.type;
  const months = partTimeMonths(value.type);
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <h5 className="mb-2 text-xs font-bold text-slate-800">{title}</h5>
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Loại HĐLĐ">
          <select
            disabled={disabled}
            className={INPUT}
            value={selectedType}
            onChange={(e) => {
              const next = e.target.value === PART_TIME_CONTRACT ? partTimeType(months || 36) : e.target.value;
              onChange(withSuggestedExpiry(value, { type: next }));
            }}
          >
            <option value="">Chưa chọn</option>
            {value.type && !isPartTimeContract(value.type) && !LABOUR_BOOK_DEFAULTS.contractTypes.includes(value.type as (typeof LABOUR_BOOK_DEFAULTS.contractTypes)[number]) && (
              <option value={value.type}>{value.type}</option>
            )}
            {LABOUR_BOOK_DEFAULTS.contractTypes.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </Field>
        {isPartTimeContract(value.type) && (
          <Field label="Thời hạn (tháng)">
            <input
              disabled={disabled}
              type="number"
              min={1}
              max={60}
              className={INPUT}
              value={months ?? 36}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (!Number.isInteger(next) || next < 1 || next > 60) return;
                onChange(withSuggestedExpiry(value, { type: partTimeType(next) }));
              }}
            />
          </Field>
        )}
        <Field label="Số HĐLĐ">
          <input disabled={disabled} className={INPUT} value={value.no} maxLength={64} onChange={(e) => onChange({ ...value, no: e.target.value })} />
        </Field>
        <Field label="Ngày ký">
          <input disabled={disabled} type="date" className={INPUT} value={value.signDate} onChange={(e) => onChange(withSuggestedExpiry(value, { signDate: e.target.value }))} />
        </Field>
        <Field label="Ngày hết hạn">
          <input disabled={disabled || value.type === LABOUR_BOOK_DEFAULTS.indefiniteContractType} type="date" className={INPUT} value={value.type === LABOUR_BOOK_DEFAULTS.indefiniteContractType ? '' : value.expiryDate} onChange={(e) => onChange({ ...value, expiryDate: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

function departmentOptions(entity: ERPEmployee['entity'], current: string): string[] {
  const names = labourDepartments(entity);
  if (current && !names.includes(current)) return [current, ...names];
  return names;
}

function withSuggestedExpiry(current: EmployeeHr['contract1'], patch: Partial<EmployeeHr['contract1']>): EmployeeHr['contract1'] {
  const next = { ...current, ...patch };
  if (next.type === LABOUR_BOOK_DEFAULTS.indefiniteContractType) return { ...next, expiryDate: '' };
  const typeChanged = patch.type !== undefined && patch.type !== current.type;
  const signChanged = patch.signDate !== undefined && patch.signDate !== current.signDate;
  if ((typeChanged || signChanged) && next.signDate) {
    const suggested = suggestContractExpiry(next.type, next.signDate);
    if (suggested) return { ...next, expiryDate: suggested };
  }
  return next;
}

function AnnexEditor({ rows, disabled, onChange }: { rows: LabourAnnex[]; disabled: boolean; onChange: (rows: LabourAnnex[]) => void }) {
  const update = (index: number, patch: Partial<LabourAnnex>) => {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  };
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h5 className="text-xs font-bold text-slate-800">Phụ lục hợp đồng</h5>
        {!disabled && (
          <button type="button" className="text-[11px] font-bold text-blue-700" disabled={rows.length >= 30} onClick={() => onChange([...rows, { no: '', signDate: '', content: '' }])}>
            + Thêm phụ lục
          </button>
        )}
      </div>
      {rows.length === 0 && <p className="text-[11px] text-slate-500">Chưa có phụ lục.</p>}
      {rows.map((row, index) => (
        <div key={index} className="mb-2 grid gap-2 md:grid-cols-[1fr_1fr_2fr_auto]">
          <input disabled={disabled} className={INPUT} placeholder="Số" value={row.no} maxLength={64} onChange={(e) => update(index, { no: e.target.value })} />
          <input disabled={disabled} type="date" className={INPUT} value={row.signDate} onChange={(e) => update(index, { signDate: e.target.value })} />
          <input disabled={disabled} className={INPUT} placeholder="Nội dung" value={row.content} maxLength={1000} onChange={(e) => update(index, { content: e.target.value })} />
          {!disabled && <button type="button" className="text-[11px] font-bold text-red-600" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))}>Xóa</button>}
        </div>
      ))}
    </div>
  );
}

function RaiseEditor({ rows, disabled, onChange }: { rows: LabourRaise[]; disabled: boolean; onChange: (rows: LabourRaise[]) => void }) {
  const update = (index: number, patch: Partial<LabourRaise>) => {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  };
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h5 className="text-xs font-bold text-slate-800">Nâng lương</h5>
        {!disabled && (
          <button type="button" className="text-[11px] font-bold text-blue-700" disabled={rows.length >= 30} onClick={() => onChange([...rows, { amount: 0, decision: '' }])}>
            + Thêm lần nâng
          </button>
        )}
      </div>
      {rows.map((row, index) => (
        <div key={index} className="mb-2 grid gap-2 md:grid-cols-[1fr_2fr_auto]">
          <input disabled={disabled} type="number" min={0} className={INPUT} value={row.amount} onChange={(e) => update(index, { amount: Number(e.target.value) })} />
          <input disabled={disabled} className={INPUT} placeholder="Theo quyết định" value={row.decision} maxLength={200} onChange={(e) => update(index, { decision: e.target.value })} />
          {!disabled && <button type="button" className="text-[11px] font-bold text-red-600" onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))}>Xóa</button>}
        </div>
      ))}
    </div>
  );
}
