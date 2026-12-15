import React, { useMemo, useState } from 'react';
import { ACCOUNT_CLASSES, CHART_OF_ACCOUNTS } from '../../../accounting/chartOfAccounts';

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

interface AccountSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
}

export const AccountSelect: React.FC<AccountSelectProps> = ({ id, label, value, onChange }) => {
  const [query, setQuery] = useState('');
  const needle = fold(query.trim());
  const options = useMemo(
    () =>
      CHART_OF_ACCOUNTS.filter((account) => {
        if (!needle) return true;
        return fold(`${account.code} ${account.name}`).includes(needle);
      }),
    [needle]
  );
  const groups = useMemo(() => {
    const map = new Map<string, typeof options>();
    for (const account of options) {
      const key = account.code[0] || '';
      const list = map.get(key) || [];
      list.push(account);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [options]);

  return (
    <div>
      <label htmlFor={id} className="block font-semibold text-slate-700 mb-1">
        {label}
      </label>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Lọc mã hoặc tên tài khoản"
        className="w-full mb-1 p-2 bg-slate-50 border border-slate-300 rounded-lg"
      />
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono"
      >
        <option value="">Chọn tài khoản</option>
        {groups.map(([key, accounts]) => (
          <optgroup key={key} label={ACCOUNT_CLASSES[key] || 'Khác'}>
            {accounts.map((account) => (
              <option key={account.code} value={account.code}>
                {account.code} — {account.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
};
