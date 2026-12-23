import { Modal } from '../common/Modal';
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { MyLabourProfile } from './labour/MyLabourProfile';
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
    sendPasswordReset,
    logoutUser
  } = useERP();

  const [loginMode, setLoginMode] = useState<'google_sso' | 'email_auth' | 'reset_pass'>('google_sso');
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [myProfileOpen, setMyProfileOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!usernameOrEmail.trim() || !password.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ Email công vụ và Mật khẩu xác thực Firebase Auth!');
      return;
    }

    setLoading(true);
    try {
      const acc = await loginWithCredentials(usernameOrEmail, password);
      onShowToast(
        acc.accountKind === 'CUSTOMER'
          ? `Đăng nhập cổng khách hàng thành công: ${acc.fullName}`
          : `Đăng nhập quản trị thành công: ${acc.fullName} (${acc.departmentName})`,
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
          : 'Không thể xác thực tài khoản qua Firebase Auth!';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSsoLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const acc = await loginWithGoogle();
      onShowToast(
        acc.accountKind === 'CUSTOMER'
          ? `Đăng nhập cổng khách hàng thành công: ${acc.fullName}`
          : `Đăng nhập bằng Google thành công: ${acc.fullName} (${acc.departmentName})`,
        'success'
      );
      onLoginSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể xác thực Google OAuth 2.0. Vui lòng kiểm tra quyền truy cập của Email!';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!resetEmail.trim()) {
      setErrorMsg('Vui lòng nhập địa chỉ Email đã đăng ký để nhận liên kết đặt lại mật khẩu!');
      return;
    }

    setLoading(true);
    try {
      await sendPasswordReset(resetEmail);
      onShowToast(
        `Đã gửi email đặt lại mật khẩu Firebase Auth tới ${resetEmail.trim()}!`,
        'success'
      );
      setResetEmail('');
      setLoginMode('email_auth');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể gửi email đặt lại mật khẩu!';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
    <Modal open onClose={onClose} className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-300 text-[10px] font-extrabold uppercase tracking-wider">
              <Lock className="w-3 h-3 text-amber-400" />
              XÁC THỰC FIREBASE AUTH • ZERO-TRUST RBAC
            </div>
            <h2 className="text-lg font-black tracking-tight">
              Đăng Nhập Quản Trị Hệ Thống
            </h2>
            <p className="text-xs text-slate-300">
              Xác thực bảo mật qua Google OAuth 2.0 hoặc Email công vụ đã được cấp quyền trên MIG Platform.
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
                  {currentUser.fullName}
                </div>
                <div className="text-[11px] font-mono text-slate-600">
                  {currentUser.email} • {currentUser.departmentName}
                </div>
              </div>
              <div className="flex flex-col gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(currentUser.email);
                    setLoginMode('reset_pass');
                    setErrorMsg(null);
                  }}
                  className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Đặt lại MK
                </button>
                {currentUser.accountKind !== 'CUSTOMER' && (
                  <button
                    type="button"
                    onClick={() => setMyProfileOpen(true)}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold"
                  >
                    Hồ sơ của tôi
                  </button>
                )}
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
                setLoginMode('google_sso');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                loginMode === 'google_sso'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-red-400" />
              <span>Google OAuth 2.0</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode('email_auth');
                setErrorMsg(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                loginMode === 'email_auth'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Email & Mật Khẩu</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {loginMode === 'reset_pass' ? (
            <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 font-semibold">
                Hệ thống Firebase Authentication sẽ gửi liên kết đặt lại mật khẩu bảo mật trực tiếp tới hộp thư của bạn.
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Địa chỉ Email công vụ *
                </label>
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Nhập email công vụ (@mig.com.vn)..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLoginMode('email_auth')}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-extrabold shadow-sm"
                >
                  {loading ? 'Đang gửi...' : 'Gửi Email Đặt Lại MK'}
                </button>
              </div>
            </form>
          ) : loginMode === 'google_sso' ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-950 space-y-1">
                <div className="font-extrabold uppercase text-blue-800">
                  Đăng Nhập Một Chạm Qua Google (Firebase Auth)
                </div>
                <p>
                  Sử dụng tài khoản Google công vụ đã được Ban Tổng Giám Đốc / Quản trị viên cấp quyền trong danh mục RBAC để truy cập.
                </p>
              </div>

              <button
                type="button"
                onClick={handleGoogleSsoLogin}
                disabled={loading}
                className="w-full py-3.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Mail className="w-4 h-4 text-red-400" />
                <span>
                  {loading
                    ? 'Đang kết nối Google OAuth 2.0...'
                    : 'Đăng Nhập Bằng Tài Khoản Google'}
                </span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleEmailAuthSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email công vụ hoặc Username *
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoFocus
                    value={usernameOrEmail}
                    onChange={(e) => setUsernameOrEmail(e.target.value)}
                    placeholder="Ví dụ: tencuaban@mig.com.vn"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Mật khẩu xác thực Firebase *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(usernameOrEmail.includes('@') ? usernameOrEmail : '');
                      setLoginMode('reset_pass');
                      setErrorMsg(null);
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Quên mật khẩu?
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu..."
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
                className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? 'Đang xác thực Firebase...' : 'Đăng Nhập Quản Trị'}</span>
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 text-center">
            Hệ thống Quản trị Điều hành MIG Platform — Xác thực tập trung qua Firebase Authentication.
          </div>
        </div>
      </div>
    </Modal>
    {currentUser?.accountKind !== 'CUSTOMER' && (
      <MyLabourProfile open={myProfileOpen} onClose={() => setMyProfileOpen(false)} />
    )}
    </>
  );
};
