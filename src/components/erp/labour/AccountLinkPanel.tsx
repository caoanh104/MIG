import React, { useState } from 'react';
import type { ERPEmployee, ERPUserAccount } from '../../../types/erp';
import { planSureLinks, profileIdTaken, suggestAccountLink } from '../../../utils/labourBook';

export const AccountLinkPanel: React.FC<{
  employees: ERPEmployee[];
  users: ERPUserAccount[];
  onLink: (employee: ERPEmployee, profileId: string, accountName: string) => Promise<void>;
}> = ({ employees, users, onLink }) => {
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');

  const linkOne = async (employee: ERPEmployee, profileId: string, accountName: string, accountEmail = '') => {
    const taken = profileIdTaken(employees, profileId, employee.id);
    if (taken) {
      setNotice(`Tài khoản này đã gắn với ${taken.fullName} (${taken.code}). Hãy gỡ trước khi gắn lại.`);
      return;
    }
    const confirmed = window.confirm(
      profileId
        ? `Gắn ${employee.fullName} (${employee.code}) với tài khoản ${accountName}${accountEmail ? ` · ${accountEmail}` : ''}?`
        : `Gỡ tài khoản khỏi ${employee.fullName} (${employee.code})?`
    );
    if (!confirmed) return;
    setBusyId(employee.id);
    setNotice('');
    try {
      await onLink(employee, profileId, accountName);
      setNotice(profileId ? `Đã gắn ${employee.fullName}.` : `Đã gỡ tài khoản của ${employee.fullName}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không gắn được tài khoản.');
    } finally {
      setBusyId('');
    }
  };

  const linkSure = async () => {
    const plan = planSureLinks(employees, users);
    if (plan.links.length === 0) {
      setNotice(
        plan.skippedNames.length
          ? `Không gắn được: ${plan.skippedNames.join(', ')} trùng tài khoản đã có chủ.`
          : 'Không có gợi ý khớp email nào còn trống.'
      );
      return;
    }
    const preview = plan.links.map((pair) => `${pair.employee.fullName} → ${pair.user.fullName} (${pair.user.email})`).join('\n');
    const skipNote = plan.skippedNames.length ? `\nBỏ qua vì trùng tài khoản: ${plan.skippedNames.join(', ')}` : '';
    if (!window.confirm(`Gắn ${plan.links.length} hồ sơ khớp email?\n${preview}${skipNote}`)) return;
    setBusyId('bulk');
    try {
      for (const pair of plan.links) {
        await onLink(pair.employee as ERPEmployee, pair.user.id, pair.user.fullName);
      }
      setNotice(
        plan.skippedNames.length
          ? `Đã gắn ${plan.links.length} hồ sơ. Bỏ qua ${plan.skippedNames.join(', ')} vì tài khoản đã có chủ.`
          : `Đã gắn ${plan.links.length} hồ sơ khớp email.`
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Gắn hàng loạt bị dừng.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          Gợi ý theo email chỉ để đối chiếu. Bấm xác nhận từng người, kiểm tra tên và email trước khi gắn. Người lao động chưa có hồ sơ không tự tạo được.
        </p>
        <button type="button" disabled={busyId === 'bulk'} onClick={linkSure} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
          Gắn các gợi ý chắc chắn
        </button>
      </div>
      {notice && <p className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-800">{notice}</p>}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
            <tr>
              <th className="p-3">Nhân sự</th>
              <th className="p-3">Đang gắn</th>
              <th className="p-3">Gợi ý</th>
              <th className="p-3">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {employees.map((employee) => {
              const suggestion = suggestAccountLink(employee, users);
              const linked = users.find((user) => user.id === employee.profileId);
              return (
                <tr key={employee.id}>
                  <td className="p-3">
                    <div className="font-semibold">{employee.fullName}</div>
                    <div className="text-[11px] text-slate-500">{employee.code} · {employee.email}</div>
                  </td>
                  <td className="p-3">{linked ? `${linked.fullName} · ${linked.email}` : 'Chưa gắn'}</td>
                  <td className="p-3">
                    {suggestion ? (
                      <span>
                        {suggestion.user.fullName} · {suggestion.user.email}
                        <span className="ml-1 text-[11px] text-slate-500">{suggestion.confidence === 'email' ? '(khớp email)' : '(khớp tên, cần kiểm tra)'}</span>
                      </span>
                    ) : 'Không có gợi ý'}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {suggestion && suggestion.user.id !== employee.profileId && (
                        <button type="button" disabled={!!busyId} className="rounded bg-blue-600 px-2 py-1 text-[11px] font-bold text-white" onClick={() => linkOne(employee, suggestion.user.id, suggestion.user.fullName, suggestion.user.email)}>
                          Gắn gợi ý
                        </button>
                      )}
                      {employee.profileId && (
                        <button type="button" disabled={!!busyId} className="rounded bg-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700" onClick={() => linkOne(employee, '', linked?.fullName || 'tài khoản')}>
                          Gỡ
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
