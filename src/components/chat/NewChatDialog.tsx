// Hộp thoại "Nhắn riêng" (chọn một người) và "Tạo nhóm" (đặt tên + chọn nhiều người).
import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import type { ChatPerson } from '../../chat/roomList';
import { foldVi } from '../../chat/roomList';
import { LIMITS } from '../../chat/types';
import { Modal } from '../common/Modal';

interface Props {
  mode: 'dm' | 'group';
  people: ChatPerson[];
  myUid: string;
  onClose: () => void;
  onDirect: (uid: string) => Promise<void>;
  onGroup: (name: string, uids: string[]) => Promise<void>;
}

export function NewChatDialog({ mode, people, myUid, onClose, onDirect, onGroup }: Props) {
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = useMemo(() => {
    const q = foldVi(search);
    return people
      .filter((p) => p.uid !== myUid)
      .filter((p) => !q || foldVi(p.name).includes(q) || foldVi(p.departmentName || '').includes(q));
  }, [people, search, myUid]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thực hiện được. Vui lòng thử lại.');
      setBusy(false);
    }
  };

  const toggle = (uid: string) =>
    setPicked((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : prev.length + 1 >= LIMITS.members ? prev : [...prev, uid]));

  return (
    <Modal open onClose={onClose} closeOnBackdrop className="fixed inset-0 z-[70] bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">{mode === 'dm' ? 'Nhắn riêng với ai?' : 'Tạo nhóm mới'}</h3>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'group' && (
          <label className="px-5 pt-3 block">
            <span className="text-sm font-semibold text-slate-700">Tên nhóm</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={LIMITS.name}
              placeholder="Ví dụ: Dự án nhà máy Bắc Ninh"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 h-10 text-sm outline-none focus:border-blue-500"
            />
          </label>
        )}

        <label className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-slate-300 px-3 h-10 focus-within:border-blue-500">
          <Search className="w-4 h-4 text-slate-400" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên hoặc phòng ban"
            className="flex-1 outline-none text-sm"
            autoFocus={mode === 'dm'}
          />
        </label>

        {mode === 'group' && (
          <div className="px-5 pt-2 text-xs text-slate-500">Đã chọn {picked.length} người (bạn tự động là quản trị nhóm).</div>
        )}

        <ul className="flex-1 overflow-y-auto px-3 py-2 min-h-[160px]">
          {list.length === 0 && <li className="px-2 py-6 text-center text-sm text-slate-500">Không tìm thấy nhân sự.</li>}
          {list.map((p) => {
            const on = picked.includes(p.uid);
            return (
              <li key={p.uid}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => (mode === 'dm' ? run(() => onDirect(p.uid)) : toggle(p.uid))}
                  className={`w-full flex items-center gap-3 text-left px-3 py-2 rounded-lg ${on ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                >
                  <span className="w-9 h-9 rounded-full bg-slate-200 text-slate-700 text-sm font-bold flex items-center justify-center shrink-0">
                    {p.name.trim().split(/\s+/).pop()?.[0]?.toUpperCase() || '?'}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 truncate">{p.name}</span>
                    <span className="block text-xs text-slate-500 truncate">{[p.title, p.departmentName].filter(Boolean).join(' · ')}</span>
                  </span>
                  {mode === 'group' && (
                    <span className={`w-6 h-6 rounded-md border flex items-center justify-center ${on ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300'}`}>
                      {on && <Check className="w-4 h-4" />}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {error && <div className="px-5 pb-2 text-sm text-red-700" role="alert">{error}</div>}

        {mode === 'group' && (
          <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Huỷ
            </button>
            <button
              type="button"
              disabled={busy || !name.trim() || picked.length === 0}
              onClick={() => run(() => onGroup(name, picked))}
              className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-sm font-bold"
            >
              {busy ? 'Đang tạo…' : 'Tạo nhóm'}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
