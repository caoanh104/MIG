import React, { useEffect, useState } from 'react';
import { updatePassword } from 'firebase/auth';
import { Modal } from '../common/Modal';
import { auth } from '../../lib/firebase';
import { clearPasswordResetFlag } from '../../lib/staffAccounts';
import { passwordIssue } from '../../../functions/src/policy';

/** Bắt đổi mật khẩu tạm sau khi quản trị viên cấp hoặc đặt lại. */
export const ForcePasswordChange: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;
    user.getIdTokenResult().then((token) => {
      if (token.claims.passwordResetRequired === true) setOpen(true);
    }).catch(() => {});
  }, []);

  if (!open) return null;

  return (
    <Modal open onClose={() => {}} className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/80 p-4">
      <form
        className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 text-xs"
        onSubmit={async (event) => {
          event.preventDefault();
          const issue = passwordIssue(password);
          if (issue) {
            setError(issue);
            return;
          }
          const user = auth.currentUser;
          if (!user) return;
          setBusy(true);
          setError('');
          try {
            await updatePassword(user, password);
            await clearPasswordResetFlag();
            await user.getIdToken(true);
            setOpen(false);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Không đổi được mật khẩu.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3 className="text-sm font-bold text-slate-900">Đổi mật khẩu lần đầu</h3>
        <p className="text-slate-600">Mật khẩu tạm chỉ dùng cho lần đăng nhập này. Hãy đặt mật khẩu mới trước khi tiếp tục.</p>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="w-full rounded-lg border border-slate-300 p-2"
          placeholder="Mật khẩu mới (ít nhất 12 ký tự)"
        />
        {error && <p className="text-rose-700">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white disabled:opacity-60"
        >
          {busy ? 'Đang lưu...' : 'Đổi mật khẩu'}
        </button>
      </form>
    </Modal>
  );
};
