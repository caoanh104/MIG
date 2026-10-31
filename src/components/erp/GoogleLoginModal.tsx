import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import {
  ShieldCheck,
  Lock,
  UserCheck,
  KeyRound,
  Eye,
  EyeOff,
  X,
  AlertCircle,
  CheckCircle2,
  Mail,
  RefreshCw
} from 'lucide-react';

interface GoogleLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onJumpToRBAC?: () => void;
  onGoToRBACManage?: () => void;
  onLoginSuccess?: () => void;
}

export const GoogleLoginModal: React.FC<GoogleLoginModalProps> = ({
  isOpen,
  onClose,
  onShowToast,
  onJumpToRBAC,
  onGoToRBACManage,
  onLoginSuccess
}) => {
  const handleJumpRBAC = onGoToRBACManage || onJumpToRBAC || (() => {});
  const {
    currentUser,
    isSupremeAdmin,
    loginWithCredentials,
    loginWithGoogle,
    changeMyPassword,
    logoutUser
  } = useERP();

  const [loginMode, setLoginMode] = useState<'credentials' | 'admin_google' | 'change_pass'>('credentials');
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminGooglePass, setAdminGooglePass] = useState('');
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const isRootStealth =
    currentUser &&
    (currentUser.email.toLowerCase() === 'caoanh104@gmail.com' ||
      currentUser.id === 'usr-supreme-caoanh');

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!usernameOrEmail.trim() || !password.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ Tên đăng nhập (Username/Email) và Mật khẩu!');
      return;
    }

    setLoading(true);
    try {
      const acc = await loginWithCredentials(usernameOrEmail, password);
      onShowToast(
        `Đăng nhập quản trị thành công: ${acc.fullName} (${acc.departmentName})`,
        'success'
      );
      setUsernameOrEmail('');
      setPassword('');
      onLoginSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Sai thông tin đăng nhập hoặc tài khoản chưa được cấp quyền!';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleAdminGoogleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!adminGooglePass.trim()) {
      setErrorMsg('Vui lòng nhập mật khẩu Quản trị trước khi xác thực Google!');
      return;
    }

    setLoading(true);
    try {
      const acc = await loginWithGoogle(adminGooglePass);
      onShowToast(
        `Đã xác thực Quản trị Hệ thống thành công: ${acc.fullName}`,
        'success'
      );
      setAdminGooglePass('');
      onLoginSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể xác thực Google Quản trị. Chỉ tài khoản Quản trị được cấp phép mới có quyền truy cập!';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!oldPass.trim() || !newPass.trim()) {
      setErrorMsg('Vui lòng nhập mật khẩu hiện tại và mật khẩu mới!');
      return;
    }
    if (newPass.trim() !== confirmNewPass.trim()) {
      setErrorMsg('Mật khẩu xác nhận không khớp với mật khẩu mới!');
      return;
    }

    setLoading(true);
    try {
      await changeMyPassword(oldPass, newPass);
      onShowToast('Đã cập nhật mật khẩu đăng nhập mới thành công!', 'success');
      setOldPass('');
      setNewPass('');
      setConfirmNewPass('');
      setLoginMode('credentials');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể đổi mật khẩu!';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-300 text-[10px] font-extrabold uppercase tracking-wider">
              <Lock className="w-3 h-3 text-amber-400" />
              CỔNG BẢO MẬT QUẢN TRỊ NỘI BỘ MIG
            </div>
            <h2 className="text-lg font-black tracking-tight">
              Đăng Nhập Quản Trị Hệ Thống
            </h2>
            <p className="text-xs text-slate-300">
              Nhập Username & Password đã được cấp quyền để truy cập hệ thống điều hành MIG Platform.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Active Session Notice if already logged in */}
          {currentUser && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[10px] font-extrabold uppercase text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Đang trong phiên quản trị
                </div>
                <div className="text-xs font-black text-slate-900">
                  {isRootStealth ? 'Quản Trị Viên Hệ Thống' : currentUser.fullName}
                </div>
                <div className="text-[11px] font-mono text-slate-600">
                  {isRootStealth
                    ? `admin • ${currentUser.departmentName}`
                    : `${currentUser.email} • ${currentUser.departmentName}`}
                </div>
              </div>
              <div className="flex flex-col gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('change_pass');
                    setErrorMsg(null);
                  }}
                  className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Đổi mật khẩu
                </button>
                {isSupremeAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      handleJumpRBAC();
                    }}
                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold"
                  >
                    Cấp quyền User
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await logoutUser();
                    onShowToast('Đã đăng xuất khỏi hệ thống quản trị.', 'info');
                    onClose();
                  }}
                  className="px-2.5 py-1 bg-red-100 hover:bg-red-200 text-red-700 rounded-lg text-[11px] font-bold"
                >
                  Đăng xuất
                </button>
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setLoginMode('credentials');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                loginMode === 'credentials'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Tài Khoản & Mật Khẩu</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode('admin_google');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                loginMode === 'admin_google'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-red-400" />
              <span>Google Quản Trị</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {loginMode === 'change_pass' && currentUser ? (
            <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 font-semibold">
                Đổi mật khẩu cho tài khoản: <strong>{currentUser.username || 'admin'}</strong>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mật khẩu hiện tại *
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={oldPass}
                  onChange={(e) => setOldPass(e.target.value)}
                  placeholder="Nhập mật khẩu hiện tại..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mật khẩu mới *
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="Nhập mật khẩu mới..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Xác nhận mật khẩu mới *
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={confirmNewPass}
                  onChange={(e) => setConfirmNewPass(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLoginMode('credentials')}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-extrabold shadow-sm"
                >
                  {loading ? 'Đang lưu...' : 'Lưu Mật Khẩu Mới'}
                </button>
              </div>
            </form>
          ) : loginMode === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tên đăng nhập (Username) hoặc Email *
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoFocus
                    value={usernameOrEmail}
                    onChange={(e) => setUsernameOrEmail(e.target.value)}
                    placeholder="Nhập username hoặc email được cấp quyền..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mật khẩu (Password) *
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu đăng nhập..."
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? 'Đang kiểm tra xác thực...' : 'Đăng Nhập Quản Trị'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminGoogleLogin} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                <div className="font-extrabold uppercase text-amber-800">
                  Xác Thực Google Quản Trị Hệ Thống
                </div>
                <p>
                  Chỉ tài khoản Google Quản trị đã được cấu hình bảo mật kèm mật khẩu xác thực mới có quyền đăng nhập qua cổng này.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Mật khẩu xác thực Quản trị *
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={adminGooglePass}
                    onChange={(e) => setAdminGooglePass(e.target.value)}
                    placeholder="Nhập mật khẩu Quản trị..."
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-all disabled:opacity-60 cursor-pointer"
              >
                <Mail className="w-4 h-4 text-red-400" />
                <span>
                  {loading
                    ? 'Đang xác thực...'
                    : 'Xác Thực Google Quản Trị'}
                </span>
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 text-center">
            Hệ thống Quản trị Điều hành MIG Platform — Phân quyền theo Ban Giám Đốc & các Khối/Phòng ban.
          </div>
        </div>
      </div>
    </div>
  );
};
