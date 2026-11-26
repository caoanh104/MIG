import React from 'react';

export type AccountEntity = 'ALL' | 'MIG' | 'MVN' | 'MSG';

const OPTIONS: { value: AccountEntity; label: string; hint: string }[] = [
  { value: 'MIG', label: 'MIG', hint: 'Làm việc trên dữ liệu MIG.' },
  { value: 'MVN', label: 'MVN', hint: 'Làm việc trên dữ liệu MVN.' },
  { value: 'MSG', label: 'MSG', hint: 'Làm việc trên dữ liệu MSG.' },
  {
    value: 'ALL',
    label: 'Mọi công ty',
    hint: 'Thấy dữ liệu mọi công ty, làm được việc chất lượng, ý tưởng, chuyển giai đoạn. Không lập, sửa được báo giá và hợp đồng (trừ Ban Tổng Giám đốc).'
  }
];

interface AccountEntityFieldProps {
  value: AccountEntity;
  onChange: (value: AccountEntity) => void;
  /** Quản trị viên hệ thống luôn ở chế độ mọi công ty. */
  locked?: boolean;
}

/** Ô chọn công ty của tài khoản nhân sự, dùng khi chuyển người giữa MIG, MVN, MSG. */
export const AccountEntityField: React.FC<AccountEntityFieldProps> = ({ value, onChange, locked }) => {
  const selected = OPTIONS.find((item) => item.value === value) || OPTIONS[0];
  return (
    <div>
      <label className="mb-1 block font-bold text-slate-700">Công ty làm việc</label>
      <select
        value={locked ? 'ALL' : selected.value}
        disabled={locked}
        onChange={(event) => onChange(event.target.value as AccountEntity)}
        className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 font-semibold disabled:opacity-60"
      >
        {OPTIONS.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
      <p className="mt-1 text-[11px] text-slate-500">
        {locked ? 'Quản trị viên hệ thống luôn thấy mọi công ty.' : `${selected.hint} Đổi công ty thì phòng ban chuyển sang đơn vị cùng nhóm quyền của công ty mới.`}
      </p>
    </div>
  );
};
