import { Modal } from '../common/Modal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { manageStaffAccount } from '../../lib/staffAccounts';
import { passwordIssue } from '../../../functions/src/policy';
import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { viLabel } from '../../lib/viLabels';
import { friendlyError } from '../../utils/friendlyError';
import {
  ERPUserAccount,
  ERPUserRole,
  ERPDepartmentCode,
  ERPDepartmentPermission
} from '../../types/erp';
import { DEPARTMENT_DIRECTORY, ALL_SUBSYSTEM_CODES } from '../../data/rbacSeedData';
import { MissingDeptPermissions } from './MissingDeptPermissions';
import {
  assignableOrgUnits,
  defaultOrgUnit,
  findOrgUnitById,
  orgUnitOfAccount,
  permissionGroupLabel
} from '../../utils/orgStructure';
import { OrgStructurePanel } from './OrgStructurePanel';
import { FinanceDutyField } from './FinanceDutyField';
import { AccountEntityField } from './AccountEntityField';
import { StaffHandoverModal } from './StaffHandoverModal';
import { financeDutyOf, type FinanceDuty } from '../../utils/dutyRoles';
import { SUBSYSTEMS } from '../../data/migData';
import { getSubsystemTheme } from '../../config/subsystemColors';
import {
  ShieldCheck,
  Crown,
  Users,
  Building2,
  History,
  Plus,
  Mail,
  CheckCircle2,
  Lock,
  Unlock,
  LogIn,
  Edit3,
  Trash2,
  Search,
  X,
  KeyRound
} from 'lucide-react';

interface RBACAccessManagerProps {
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onOpenLoginModal: () => void;
}

const ROLE_LABELS: Record<ERPUserRole, { label: string; badgeClass: string }> = {
  SUPREME_ADMIN: {
    label: 'ADMIN TỐI CAO (TOÀN QUYỀN)',
    badgeClass: 'bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-2xs'
  },
  DEPT_HEAD: {
    label: 'TRƯỞNG PHÒNG / QUẢN LÝ',
    badgeClass: 'bg-indigo-100 text-indigo-800 border border-indigo-200'
  },
  STAFF: {
    label: 'CHUYÊN VIÊN / NHÂN SỰ',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200'
  }
};

export const RBACAccessManager: React.FC<RBACAccessManagerProps> = ({
  onShowToast
}) => {
  const {
    userAccounts,
    deptPermissions,
    loginLogs,
    currentUser,
    isSupremeAdmin,
    upsertUserAccount,
    upsertDeptPermission,
    loginWithEmailQuick
  } = useERP();

  const [activeTab, setActiveTab] = useState<'users' | 'departments' | 'org' | 'logs'>('users');
  const [searchQuery, setSearchQuery] = useState('');
  // Thay đổi phòng ban / cấp quyền trên bảng chỉ lưu khi bấm "Lưu", tránh đổi nhầm do lỡ tay chọn.
  const [pendingRow, setPendingRow] = useState<Record<string, { unitId?: string; role?: ERPUserRole }>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [selectedDeptCode, setSelectedDeptCode] = useState<ERPDepartmentCode>('PHONG_KINH_DOANH');

  // Add / Edit User Modal state (No plaintext password stored or displayed)
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<ERPUserAccount | null>(null);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deletingUser, setDeletingUser] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [chosenPassword, setChosenPassword] = useState('');
  const [revealedPassword, setRevealedPassword] = useState('');
  const [showHandover, setShowHandover] = useState(false);
  const [editingUser, setEditingUser] = useState<ERPUserAccount | null>(null);
  const [uEmail, setUEmail] = useState('');
  const [uUsername, setUUsername] = useState('');
  const [uAltEmail, setUAltEmail] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uTitle, setUTitle] = useState('Chuyên viên Kinh doanh B2B');
  const [uDeptCode, setUDeptCode] = useState<ERPDepartmentCode>('PHONG_KINH_DOANH');
  const [uOrgUnitId, setUOrgUnitId] = useState('mig-kinh-doanh');
  const [uRole, setURole] = useState<ERPUserRole>('STAFF');
  const [uFinanceDuty, setUFinanceDuty] = useState<FinanceDuty>('KE_TOAN_VIEN');
  const [uEntity, setUEntity] = useState<'ALL' | 'MIG' | 'MVN' | 'MSG'>('MIG');
  const [uNotes, setUNotes] = useState('');

  const executiveDirectors = userAccounts
    .filter(
      (u) =>
        u.role !== 'SUPREME_ADMIN' &&
        (u.departmentCode === 'BAN_TONG_GIAM_DOC' ||
          u.departmentCode === 'PHONG_TAI_CHINH_KE_TOAN' ||
          u.departmentCode === 'PHONG_KINH_DOANH')
    )
    .slice(0, 3);

  const openAddUserModal = () => {
    if (!isSupremeAdmin) {
      onShowToast('Chỉ Quản trị viên Hệ thống mới có quyền cấp tài khoản đăng nhập mới!', 'error');
      return;
    }
    setEditingUser(null);
    setUEmail('');
    setUUsername('');
    setUAltEmail('');
    setUFullName('');
    setUTitle('Chuyên viên / Kỹ sư MIG');
    setUDeptCode('PHONG_KINH_DOANH');
    setUOrgUnitId('mig-kinh-doanh');
    setURole('STAFF');
    setUFinanceDuty('KE_TOAN_VIEN');
    setUEntity('MIG');
    setUNotes('');
    setChosenPassword('');
    setIsUserModalOpen(true);
  };

  const openEditUserModal = (user: ERPUserAccount) => {
    if (!isSupremeAdmin && currentUser?.id !== user.id) {
      onShowToast('Chỉ Quản trị viên Hệ thống mới có quyền sửa thông tin tài khoản!', 'error');
      return;
    }
    setEditingUser(user);
    setUEmail(user.email);
    setUUsername(user.username || user.email.split('@')[0]);
    setUAltEmail((user.alternateEmails || []).join(', '));
    setUFullName(user.fullName);
    setUTitle(user.title);
    setUDeptCode(user.departmentCode);
    setUOrgUnitId(orgUnitOfAccount(user)?.id || '');
    setURole(user.role);
    setUFinanceDuty(financeDutyOf(user) || 'KE_TOAN_VIEN');
    setUEntity(user.entity);
    setUNotes(user.notes || '');
    setIsUserModalOpen(true);
  };

  // Đơn vị trong form: theo pháp nhân đang chọn; đổi pháp nhân thì lấy đơn vị cùng nhóm quyền.
  const modalOrgUnits = (() => {
    const list = assignableOrgUnits(uEntity);
    const current = findOrgUnitById(uOrgUnitId);
    return current && current.legacy && !list.includes(current) ? [...list, current] : list;
  })();
  const modalOrgUnit =
    modalOrgUnits.find((u) => u.id === uOrgUnitId) ||
    modalOrgUnits.find((u) => u.permissionDept === uDeptCode) ||
    defaultOrgUnit(uEntity, uDeptCode);

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uEmail.trim() || !uUsername.trim() || !uFullName.trim()) {
      onShowToast('Vui lòng nhập đầy đủ Email, Username và Họ tên!', 'error');
      return;
    }

    const deptInfo = DEPARTMENT_DIRECTORY[uDeptCode];
    const orgUnit = modalOrgUnit;
    const altList = uAltEmail
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const cleanEmail = uEmail.trim().toLowerCase();
    if (!editingUser && chosenPassword.trim()) {
      const issue = passwordIssue(chosenPassword.trim());
      if (issue) {
        onShowToast(issue, 'error');
        return;
      }
    }
    const accountId = editingUser ? editingUser.id : `usr-${Date.now()}`;

    const userPayload: ERPUserAccount = {
      id: accountId,
      email: cleanEmail,
      username: uUsername.trim().toLowerCase(),
      alternateEmails: altList,
      fullName: uFullName.trim(),
      title: uTitle.trim(),
      departmentCode: orgUnit?.permissionDept || uDeptCode,
      departmentName: orgUnit?.name || deptInfo?.name || 'Kinh doanh',
      role: uRole,
      financeDuty:
        (orgUnit?.permissionDept || uDeptCode) === 'PHONG_TAI_CHINH_KE_TOAN' ? uFinanceDuty : undefined,
      entity: uRole === 'SUPREME_ADMIN' ? 'ALL' : uEntity,
      status: editingUser ? editingUser.status : 'ACTIVE',
      customSubsystems:
        uRole === 'SUPREME_ADMIN'
          ? ALL_SUBSYSTEM_CODES
          : editingUser?.customSubsystems,
      lastLoginAt: editingUser?.lastLoginAt || 'Chưa đăng nhập',
      loginCount: editingUser?.loginCount || 0,
      notes: uNotes.trim(),
      updatedAt: new Date().toISOString()
    };

    setAccountBusy(true);
    try {
      if (!editingUser) {
        const created = await manageStaffAccount({
          action: 'create',
          email: cleanEmail,
          password: chosenPassword.trim(),
          username: userPayload.username,
          fullName: userPayload.fullName,
          title: userPayload.title,
          departmentCode: userPayload.departmentCode,
          departmentName: userPayload.departmentName,
          role: userPayload.role,
          entity: userPayload.entity,
          financeDuty: userPayload.financeDuty,
          notes: userPayload.notes
        });
        setIsUserModalOpen(false);
        setRevealedPassword(created.temporaryPassword || '');
        onShowToast(created.message, 'success');
        return;
      }
      await upsertUserAccount(userPayload);
      setIsUserModalOpen(false);
      onShowToast(`Đã cập nhật phân quyền cho ${userPayload.fullName} (${userPayload.email})!`, 'success');
    } catch (err: unknown) {
      onShowToast(friendlyError(err, 'Chưa lưu được tài khoản. Thử lại sau.'), 'error');
    } finally {
      setAccountBusy(false);
    }
  };

  const changeLoginState = async (user: ERPUserAccount, action: 'disable' | 'enable' | 'resetPassword') => {
    if (!isSupremeAdmin) {
      onShowToast('Chỉ quản trị viên hệ thống mới được quản lý đăng nhập.', 'error');
      return;
    }
    setAccountBusy(true);
    try {
      const result = await manageStaffAccount({ action, email: user.email });
      if (result.temporaryPassword) setRevealedPassword(result.temporaryPassword);
      onShowToast(result.message, 'success');
    } catch (err) {
      onShowToast(friendlyError(err, 'Không thực hiện được thao tác. Thử lại sau.'), 'error');
    } finally {
      setAccountBusy(false);
    }
  };

  const handleToggleLock = async (user: ERPUserAccount) => {
    await changeLoginState(user, user.status === 'LOCKED' ? 'enable' : 'disable');
  };

  // Trước đây lỗi lưu quyền phòng ban bị nuốt: ô không đổi mà cũng không có thông báo nào.
  const reportPermissionSaveFailure = (perm: ERPDepartmentPermission, err: unknown) => {
    console.error('Lưu quyền phòng ban thất bại', err);
    onShowToast(
      `Chưa lưu được quyền của ${permissionGroupLabel(perm.deptCode)}. ${friendlyError(err, 'Thử lại sau ít phút.')}`,
      'error'
    );
  };

  const handleToggleSubsystemForDept = async (
    perm: ERPDepartmentPermission,
    subCode: string
  ) => {
    if (!isSupremeAdmin) {
      onShowToast('Chỉ Quản trị viên Hệ thống mới được sửa ma trận phân quyền!', 'error');
      return;
    }
    if (perm.deptCode === 'BAN_TONG_GIAM_DOC') {
      onShowToast(`Ban Tổng Giám Đốc luôn giữ toàn quyền ${ALL_SUBSYSTEM_CODES.length} phân hệ!`, 'info');
      return;
    }
    const hasSub = perm.allowedSubsystems.includes(subCode);
    const updatedList = hasSub
      ? perm.allowedSubsystems.filter((c) => c !== subCode)
      : [...perm.allowedSubsystems, subCode];

    try {
      await upsertDeptPermission({
        ...perm,
        allowedSubsystems: updatedList,
        updatedAt: new Date().toISOString()
      });
      onShowToast(`Đã cập nhật quyền truy cập phân hệ cho ${permissionGroupLabel(perm.deptCode)}!`, 'success');
    } catch (err) {
      reportPermissionSaveFailure(perm, err);
    }
  };

  const handleToggleDeptActionFlag = async (
    perm: ERPDepartmentPermission,
    field: 'canView' | 'canCreateEdit' | 'canApprove' | 'canSignSeal' | 'canExportPrint'
  ) => {
    if (!isSupremeAdmin) {
      onShowToast('Chỉ Quản trị viên Hệ thống mới có quyền thay đổi quyền hạn thao tác của Phòng ban!', 'error');
      return;
    }
    try {
      await upsertDeptPermission({
        ...perm,
        [field]: !perm[field],
        updatedAt: new Date().toISOString()
      });
      onShowToast(`Đã lưu cấu hình quyền thao tác của ${permissionGroupLabel(perm.deptCode)}!`, 'success');
    } catch (err) {
      reportPermissionSaveFailure(perm, err);
    }
  };

  const clearRow = (userId: string) =>
    setPendingRow((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });

  const rowChanged = (user: ERPUserAccount, currentUnitId?: string) => {
    const p = pendingRow[user.id];
    if (!p) return false;
    return (p.unitId !== undefined && p.unitId !== (currentUnitId || '')) ||
      (p.role !== undefined && p.role !== user.role);
  };

  // Lưu phòng ban và cấp quyền đã chọn trên một dòng. Báo lỗi rõ nếu không lưu được.
  const saveRow = async (user: ERPUserAccount, currentUnitId?: string) => {
    const p = pendingRow[user.id];
    if (!p) return;
    const unitChanged = p.unitId !== undefined && p.unitId !== (currentUnitId || '');
    const unit = unitChanged ? findOrgUnitById(p.unitId as string) : null;
    if (unitChanged && (!unit || !unit.permissionDept)) {
      onShowToast('Phòng ban đã chọn chưa gắn nhóm quyền, chưa lưu được.', 'error');
      return;
    }
    const role = p.role ?? user.role;
    setSavingRowId(user.id);
    try {
      await upsertUserAccount({
        ...user,
        ...(unit ? { departmentCode: unit.permissionDept as ERPUserAccount['departmentCode'], departmentName: unit.name } : {}),
        role,
        entity: role === 'SUPREME_ADMIN' ? 'ALL' : user.entity,
        updatedAt: new Date().toISOString()
      });
      const parts = [
        unit ? `phòng ban: ${unit.name}` : '',
        role !== user.role ? `cấp quyền: ${ROLE_LABELS[role].label}` : ''
      ].filter(Boolean);
      onShowToast(`Đã lưu ${user.fullName} (${parts.join(', ')})`, 'success');
      clearRow(user.id);
    } catch (error) {
      console.error('Lưu phân quyền thất bại', error);
      onShowToast(`Chưa lưu được thay đổi của ${user.fullName}. ${friendlyError(error, 'Thử lại sau ít phút.')}`, 'error');
    } finally {
      setSavingRowId(null);
    }
  };

  const filteredUsers = userAccounts.filter((u) => {
    if (deptFilter !== 'ALL' && u.departmentCode !== deptFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      u.fullName.toLowerCase().includes(q) ||
      u.title.toLowerCase().includes(q) ||
      (u.departmentName || '').toLowerCase().includes(q) ||
      (orgUnitOfAccount(u)?.name || '').toLowerCase().includes(q) ||
      u.alternateEmails?.some((a) => a.toLowerCase().includes(q))
    );
  });

  const activeDeptPerm =
    deptPermissions.find((d) => d.deptCode === selectedDeptCode) || deptPermissions[0];

  return (
    <div className="space-y-6">
      {/* Top Banner: Executive Directors Highlight */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-6 rounded-2xl border border-slate-800 shadow-lg space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              BAN TỔNG GIÁM ĐỐC ĐIỀU HÀNH & PHÂN QUYỀN RBAC ZERO-TRUST
            </div>
            <h3 className="text-lg sm:text-xl font-black tracking-tight text-white">
              Hệ Thống Quản Trị Định Danh (Firebase Auth) & Ma Trận Phân Quyền Phòng Ban
            </h3>
            <p className="text-xs text-slate-300 max-w-3xl">
              Mọi nhân sự vào làm việc xác thực trực tiếp qua Firebase Authentication (Google OAuth 2.0 & Email). Tuyệt đối không lưu mật khẩu thô trên cơ sở dữ liệu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isSupremeAdmin && (
              <button
                onClick={openAddUserModal}
                className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-md transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Cấp Quyền Tài Khoản Mới</span>
              </button>
            )}
            {isSupremeAdmin && (
              <button
                onClick={() => setShowHandover(true)}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/30 rounded-xl text-xs font-extrabold transition-colors"
              >
                Bàn giao tài khoản (mật khẩu tạm hàng loạt)
              </button>
            )}
          </div>
        </div>

        {/* 3 Executive Directors Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {executiveDirectors.map((director) => {
            const isCurrent = currentUser?.id === director.id;
            return (
              <div
                key={director.id}
                className={`p-4 rounded-xl border transition-colors flex flex-col justify-between space-y-3 ${
                  isCurrent
                    ? 'bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-900 border-amber-400 ring-2 ring-amber-400/30'
                    : 'bg-slate-800/70 border-slate-700/80 hover:border-slate-600'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 flex items-center gap-1">
                      <Crown className="w-3 h-3" /> BAN GIÁM ĐỐC ĐIỀU HÀNH
                    </span>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        Đang đăng nhập
                      </span>
                    )}
                  </div>

                  <div>
                    <h4 className="text-sm font-black text-white">{director.fullName}</h4>
                    <div className="text-[11px] font-semibold text-amber-300/90 mt-0.5">
                      {director.title}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Email công vụ:</span>
                      <span className="font-mono font-bold text-blue-300">{director.email}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Định danh:</span>
                      <span className="font-mono font-bold text-amber-300">
                        {director.username || director.email.split('@')[0]}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Phạm vi pháp nhân:</span>
                      <span className="font-bold text-emerald-400">Tất cả (MIG • MVN • MSG)</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {isSupremeAdmin && (
                    <button
                      onClick={() => openEditUserModal(director)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold border border-slate-700 flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" /> Sửa Phân Quyền
                    </button>
                  )}

                  {!isCurrent && isSupremeAdmin ? (
                    <button
                      onClick={async () => {
                        try {
                          const acc = await loginWithEmailQuick(director.email);
                          onShowToast(`Đã chuyển phiên làm việc sang: ${acc.fullName}`, 'success');
                        } catch (err) {
                          onShowToast(friendlyError(err, 'Không chuyển được phiên xem thử.'), 'error');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 shadow-xs"
                    >
                      <LogIn className="w-3 h-3" /> Kiểm tra phiên
                    </button>
                  ) : (
                    <span className="text-[11px] text-emerald-400 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Đã cấp quyền
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab('users')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors ${
                activeTab === 'users'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Users className="w-4 h-4 text-blue-500" />
              <span>1. Danh Sách Tài Khoản Được Cấp Quyền ({userAccounts.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('departments')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors ${
                activeTab === 'departments'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Building2 className="w-4 h-4 text-indigo-500" />
              <span>2. Cấp Quyền Theo Phòng Ban ({deptPermissions.length} Khối/Phòng)</span>
            </button>

            <button
              onClick={() => setActiveTab('org')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors ${
                activeTab === 'org'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Building2 className="w-4 h-4 text-emerald-500" />
              <span>Sơ Đồ Tổ Chức</span>
            </button>

            <button
              onClick={() => setActiveTab('logs')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors ${
                activeTab === 'logs'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <History className="w-4 h-4 text-emerald-500" />
              <span>3. Nhật Ký Xác Thực Làm Việc ({loginLogs.length})</span>
            </button>
          </div>

          <div className="text-xs text-slate-600 flex items-center gap-2">
            <span>Phiên hiện tại:</span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 font-bold">
              {currentUser ? `${currentUser.fullName} (${currentUser.email})` : 'Chưa đăng nhập'}
            </span>
          </div>
        </div>

        {/* TAB 1: DANH SÁCH TÀI KHOẢN ĐĂNG NHẬP */}
        {activeTab === 'users' && (
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo username, email công vụ, họ tên, phòng ban..."
                  className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="p-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold text-xs"
                >
                  <option value="ALL">Tất cả Phòng ban ({userAccounts.length})</option>
                  {(Object.keys(DEPARTMENT_DIRECTORY) as ERPDepartmentCode[]).map((code) => (
                    <option key={code} value={code}>
                      {permissionGroupLabel(code)}
                    </option>
                  ))}
                </select>

                {isSupremeAdmin && (
                  <button
                    onClick={openAddUserModal}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs"
                  >
                    <Plus className="w-4 h-4" /> Tạo tài khoản
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="p-3">Email Được Cấp Quyền</th>
                    <th className="p-3">Họ Tên & Chức Danh</th>
                    <th className="p-3">Phòng Ban Được Phân Công</th>
                    <th className="p-3">Cấp Quyền Hệ Thống</th>
                    <th className="p-3">Pháp Nhân</th>
                    <th className="p-3">Đăng Nhập Gần Nhất</th>
                    <th className="p-3">Trạng Thái</th>
                    <th className="p-3 text-right sticky right-0 bg-slate-100 shadow-[-6px_0_8px_-6px_rgba(15,23,42,0.18)]">Thao Tác Quản Trị</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredUsers.map((user) => {
                    const deptInfo = DEPARTMENT_DIRECTORY[user.departmentCode];
                    const rowUnit = orgUnitOfAccount(user);
                    const rowUnits = (() => {
                      const list = assignableOrgUnits(user.entity);
                      return rowUnit && !list.includes(rowUnit) ? [...list, rowUnit] : list;
                    })();
                    const roleInfo = ROLE_LABELS[user.role] || ROLE_LABELS.STAFF;
                    const isActiveSession = currentUser?.id === user.id;
                    const displayUsername = user.username || user.email.split('@')[0];

                    return (
                      <tr
                        key={user.id}
                        className={`transition-colors ${
                          isActiveSession ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-red-500 shrink-0" />
                            <span className="font-mono font-bold text-blue-700">
                              {user.email}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono pl-5 mt-0.5" title="Đăng nhập qua Firebase Auth, không lưu mật khẩu thô">
                            ID: <span className="font-bold text-slate-800">{displayUsername}</span>
                          </div>
                          {user.alternateEmails && user.alternateEmails.length > 0 && (
                            <div className="text-[10px] text-slate-400 font-mono pl-5 mt-0.5">
                              Alias: {user.alternateEmails.join(', ')}
                            </div>
                          )}
                        </td>


                        <td className="p-3">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{user.fullName}</span>
                            {user.role === 'SUPREME_ADMIN' && (
                              <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">{user.title}</div>
                        </td>

                        <td className="p-3">
                          <select
                            value={pendingRow[user.id]?.unitId ?? (rowUnit?.id || '')}
                            disabled={!isSupremeAdmin || savingRowId === user.id}
                            onChange={(e) => {
                              const unitId = e.target.value;
                              setPendingRow((prev) => ({ ...prev, [user.id]: { ...prev[user.id], unitId } }));
                            }}
                            className={`max-w-[180px] px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                              deptInfo?.badgeColor || 'bg-slate-100 text-slate-800 border-slate-200'
                            }`}
                          >
                            {rowUnits.map((unit) => (
                              <option key={unit.id} value={unit.id}>
                                {unit.name}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="p-3 whitespace-nowrap">
                          <select
                            value={pendingRow[user.id]?.role ?? user.role}
                            disabled={!isSupremeAdmin || savingRowId === user.id}
                            onChange={(e) => {
                              const role = e.target.value as ERPUserRole;
                              setPendingRow((prev) => ({ ...prev, [user.id]: { ...prev[user.id], role } }));
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold ${roleInfo.badgeClass}`}
                          >
                            <option value="SUPREME_ADMIN" className="bg-white text-slate-900">
                              ADMIN TỐI CAO (TOÀN QUYỀN)
                            </option>
                            <option value="DEPT_HEAD" className="bg-white text-slate-900">
                              TRƯỞNG PHÒNG / QUẢN LÝ
                            </option>
                            <option value="STAFF" className="bg-white text-slate-900">
                              CHUYÊN VIÊN / NHÂN SỰ
                            </option>
                          </select>
                          {rowChanged(user, rowUnit?.id) && (
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingRowId === user.id}
                                onClick={() => saveRow(user, rowUnit?.id)}
                                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold disabled:opacity-60"
                              >
                                {savingRowId === user.id ? 'Đang lưu...' : 'Lưu'}
                              </button>
                              <button
                                type="button"
                                disabled={savingRowId === user.id}
                                onClick={() => clearRow(user.id)}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </td>

                        <td className="p-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                          {user.entity === 'ALL' ? 'Tất cả (ALL)' : user.entity}
                        </td>

                        <td className="p-3 text-slate-600 whitespace-nowrap">
                          <div className="font-mono text-[11px]">{user.lastLoginAt || '—'}</div>
                          <div className="text-[10px] text-slate-400">
                            {user.loginCount || 0} phiên làm việc
                          </div>
                        </td>

                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              user.status === 'ACTIVE'
                                ? 'bg-emerald-100 text-emerald-800'
                                : user.status === 'LOCKED'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {user.status === 'ACTIVE'
                              ? 'Đang hoạt động'
                              : user.status === 'LOCKED'
                              ? 'Tạm khóa'
                              : user.status === 'DELETED'
                              ? 'Đã xóa'
                              : 'Chờ phê duyệt'}
                          </span>
                        </td>

                        <td className={`p-3 text-right sticky right-0 shadow-[-6px_0_8px_-6px_rgba(15,23,42,0.18)] ${isActiveSession ? 'bg-blue-50' : 'bg-white'}`}>
                          <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-[150px] max-w-[230px] ml-auto">
                            {isSupremeAdmin && !isActiveSession && user.status === 'ACTIVE' && (
                              <button
                                onClick={async () => {
                                  try {
                                    const acc = await loginWithEmailQuick(user.email);
                                    onShowToast(
                                      `Đã chuyển phiên kiểm tra phân quyền sang: ${acc.fullName} (${acc.email})`,
                                      'info'
                                    );
                                  } catch (err) {
                                    onShowToast(friendlyError(err, 'Không chuyển được phiên xem thử.'), 'error');
                                  }
                                }}
                                title="Kiểm tra phân quyền dưới góc nhìn tài khoản này"
                                className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg font-bold text-[11px] flex items-center gap-1"
                              >
                                <LogIn className="w-3 h-3" /> Kiểm tra quyền
                              </button>
                            )}
                            {isSupremeAdmin && (
                              <>
                                <button
                                  onClick={() => openEditUserModal(user)}
                                  title="Chỉnh sửa Email & Quyền"
                                  className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={accountBusy}
                                  onClick={() => changeLoginState(user, 'resetPassword')}
                                  className="px-2 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-bold"
                                >
                                  Đặt lại mật khẩu
                                </button>
                                <button
                                  type="button"
                                  disabled={accountBusy}
                                  onClick={() => handleToggleLock(user)}
                                  title={user.status === 'LOCKED' ? 'Mở khóa' : 'Tạm khóa'}
                                  className={`p-1.5 rounded-lg ${
                                    user.status === 'LOCKED'
                                      ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                      : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                                  }`}
                                >
                                  {user.status === 'LOCKED' ? (
                                    <>
                                      <Unlock className="w-3.5 h-3.5" /> Mở khóa
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="w-3.5 h-3.5" /> Tạm khóa
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={accountBusy || currentUser?.id === user.id}
                                  onClick={() => setUserToDelete(user)}
                                  title="Xóa"
                                  className="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Xóa
                                </button>
                              </>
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
        )}

        {/* TAB 2: MA TRẬN CẤP QUYỀN THEO PHÒNG BAN */}
        {activeTab === 'departments' && (
          <MissingDeptPermissions
            deptPermissions={deptPermissions}
            isSupremeAdmin={isSupremeAdmin}
            upsertDeptPermission={upsertDeptPermission}
            onShowToast={onShowToast}
          />
        )}
        {activeTab === 'departments' && activeDeptPerm && (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column: List of 9 Departments */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase text-slate-500 tracking-wider px-1">
                  Chọn Phòng Ban / Khối Nghiệp Vụ ({deptPermissions.length})
                </div>
                <div className="space-y-1.5">
                  {deptPermissions.map((dept) => {
                    const isSelected = dept.deptCode === selectedDeptCode;
                    return (
                      <button
                        key={dept.id}
                        onClick={() => setSelectedDeptCode(dept.deptCode)}
                        className={`w-full p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        <div className="space-y-0.5 truncate">
                          <div className="font-bold text-xs truncate">{permissionGroupLabel(dept.deptCode)}</div>
                          <div
                            className={`text-[11px] truncate ${
                              isSelected ? 'text-indigo-100' : 'text-slate-500'
                            }`}
                          >
                            Trưởng bộ phận: {dept.leadName}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold shrink-0 ${
                            isSelected
                              ? 'bg-white text-indigo-700'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {dept.allowedSubsystems.length}/{ALL_SUBSYSTEM_CODES.length} Phân hệ
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right 2 Columns: Permission Matrix for Selected Department */}
              <div className="lg:col-span-2 bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                  <div>
                    <span className="px-2.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono text-[10px] font-bold">
                      MÃ PHÒNG BAN: {activeDeptPerm.deptCode}
                    </span>
                    <h4 className="text-base font-black text-slate-900 mt-1">
                      {permissionGroupLabel(activeDeptPerm.deptCode)}
                    </h4>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {activeDeptPerm.description.replace(
                        /cả 20 phân hệ/g,
                        `cả ${ALL_SUBSYSTEM_CODES.length} phân hệ`
                      )}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <span className="text-slate-500 block">Số phân hệ được cấp:</span>
                    <span className="text-lg font-black text-indigo-700 font-mono">
                      {activeDeptPerm.allowedSubsystems.length} / {ALL_SUBSYSTEM_CODES.length} Phân hệ
                    </span>
                  </div>
                </div>

                {/* Operational Action Permissions */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Quyền Thao Tác Nghiệp Vụ Của Phòng Ban Này:
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                    {(
                      [
                        { key: 'canView', label: 'Xem dữ liệu' },
                        { key: 'canCreateEdit', label: 'Tạo & Sửa hồ sơ' },
                        { key: 'canApprove', label: 'Duyệt cấp phòng' },
                        { key: 'canSignSeal', label: 'Ký số & Đóng dấu' },
                        { key: 'canExportPrint', label: 'In A4 & Xuất Word' }
                      ] as const
                    ).map((act) => {
                      const checked = activeDeptPerm[act.key];
                      return (
                        <button
                          key={act.key}
                          onClick={() => handleToggleDeptActionFlag(activeDeptPerm, act.key)}
                          className={`p-2.5 rounded-xl border font-bold flex items-center gap-2 transition-colors ${
                            checked
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-white border-slate-200 text-slate-400'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            readOnly
                            className="rounded text-emerald-600"
                          />
                          <span className="truncate">{act.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Subsystem toggle grid */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Tick Chọn Các Phân Hệ Cho Phép Nhân Sự Thuộc Phòng Ban Này Truy Cập:
                    </span>
                    {isSupremeAdmin && activeDeptPerm.deptCode !== 'BAN_TONG_GIAM_DOC' && (
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          onClick={async () => {
                            try {
                              await upsertDeptPermission({
                                ...activeDeptPerm,
                                allowedSubsystems: ALL_SUBSYSTEM_CODES,
                                updatedAt: new Date().toISOString()
                              });
                              onShowToast(
                                `Đã cấp toàn bộ ${ALL_SUBSYSTEM_CODES.length} phân hệ cho ${permissionGroupLabel(activeDeptPerm.deptCode)}`,
                                'success'
                              );
                            } catch (err) {
                              reportPermissionSaveFailure(activeDeptPerm, err);
                            }
                          }}
                          className="text-indigo-600 hover:underline font-bold"
                        >
                          Chọn tất cả ({ALL_SUBSYSTEM_CODES.length})
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {SUBSYSTEMS.map((sub) => {
                      const isAllowed = activeDeptPerm.allowedSubsystems.includes(sub.code);
                      const theme = getSubsystemTheme(sub.code);
                      return (
                        <div
                          key={sub.code}
                          onClick={() => handleToggleSubsystemForDept(activeDeptPerm, sub.code)}
                          className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                            isAllowed
                              ? 'bg-white border-indigo-300 shadow-2xs'
                              : 'bg-slate-100/70 border-slate-200 opacity-60 hover:opacity-90'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 truncate">
                            <input
                              type="checkbox"
                              checked={isAllowed}
                              readOnly
                              className="rounded text-indigo-600 w-4 h-4 shrink-0"
                            />
                            <span
                              className={`font-mono text-[10px] px-1.5 py-0.5 rounded border font-bold shrink-0 ${theme.numBadge}`}
                            >
                              {sub.number}
                            </span>
                            <div className="truncate">
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {sub.title}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                Đầu mối: {sub.leadDept}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                              isAllowed
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {isAllowed ? 'Được phép' : 'Bị khóa'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: NHẬT KÝ ĐĂNG NHẬP LÀM VIỆC */}
        {activeTab === 'org' && <OrgStructurePanel accounts={userAccounts} />}

        {activeTab === 'logs' && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Nhật Ký Xác Thực Firebase Auth & Phiên Làm Việc Thực Tế
                </h4>
                <p className="text-xs text-slate-500">
                  Mọi lượt đăng nhập (bao gồm cả Quản trị viên tối cao) đều được ghi vết bất biến trên Firestore (<code>erp_login_logs</code>).
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="p-3">Thời Gian Đăng Nhập</th>
                    <th className="p-3">Email Xác Thực</th>
                    <th className="p-3">Người Đăng Nhập</th>
                    <th className="p-3">Phòng Ban</th>
                    <th className="p-3">Cấp Quyền</th>
                    <th className="p-3">Phương Thức Xác Thực</th>
                    <th className="p-3 text-right">Trạng Thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loginLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-slate-700 whitespace-nowrap">
                        {log.timestamp}
                      </td>
                      <td className="p-3 font-mono font-bold text-blue-700">
                        {log.email}
                      </td>
                      <td className="p-3 font-bold text-slate-900">{log.fullName}</td>
                      <td className="p-3 text-slate-700">{log.departmentName}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            ROLE_LABELS[log.role]?.badgeClass || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {ROLE_LABELS[log.role]?.label || viLabel(log.role)}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600">{viLabel(log.authMethod)}</td>
                      <td className="p-3 text-right">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          Hợp lệ ({viLabel(log.status)})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Modal Thêm / Chỉnh Sửa Tài Khoản Được Cấp Quyền */}
      {isUserModalOpen && (
        <Modal open onClose={() => setIsUserModalOpen(false)} className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-bold">
                  {editingUser
                    ? `Cập Nhật Tài Khoản & Phân Quyền: ${editingUser.fullName}`
                    : 'Tạo hồ sơ tài khoản mới'}
                </h3>
              </div>
              <button
                onClick={() => setIsUserModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-4 text-xs">
              {!editingUser && (
                <>
                  <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sky-950 leading-relaxed">
                    Tạo tài khoản đăng nhập MIG. Mật khẩu tạm hiện một lần để sao chép. Nhân sự phải đổi mật khẩu khi đăng nhập lần đầu. Email đã dùng ở ứng dụng khác sẽ bị từ chối, không tiếp quản.
                  </p>
                  <label className="block font-bold text-slate-700">
                    Mật khẩu tạm (để trống để hệ thống sinh)
                    <input
                      type="password"
                      value={chosenPassword}
                      onChange={(event) => setChosenPassword(event.target.value)}
                      placeholder="Ít nhất 12 ký tự, hoa, thường, số, ký tự đặc biệt"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 font-normal"
                    />
                  </label>
                </>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Địa chỉ Email Được Cấp Quyền *
                  </label>
                  <input
                    type="email"
                    required
                    value={uEmail}
                    onChange={(e) => {
                      setUEmail(e.target.value);
                      if (!editingUser && !uUsername) {
                        setUUsername(e.target.value.split('@')[0]);
                      }
                    }}
                    placeholder="Ví dụ: nhanvien@mig.com.vn"
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mã Định Danh (Username) *
                  </label>
                  <input
                    type="text"
                    required
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    placeholder="Ví dụ: nguyenvanhai"
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Email Phụ / Alias (Cách nhau bằng dấu phẩy nếu có)
                </label>
                <input
                  type="text"
                  value={uAltEmail}
                  onChange={(e) => setUAltEmail(e.target.value)}
                  placeholder="Ví dụ: tenphu@gmail.com"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Họ và Tên Nhân Sự *
                  </label>
                  <input
                    type="text"
                    required
                    value={uFullName}
                    onChange={(e) => setUFullName(e.target.value)}
                    placeholder="Nhập họ và tên..."
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Chức Danh / Vị Trí *
                  </label>
                  <input
                    type="text"
                    required
                    value={uTitle}
                    onChange={(e) => setUTitle(e.target.value)}
                    placeholder="Ví dụ: Kỹ sư R&D / Chuyên viên KD"
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <AccountEntityField
                value={uEntity}
                locked={uRole === 'SUPREME_ADMIN'}
                onChange={(next) => {
                  setUEntity(next);
                  // MIG và "mọi công ty" dùng chung cơ cấu MIG: giữ đơn vị đang chọn nếu vẫn hợp lệ.
                  const keep = assignableOrgUnits(next).some((u) => u.id === modalOrgUnit?.id);
                  setUOrgUnitId(keep ? modalOrgUnit?.id || '' : defaultOrgUnit(next, uDeptCode)?.id || '');
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Phòng Ban Trực Thuộc *
                  </label>
                  <select
                    value={modalOrgUnit?.id || ''}
                    onChange={(e) => {
                      const unit = findOrgUnitById(e.target.value);
                      if (!unit || !unit.permissionDept) return;
                      setUOrgUnitId(unit.id);
                      setUDeptCode(unit.permissionDept);
                    }}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  >
                    {modalOrgUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Cấp Quyền Hệ Thống *
                  </label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as ERPUserRole)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-indigo-700"
                  >
                    <option value="STAFF">CHUYÊN VIÊN / NHÂN SỰ (Theo Phòng ban)</option>
                    <option value="DEPT_HEAD">TRƯỞNG PHÒNG / QUẢN LÝ</option>
                    <option value="SUPREME_ADMIN">
                      ADMIN TỐI CAO (Toàn quyền {ALL_SUBSYSTEM_CODES.length}/{ALL_SUBSYSTEM_CODES.length})
                    </option>
                  </select>
                </div>
              </div>

              <FinanceDutyField departmentCode={uDeptCode} value={uFinanceDuty} onChange={setUFinanceDuty} />

              {isSupremeAdmin && <p className="text-sm text-slate-600">Dùng “Đặt lại mật khẩu” để cấp mật khẩu tạm và yêu cầu nhân sự đổi trước khi tiếp tục.</p>}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Ghi chú phân quyền / Phạm vi công việc
                </label>
                <input
                  type="text"
                  value={uNotes}
                  onChange={(e) => setUNotes(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={accountBusy}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl font-bold shadow-sm"
                >
                  {accountBusy ? 'Đang lưu...' : editingUser ? 'Lưu phân quyền' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
      <ConfirmDialog
        open={!!userToDelete}
        title="Xóa đăng nhập?"
        message={
          userToDelete
            ? `Xóa đăng nhập của ${userToDelete.fullName}. Hồ sơ vẫn được giữ để kiểm toán. Nhập đúng email để xác nhận.`
            : ''
        }
        requireText={userToDelete?.email}
        busy={deletingUser}
        onClose={() => setUserToDelete(null)}
        onConfirm={async () => {
          if (!userToDelete) return;
          setDeletingUser(true);
          try {
            const result = await manageStaffAccount({ action: 'delete', email: userToDelete.email });
            onShowToast(result.message, 'info');
            setUserToDelete(null);
          } catch (err) {
            onShowToast(friendlyError(err, 'Không xóa được tài khoản. Thử lại sau.'), 'error');
          } finally {
            setDeletingUser(false);
          }
        }}
      />
      <StaffHandoverModal
        open={showHandover}
        onClose={() => setShowHandover(false)}
        accounts={userAccounts}
        currentUserId={currentUser?.id}
        onShowToast={onShowToast}
      />
      <Modal
        open={!!revealedPassword}
        onClose={() => setRevealedPassword('')}
        className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/70 p-4"
      >
        <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 text-xs">
          <h3 className="text-sm font-bold text-slate-900">Mật khẩu tạm — chỉ hiện một lần</h3>
          <p className="font-mono text-sm font-bold text-slate-900 break-all">{revealedPassword}</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(revealedPassword).then(() => onShowToast('Đã sao chép mật khẩu.', 'info'))}
              className="rounded-lg bg-slate-100 px-4 py-2 font-bold"
            >
              Sao chép
            </button>
            <button
              type="button"
              onClick={() => setRevealedPassword('')}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white"
            >
              Đã lưu
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
