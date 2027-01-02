import React, { useMemo, useState } from 'react';
import { deleteDoc, doc } from 'firebase/firestore';
import { Modal } from '../common/Modal';
import { db } from '../../lib/firebase';
import { vietnamIso } from '../../utils/vietnamYear';
import { manageStaffAccountRaw } from '../../lib/staffAccounts';
import type { ERPUserAccount } from '../../types/erp';
import {
  cryptoRandomInt,
  handoverCandidates,
  handoverTempPassword,
  handoverSheetRows,
  handoverErrorNote,
  isMissingLogin,
  type HandoverRow
} from '../../utils/staffHandover';
import { downloadXlsx } from '../../utils/xlsxExport';

interface StaffHandoverModalProps {
  open: boolean;
  onClose: () => void;
  accounts: ERPUserAccount[];
  currentUserId?: string;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

function handoverFileName(): string {
  return `MIG-ban-giao-tai-khoan-${vietnamIso()}.xlsx`;
}

/** Cấp mật khẩu tạm hàng loạt và tải file bàn giao về máy quản trị viên. Mật khẩu không hiện trên màn hình. */
export const StaffHandoverModal: React.FC<StaffHandoverModalProps> = ({
  open,
  onClose,
  accounts,
  currentUserId,
  onShowToast
}) => {
  const candidates = useMemo(() => handoverCandidates(accounts, currentUserId), [accounts, currentUserId]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [touched, setTouched] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rows, setRows] = useState<HandoverRow[]>([]);
  const [sheet, setSheet] = useState<Array<Array<string | number>> | null>(null);
  const [downloaded, setDownloaded] = useState(false);

  const chosen = touched ? selected : new Set(candidates.map((item) => item.id));

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
    setTouched(true);
  };

  const setAll = (on: boolean) => {
    setSelected(on ? new Set(candidates.map((item) => item.id)) : new Set());
    setTouched(true);
  };

  const close = () => {
    if (running) return;
    setRows([]);
    setSheet(null);
    setDownloaded(false);
    setProgress(0);
    setTouched(false);
    setSelected(new Set());
    onClose();
  };

  const issueOne = async (account: ERPUserAccount): Promise<HandoverRow> => {
    // Tự sinh mật khẩu không bắt đầu bằng ký tự công thức để Excel hiển thị đúng.
    const password = handoverTempPassword(cryptoRandomInt);
    try {
      const result = await manageStaffAccountRaw({ action: 'resetPassword', email: account.email, password });
      return { account, status: 'RESET', temporaryPassword: result.temporaryPassword };
    } catch (error) {
      if (!isMissingLogin(error)) return { account, status: 'FAILED', note: handoverErrorNote(error) };
    }
    // Hồ sơ có sẵn nhưng chưa có đăng nhập: tạo đăng nhập với đúng thông tin hồ sơ.
    try {
      const created = await manageStaffAccountRaw({
        action: 'create',
        email: account.email,
        password,
        username: account.username || account.email.split('@')[0],
        fullName: account.fullName,
        title: account.title,
        departmentCode: account.departmentCode,
        departmentName: account.departmentName,
        role: account.role,
        entity: account.entity,
        financeDuty: account.financeDuty,
        alternateEmails: account.alternateEmails || [],
        notes: account.notes || ''
      });
      let note = '';
      if (created.uid && created.uid !== account.id) {
        try {
          await deleteDoc(doc(db, 'erp_users', account.id));
        } catch (error) {
          note = `Đã có hồ sơ mới; hồ sơ cũ ${account.id} chưa xóa được, cần xóa tay. `;
        }
      }
      if (account.customSubsystems?.length) {
        note += 'Hồ sơ cũ có phân hệ riêng, cần gán lại trong "Chỉnh sửa".';
      }
      return { account, status: 'CREATED', temporaryPassword: created.temporaryPassword, note: note.trim() };
    } catch (error) {
      return { account, status: 'FAILED', note: handoverErrorNote(error) };
    }
  };

  const run = async () => {
    const list = candidates.filter((item) => chosen.has(item.id));
    if (!list.length) return;
    setRunning(true);
    setProgress(0);
    const results: HandoverRow[] = [];
    for (const account of list) {
      // Dịch vụ tài khoản xử lý từng người một, gọi lần lượt để không chạm khóa.
      results.push(await issueOne(account));
      setProgress(results.length);
    }
    const issuedAt = new Date().toLocaleString('vi-VN');
    const table = handoverSheetRows(results, window.location.origin, issuedAt);
    setRows(results);
    setSheet(table);
    setRunning(false);
    try {
      await downloadXlsx(handoverFileName(), table, { sheetName: 'Bàn giao' });
      setDownloaded(true);
    } catch {
      setDownloaded(false);
      onShowToast('Đã cấp mật khẩu nhưng chưa tải được file. Bấm "Tải lại file".', 'error');
      return;
    }
    const failed = results.filter((item) => item.status === 'FAILED').length;
    onShowToast(
      failed
        ? `Đã cấp ${results.length - failed}/${results.length} tài khoản. ${failed} tài khoản chưa cấp được, xem ghi chú trong file.`
        : `Đã cấp mật khẩu tạm cho ${results.length} tài khoản và tải file bàn giao.`,
      failed ? 'error' : 'success'
    );
  };

  return (
    <Modal open={open} onClose={close} className="max-w-3xl">
      <div className="space-y-4 p-5 text-sm">
        <div>
          <h3 className="text-lg font-extrabold text-slate-900">Bàn giao tài khoản: cấp mật khẩu tạm hàng loạt</h3>
          <p className="mt-1 text-slate-600">
            Hệ thống tự sinh mật khẩu tạm cho từng người, rồi tải về máy anh/chị một file Excel (.xlsx) gồm email và mật
            khẩu tạm. Mật khẩu không hiện trên màn hình. Người nhận phải đổi mật khẩu ở lần đăng nhập đầu.
          </p>
          <p className="mt-2 rounded-xl bg-amber-50 p-3 text-amber-800">
            Mật khẩu cũ của người được chọn hết hiệu lực và họ bị đăng xuất. Hồ sơ chưa có đăng nhập sẽ được tạo đăng
            nhập mới với đúng phòng, vai trò, công ty đang đặt. Quản trị viên hệ thống và tài khoản bị khóa không nằm
            trong danh sách. Giao xong nên xóa file.
          </p>
        </div>

        {!rows.length && (
          <>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-700">
                Đã chọn {chosen.size}/{candidates.length} tài khoản
              </span>
              <span className="space-x-2">
                <button type="button" disabled={running} onClick={() => setAll(true)} className="text-blue-700 underline">
                  Chọn tất cả
                </button>
                <button type="button" disabled={running} onClick={() => setAll(false)} className="text-blue-700 underline">
                  Bỏ chọn
                </button>
              </span>
            </div>
            <div className="max-h-[45vh] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <tbody>
                  {candidates.map((item) => (
                    <tr key={item.id} className="border-b border-slate-100">
                      <td className="p-2">
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${item.email}`}
                          checked={chosen.has(item.id)}
                          disabled={running}
                          onChange={() => toggle(item.id)}
                        />
                      </td>
                      <td className="p-2 font-semibold">{item.fullName}</td>
                      <td className="p-2 font-mono">{item.email}</td>
                      <td className="p-2 text-slate-500">{item.departmentName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {running && (
          <p className="font-bold text-blue-700">
            Đang cấp {progress}/{chosen.size}… Đừng đóng trang.
          </p>
        )}

        {!!rows.length && (
          <div className="space-y-2">
            <p className="font-bold text-slate-800">
              Xong: {rows.filter((r) => r.status !== 'FAILED').length} tài khoản có mật khẩu tạm,{' '}
              {rows.filter((r) => r.status === 'FAILED').length} chưa cấp được.{' '}
              {downloaded ? 'File đã tải về máy.' : 'File chưa tải được. Bấm "Tải lại file".'}
            </p>
            <ul className="max-h-[35vh] overflow-auto rounded-xl border border-slate-200 p-2 text-xs">
              {rows.map((row) => (
                <li key={row.account.id} className="py-0.5">
                  <span className="font-mono">{row.account.email}</span>:{' '}
                  {row.status === 'FAILED' ? (
                    <span className="text-red-700">chưa cấp được. {row.note}</span>
                  ) : (
                    <span className="text-emerald-700">
                      {row.status === 'CREATED' ? 'đã tạo đăng nhập' : 'đã cấp mật khẩu tạm'}
                      {row.note ? `. ${row.note}` : ''}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          {sheet && (
            <button
              type="button"
              onClick={() => {
                void downloadXlsx(handoverFileName(), sheet, { sheetName: 'Bàn giao' })
                  .then(() => setDownloaded(true))
                  .catch(() => {
                    setDownloaded(false);
                    onShowToast('Không tải lại được file Excel.', 'error');
                  });
              }}
              className="rounded-xl bg-slate-100 px-4 py-2 font-bold text-slate-700"
            >
              Tải lại file
            </button>
          )}
          <button type="button" disabled={running} onClick={close} className="rounded-xl bg-slate-100 px-4 py-2 font-bold">
            Đóng
          </button>
          {!rows.length && (
            <button
              type="button"
              disabled={running || !chosen.size}
              onClick={run}
              className="rounded-xl bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-50"
            >
              Cấp mật khẩu tạm và tải file
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};
