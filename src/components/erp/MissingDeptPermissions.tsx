import React, { useState } from 'react';
import type { ERPDepartmentPermission } from '../../types/erp';
import { INITIAL_DEPT_PERMISSIONS } from '../../data/rbacSeedData';
import { missingDeptPermissions } from '../../utils/deptPermissionSetup';
import { friendlyError } from '../../utils/friendlyError';
import { SUBSYSTEMS } from '../../data/migData';

/** Số phân hệ người dùng quen nhìn (01, KD04, 20...) thay cho mã nội bộ. */
function subsystemNumber(code: string): string {
  return SUBSYSTEMS.find((item) => item.code === code)?.number || code;
}

interface Props {
  deptPermissions: ERPDepartmentPermission[];
  isSupremeAdmin: boolean;
  upsertDeptPermission: (perm: ERPDepartmentPermission) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

/**
 * Phòng ban có trong phần mềm nhưng dữ liệu thật (erp_departments) chưa có cấu hình quyền, ví dụ
 * Trung tâm Nghiên cứu PTSP thêm 12/2026. Quản trị bấm tạo bằng cấu hình mặc định rồi chỉnh như phòng khác.
 */
export const MissingDeptPermissions: React.FC<Props> = ({ deptPermissions, isSupremeAdmin, upsertDeptPermission, onShowToast }) => {
  const [busy, setBusy] = useState('');
  const missing = missingDeptPermissions(deptPermissions, INITIAL_DEPT_PERMISSIONS);
  if (missing.length === 0) return null;
  return (
    <div className="mx-6 mt-6 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
      <p className="font-bold">Phòng ban chưa có cấu hình quyền trên dữ liệu thật. Nhân sự gán vào đây chưa mở được phân hệ nào.</p>
      {missing.map((perm) => (
        <div key={perm.id} className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {perm.deptName}: mặc định {perm.allowedSubsystems.length} phân hệ — {perm.allowedSubsystems.map(subsystemNumber).join(', ')}
          </span>
          {isSupremeAdmin ? (
            <button
              type="button"
              disabled={!!busy}
              onClick={async () => {
                setBusy(perm.id);
                try {
                  await upsertDeptPermission({ ...perm, updatedAt: new Date().toISOString() });
                  onShowToast(`Đã tạo cấu hình quyền cho ${perm.deptName}.`, 'success');
                } catch (error) {
                  onShowToast(friendlyError(error, 'Không tạo được cấu hình quyền. Thử lại sau.'), 'error');
                } finally {
                  setBusy('');
                }
              }}
              className="rounded-lg bg-amber-600 px-2.5 py-1 font-bold text-white disabled:opacity-60"
            >
              {busy === perm.id ? 'Đang tạo…' : 'Tạo cấu hình quyền'}
            </button>
          ) : (
            <span className="text-[11px]">Quản trị viên hệ thống tạo.</span>
          )}
        </div>
      ))}
    </div>
  );
};
