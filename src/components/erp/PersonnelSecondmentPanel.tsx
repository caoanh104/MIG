import React, { useMemo, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { vietnamIso } from '../../utils/vietnamYear';
import {
  SECONDMENT_KINDS,
  SECONDMENT_PRINCIPLE,
  blankSecondment,
  canManageSecondments,
  collectSecondments,
  endSecondment,
  entityLabel,
  isSecondmentActive,
  normalizeSecondments,
  secondmentId,
  upsertSecondment,
  validateSecondment,
  type Secondment,
  type SecondmentEntity
} from '../../utils/personnelSecondment';
import {
  DEPARTMENT_CODES,
  DEPARTMENT_LABELS,
  MAX_HOST_DEPARTMENTS,
  effectiveHostDepartmentCodes,
  inferHostDepartmentCodes
} from '../../utils/secondmentDept';
import type { ERPDepartmentCode } from '../../types/erp';

const ENTITIES: SecondmentEntity[] = ['MIG', 'MVN', 'MSG'];
const inputCls = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-xs';
const today = () => vietnamIso();

/** Nhân sự kiêm nhiệm, điều chuyển, biệt phái giữa MIG, MVN, MSG. Lưu trên hồ sơ nhân sự của công ty gốc. */
export const PersonnelSecondmentPanel: React.FC = () => {
  const { employees, currentUser, upsertEmployee } = useERP();
  const canEdit = canManageSecondments(currentUser);
  const rows = useMemo(() => collectSecondments(employees), [employees]);
  const [draft, setDraft] = useState<Secondment | null>(null);
  const [employeeId, setEmployeeId] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  /** Người nhập đã tự chọn phòng nhận: thôi tự suy theo tên phòng. */
  const [deptTouched, setDeptTouched] = useState(false);
  const on = today();
  const shown = rows.filter((r) => showEnded || r.status === 'ACTIVE');

  const startNew = () => {
    setEmployeeId('');
    setErrors([]);
    setDeptTouched(false);
    setDraft(blankSecondment(secondmentId(), on));
  };

  const startEdit = (row: (typeof rows)[number]) => {
    setErrors([]);
    setEmployeeId(row.seed ? '' : row.employeeId || '');
    const touched = row.hostDepartmentCodes !== undefined || row.hostDepartmentCode !== undefined;
    setDeptTouched(touched);
    setDraft(touched ? { ...row, hostDepartmentCodes: effectiveHostDepartmentCodes(row) } : { ...row });
  };

  const pick = (id: string) => {
    setEmployeeId(id);
    const emp = employees.find((e) => e.id === id);
    if (emp && draft) setDraft({ ...draft, personName: emp.fullName, employeeId: emp.id, homeEntity: emp.entity });
  };

  const persist = async (emp: (typeof employees)[number], list: Secondment[]) => {
    await upsertEmployee({ ...emp, secondments: list as unknown as Array<Record<string, unknown>>, updatedAt: new Date().toISOString() });
  };

  const save = async () => {
    if (!draft || !canEdit) return;
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) {
      setErrors(['Chọn người từ danh sách hồ sơ nhân sự. Nếu chưa có hồ sơ, tạo hồ sơ ở Phân hệ 16 trước.']);
      return;
    }
    const current = normalizeSecondments(emp.secondments);
    // Nhiều phòng: lưu mảng + phòng đầu tiên ở hostDepartmentCode cho bản giao diện cũ.
    const codes = deptTouched ? draft.hostDepartmentCodes || [] : inferHostDepartmentCodes(draft.hostUnit, draft.hostEntity);
    const deptFields: Pick<Secondment, 'hostDepartmentCode' | 'hostDepartmentCodes'> = deptTouched || codes.length
      ? { hostDepartmentCodes: codes, hostDepartmentCode: codes[0] || '' }
      : { hostDepartmentCodes: undefined, hostDepartmentCode: undefined };
    const next = { ...draft, ...deptFields, personName: emp.fullName, employeeId: emp.id, homeEntity: draft.homeEntity || emp.entity, confirmed: true, id: draft.id.startsWith('seed-') ? secondmentId() : draft.id };
    const errs = validateSecondment(next, current);
    if (errs.length) return setErrors(errs);
    setSaving(true);
    try {
      await persist(emp, upsertSecondment(current, next, new Date().toISOString(), currentUser?.fullName || 'HC-NS'));
      setDraft(null);
    } catch {
      setErrors(['Không lưu được. Kiểm tra quyền và kết nối rồi thử lại.']);
    } finally {
      setSaving(false);
    }
  };

  const finish = async (row: (typeof rows)[number]) => {
    const emp = employees.find((e) => e.id === row.employeeId);
    if (!emp || row.seed || !canEdit) return;
    if (!window.confirm(`Kết thúc kiêm nhiệm / điều chuyển của ${row.personName} từ hôm nay?`)) return;
    try {
      await persist(emp, endSecondment(normalizeSecondments(emp.secondments), row.id, on, new Date().toISOString(), currentUser?.fullName || 'HC-NS'));
    } catch {
      setErrors(['Không kết thúc được. Kiểm tra quyền và kết nối rồi thử lại.']);
    }
  };

  const set = <K extends keyof Secondment>(k: K, v: Secondment[K]) => draft && setDraft({ ...draft, [k]: v });

  return (
    <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-extrabold text-sm text-emerald-900">Nhân sự kiêm nhiệm, điều chuyển, biệt phái (MIG, MVN, MSG)</div>
          <p className="text-[11px] text-slate-600">{SECONDMENT_PRINCIPLE}</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
            <input type="checkbox" checked={showEnded} onChange={(e) => setShowEnded(e.target.checked)} />
            Gồm mục đã kết thúc
          </label>
          {canEdit && (
            <button type="button" onClick={startNew} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">
              Thêm
            </button>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="text-xs text-slate-500">Chưa có mục nào.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] text-slate-700">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="pr-2 font-semibold">Người</th>
                <th className="pr-2 font-semibold">Công ty gốc (hợp đồng, lương)</th>
                <th className="pr-2 font-semibold">Làm việc tại</th>
                <th className="pr-2 font-semibold">Chức danh</th>
                <th className="pr-2 font-semibold">Phân bổ</th>
                <th className="pr-2 font-semibold">Hiệu lực</th>
                <th className="font-semibold" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="align-top border-t border-slate-100">
                  <td className="pr-2 py-1 font-bold text-slate-900">{r.personName}</td>
                  <td className="pr-2 py-1">{entityLabel(r.homeEntity)}</td>
                  <td className="pr-2 py-1">
                    {r.hostEntity} • {r.hostUnit}
                    {effectiveHostDepartmentCodes(r).length > 0 && <span className="block text-slate-500">Tính vào phòng: {effectiveHostDepartmentCodes(r).map((c) => DEPARTMENT_LABELS[c]).join(', ')}</span>}
                    {effectiveHostDepartmentCodes(r).length === 0 && <span className="block text-amber-700">Chưa có nhóm quyền trên phần mềm: hiện ở danh sách đơn vị, chưa vào nhóm chat hay giao việc theo phòng.</span>}
                  </td>
                  <td className="pr-2 py-1">
                    {r.hostTitle}
                    <span className="block text-slate-500">{SECONDMENT_KINDS.find((k) => k.id === r.kind)?.label.split(' (')[0]}</span>
                    {r.note && <span className="block text-slate-500">{r.note}</span>}
                    {!r.confirmed && <span className="block text-amber-700 font-semibold">Cần Hành chính – Nhân sự xác nhận</span>}
                  </td>
                  <td className="pr-2 py-1">{r.allocationPct ? `${r.allocationPct}%` : '-'}</td>
                  <td className="pr-2 py-1">
                    {r.effectiveFrom}
                    {r.effectiveTo ? ` đến ${r.effectiveTo}` : ' trở đi'}
                    {!isSecondmentActive(r, on) && <span className="block text-slate-500">{r.status === 'ENDED' ? 'Đã kết thúc' : 'Chưa/đã hết hiệu lực'}</span>}
                  </td>
                  <td className="py-1 whitespace-nowrap">
                    {canEdit && r.status === 'ACTIVE' && (
                      <>
                        <button type="button" onClick={() => startEdit(r)} className="text-emerald-700 font-bold mr-2">{r.seed ? 'Xác nhận' : 'Sửa'}</button>
                        {!r.seed && <button type="button" onClick={() => finish(r)} className="text-rose-700 font-bold">Kết thúc</button>}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!canEdit && <p className="text-[11px] text-slate-500">Chỉ Hành chính – Nhân sự, Ban Tổng Giám đốc và quản trị viên được thêm hoặc sửa.</p>}

      {draft && canEdit && (
        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
            <label className="space-y-1"><span className="font-semibold text-slate-600">Người (hồ sơ nhân sự)</span>
              <select className={inputCls} value={employeeId} onChange={(e) => pick(e.target.value)}>
                <option value="">{draft.personName ? `${draft.personName} - chọn hồ sơ tương ứng` : 'Chọn người'}</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName} ({e.entity})</option>)}
              </select></label>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Hình thức</span>
              <select className={inputCls} value={draft.kind} onChange={(e) => set('kind', e.target.value as Secondment['kind'])}>
                {SECONDMENT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select></label>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Công ty gốc (hợp đồng, lương)</span>
              <select className={inputCls} value={draft.homeEntity} onChange={(e) => set('homeEntity', e.target.value as Secondment['homeEntity'])}>
                <option value="">Chưa xác định</option>
                {ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}
              </select></label>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Công ty làm việc</span>
              <select className={inputCls} value={draft.hostEntity} onChange={(e) => set('hostEntity', e.target.value as SecondmentEntity)}>
                {ENTITIES.map((e) => <option key={e} value={e}>{e}</option>)}
              </select></label>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Phòng ban tại đơn vị nhận</span>
              <input className={inputCls} value={draft.hostUnit} onChange={(e) => set('hostUnit', e.target.value)} maxLength={200} /></label>
            <fieldset className="space-y-1"><legend className="font-semibold text-slate-600">Tính vào danh sách phòng (chọn được nhiều)</legend>
              <div className="grid grid-cols-1 gap-0.5 rounded-lg border border-slate-300 bg-white p-2">
                {DEPARTMENT_CODES.map((code) => {
                  const chosen = deptTouched ? draft.hostDepartmentCodes || [] : inferHostDepartmentCodes(draft.hostUnit, draft.hostEntity);
                  const checked = chosen.includes(code);
                  return (
                    <label key={code} className="flex items-center gap-1.5 text-[11px]">
                      <input type="checkbox" checked={checked} disabled={!checked && chosen.length >= MAX_HOST_DEPARTMENTS}
                        onChange={(e) => {
                          setDeptTouched(true);
                          const nextCodes: ERPDepartmentCode[] = e.target.checked ? [...chosen, code] : chosen.filter((c) => c !== code);
                          set('hostDepartmentCodes', DEPARTMENT_CODES.filter((c) => nextCodes.includes(c)));
                        }} />
                      {DEPARTMENT_LABELS[code]}
                    </label>
                  );
                })}
              </div>
              <span className="block text-[10px] text-slate-500">
                {deptTouched ? 'Đã chọn tay.' : 'Tự suy từ tên phòng ban.'} Không chọn phòng nào: không tính vào phòng nào. Chỉ để đưa người vào danh sách mời họp và nhóm chat phòng ban; không cấp thêm quyền (quyền thao tác vẫn theo phòng của tài khoản).
              </span></fieldset>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Chức danh tại đơn vị nhận</span>
              <input className={inputCls} value={draft.hostTitle} onChange={(e) => set('hostTitle', e.target.value)} maxLength={200} /></label>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Tỷ lệ phân bổ % (nếu có)</span>
              <input className={inputCls} type="number" min={1} max={100} value={draft.allocationPct ?? ''}
                onChange={(e) => set('allocationPct', e.target.value === '' ? undefined : Number(e.target.value))} /></label>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Hiệu lực từ</span>
              <input className={inputCls} type="date" value={draft.effectiveFrom} onChange={(e) => set('effectiveFrom', e.target.value)} /></label>
            <label className="space-y-1"><span className="font-semibold text-slate-600">Đến (trống: chưa có thời hạn)</span>
              <input className={inputCls} type="date" value={draft.effectiveTo || ''} onChange={(e) => set('effectiveTo', e.target.value || undefined)} /></label>
          </div>
          <label className="block space-y-1 text-xs"><span className="font-semibold text-slate-600">Ghi chú (không ghi lương, email, số điện thoại)</span>
            <textarea className={inputCls} rows={2} maxLength={500} value={draft.note || ''} onChange={(e) => set('note', e.target.value)} /></label>
          {errors.length > 0 && <ul className="text-[11px] text-rose-700 list-disc pl-4">{errors.map((er) => <li key={er}>{er}</li>)}</ul>}
          <div className="flex gap-2">
            <button type="button" disabled={saving} onClick={save} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Đang lưu...' : 'Lưu và xác nhận'}</button>
            <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">Hủy</button>
          </div>
        </div>
      )}
      {!draft && errors.length > 0 && <p className="text-[11px] text-rose-700">{errors[0]}</p>}
    </div>
  );
};

export default PersonnelSecondmentPanel;
