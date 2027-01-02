import React, { useMemo, useState } from 'react';
import { ACCOUNT_CLASSES } from '../../../accounting/chartOfAccounts';
import { effectiveChart, foldAccountText, openAccounts } from '../../../accounting/chartCatalogue';
import type { ChartAccount } from '../../../accounting/types';

interface AccountSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
  /** Hệ thống tài khoản hiệu lực của pháp nhân. Mặc định là danh mục chế độ kế toán. */
  accounts?: readonly ChartAccount[];
}

export const AccountSelect: React.FC<AccountSelectProps> = ({ id, label, value, onChange, accounts }) => {
  const [query, setQuery] = useState('');
  const needle = foldAccountText(query.trim());
  const source = useMemo(() => accounts ?? effectiveChart([]), [accounts]);
  const options = useMemo(() => {
    const open = openAccounts(source).filter((account) => {
      if (!needle) return true;
      return foldAccountText(`${account.code} ${account.name} ${account.nameEn || ''}`).includes(needle);
    });
    if (value && !open.some((account) => account.code === value)) {
      const current = source.find((account) => account.code === value);
      open.unshift(
        current || {
          code: value,
          name: 'Ngoài hệ thống tài khoản',
          level: 1
        }
      );
    }
    return open;
  }, [needle, source, value]);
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
                {account.active === false ? ' (ngừng theo dõi)' : ''}
                {account.origin === 'COMPANY' ? ' · DN' : ''}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
};

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
