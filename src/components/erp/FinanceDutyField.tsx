import React from 'react';
import { FINANCE_DUTY_OPTIONS, type FinanceDuty } from '../../utils/dutyRoles';

interface FinanceDutyFieldProps {
  departmentCode: string;
  value: FinanceDuty;
  onChange: (value: FinanceDuty) => void;
}

/** Chỉ hiện khi hồ sơ thuộc Phòng Tài chính - Kế toán. */
export const FinanceDutyField: React.FC<FinanceDutyFieldProps> = ({ departmentCode, value, onChange }) => {
  if (departmentCode !== 'PHONG_TAI_CHINH_KE_TOAN') return null;
  const selected = FINANCE_DUTY_OPTIONS.find((item) => item.value === value) || FINANCE_DUTY_OPTIONS[0];
  return (
    <div>
      <label className="mb-1 block font-bold text-slate-700">Chức danh kế toán</label>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as FinanceDuty)}
        className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 font-semibold text-emerald-800"
      >
        {FINANCE_DUTY_OPTIONS.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
      <p className="mt-1 text-[11px] text-slate-500">{selected.hint} Hồ sơ cũ chưa gắn chức danh mặc định là Kế toán viên.</p>
    </div>
  );
};
