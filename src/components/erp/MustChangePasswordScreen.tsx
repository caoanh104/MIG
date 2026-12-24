import React, { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { passwordChangeIssue } from '../../lib/staffProfile';
import { changeStaffPassword } from '../../lib/staffSession';
import { useERP } from '../../context/ERPContext';
import { friendlyError } from '../../utils/friendlyError';

/** Màn hình chặn khi hồ sơ có mustChangePassword. Không đóng được cho đến khi đổi xong. */
export const MustChangePasswordScreen: React.FC = () => {
  const { currentUser, logoutUser, notePasswordChanged } = useERP();
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [resetClaim, setResetClaim] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => onIdTokenChanged(auth, async (user) => {
    setFirebaseEmail(user?.email?.trim().toLowerCase() || null);
    setResetClaim(user ? (await user.getIdTokenResult()).claims.passwordResetRequired === true : false);
    setAuthReady(true);
  }), []);

  const email = currentUser?.email.trim().toLowerCase() || '';
  const flagged = (currentUser?.mustChangePassword === true || resetClaim) && currentUser?.accountKind !== 'CUSTOMER';
  if (!currentUser || !flagged) return null;
  if (!authReady) {
    return <div className="fixed inset-0 z-[80] bg-slate-950/85" />;
  }
  if (!firebaseEmail || firebaseEmail !== email) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const issue = passwordChangeIssue(currentPassword, nextPassword, confirmPassword);
    if (issue) {
      setError(issue);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await changeStaffPassword(currentUser.id, currentPassword, nextPassword);
      notePasswordChanged(currentUser.id);
    } catch (err) {
      setError(friendlyError(err, 'Không đổi được mật khẩu. Thử lại sau ít phút.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-4">
      <form onSubmit={submit} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 text-sm shadow-2xl">
        <h1 className="text-lg font-bold text-slate-900">Đổi mật khẩu lần đầu</h1>
        <p className="text-slate-600 leading-relaxed">
          Mật khẩu tạm chỉ dùng cho lần đăng nhập này. Hãy đặt mật khẩu mới trước khi tiếp tục. Mật khẩu mới phải khác mật khẩu tạm; khi quản trị cấp lại, cần ít nhất 12 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt.
        </p>
        <label className="block font-semibold text-slate-700">
          Mật khẩu hiện tại
          <input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal"
            required
          />
        </label>
        <label className="block font-semibold text-slate-700">
          Mật khẩu mới
          <input
            type="password"
            autoComplete="new-password"
            value={nextPassword}
            onChange={(event) => setNextPassword(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal"
            required
          />
        </label>
        <label className="block font-semibold text-slate-700">
          Nhập lại mật khẩu mới
          <input
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal"
            required
          />
        </label>
        {error && <p className="text-rose-700">{error}</p>}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => logoutUser()}
            className="rounded-lg px-3 py-2 font-semibold text-slate-600 hover:bg-slate-100"
          >
            Đăng xuất
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white disabled:opacity-60"
          >
            {busy ? 'Đang lưu...' : 'Đổi mật khẩu'}
          </button>
        </div>
      </form>
    </div>
  );
};
