import { Modal } from '../common/Modal';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { useEffect, useMemo, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { ERPTask, ERPEmployee } from '../../types/erp';
import { LegalEntityId } from '../../types/mig';
import { DemoDataBanner } from '../common/DemoDataBanner';
import { vietnamDate, vietnamIso, vietnamYear } from '../../utils/vietnamYear';
import { buildApprovalRequest } from '../../utils/approvals';
import { isAssigned } from '../../utils/assignedTask';
import { withoutLegacyTwins } from '../../utils/loginProfiles';
import { nextEmployeeCode, projectTaskIssue } from '../../utils/projectTaskForm';
import { saveErrorText } from '../../utils/saveErrorText';
import { nextSeriesCode } from '../../utils/seriesCode';
import { freeCode } from '../../utils/freeCode';
import { codeLookup } from '../../lib/codeLookup';
import { listEntityScope, recordEntityFor } from '../../utils/dutyRoles';
import { canExportEmployeeHr, canReadEmployeeHrData, canWriteEmployeeHrData } from '../../utils/hrAccess';
import { employeeStatusClass, employeeStatusLabel } from '../../utils/hrEmployeeProfile';
import { collectSecondments, isSecondmentActive, secondmentsOfPerson } from '../../utils/personnelSecondment';
import { orgUnitFilterKey, orgUnitFilterLabel } from '../../utils/orgStructure';
import { EmployeeHr, EmployeePrivate, blankHr, blankPrivate, isRecentSelfEdit, isTerminated, labourBookOccurrenceCount, salaryListEntity, withPay } from '../../utils/labourBook';
import { buildLabourBookWorkbook, downloadWorkbook } from '../../utils/labourBookExport';
import { LabourBookStaleError, linkLabourAccount, publishLabourPay, readHr, readPay, readPayStrict, readPrivate, saveLabourBookBatch, sideById, watchLabourSides } from '../../utils/labourBookStore';
import { AccountLinkPanel } from './labour/AccountLinkPanel';
import { ContractExpiryReport } from './labour/ContractExpiryReport';
import { LabourBookEditor, type LabourDraft } from './labour/LabourBookEditor';
import { LabourBookImportPreview } from './labour/LabourBookImportPreview';
import { PlanStatusStrip } from './SalesProcessPanel';
import {
  UserCheck,
  Plus,
  CheckSquare,
  Users,
  Briefcase,
  X,
  Phone,
  Mail
} from 'lucide-react';

interface ProjectHRManagerProps {
  mode: 'projects' | 'hr';
  selectedEntity: LegalEntityId;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const ProjectHRManager: React.FC<ProjectHRManagerProps> = ({
  mode,
  selectedEntity,
  onShowToast
}) => {
  const { tasks, employees, userAccounts, upsertTask, upsertEmployee, upsertApproval, recordAuditLog, currentUser } = useERP();
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isEmpModalOpen, setIsEmpModalOpen] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [empStatusFilter, setEmpStatusFilter] = useState<'ALL' | 'PENDING_APPROVAL'>('ALL');
  const [empDeptFilter, setEmpDeptFilter] = useState('');
  const [hrTab, setHrTab] = useState<'list' | 'expiry' | 'link'>('list');
  const [includeEnded, setIncludeEnded] = useState(false);
  const [bookDraft, setBookDraft] = useState<LabourDraft | null>(null);
  const [bookReadOnly, setBookReadOnly] = useState(false);
  const [savingBook, setSavingBook] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [privates, setPrivates] = useState<Record<string, EmployeePrivate>>({});
  const [hrBooks, setHrBooks] = useState<Record<string, EmployeeHr>>({});
  const canReadBook = canReadEmployeeHrData(currentUser);
  const canWriteBook = canWriteEmployeeHrData(currentUser);
  const canExportBook = canExportEmployeeHr(currentUser);

  // Task Form
  const [tTitle, setTTitle] = useState('');
  const [tProjectName, setTProjectName] = useState(`Dự án R&D & Triển khai Thiết bị MIG ${vietnamYear()}`);
  const [tAssignee, setTAssignee] = useState('');
  const [tDept, setTDept] = useState('Khối Phần cứng (Hardware R&D)');
  // null = chưa ai sửa: luôn tính theo hôm nay.
  const [tDueDateTyped, setTDueDate] = useState<string | null>(null);
  const tDueDate = tDueDateTyped ?? vietnamDate(14);
  const [tPriority, setTPriority] = useState<ERPTask['priority']>('HIGH');

  // Employee Form
  const [eFullName, setEFullName] = useState('');
  const [eDegree, setEDegree] = useState<ERPEmployee['degree']>('Kỹ sư');
  const [ePosition, setEPosition] = useState('Kỹ sư Thiết kế Phần cứng / Firmware');
  const [eDept, setEDept] = useState('Khối Phần cứng (Hardware R&D)');
  const [ePhone, setEPhone] = useState('');
  const [eEmail, setEEmail] = useState('');
  const taskDraft = useDraftAutosave('project-task', { tTitle, tProjectName, tAssignee, tDept, tDueDate, tPriority });
  const employeeDraft = useDraftAutosave('hr-employee', { eFullName, eDegree, ePosition, eDept, ePhone, eEmail });

  // Một người còn hồ sơ cũ trùng email chỉ hiện hồ sơ đang đăng nhập; tài khoản khách không nhận việc nội bộ.
  const assignees = useMemo(
    () => withoutLegacyTwins(userAccounts).filter((user) => user.status === 'ACTIVE' && user.accountKind !== 'CUSTOMER'),
    [userAccounts]
  );

  useEffect(() => {
    if (mode !== 'hr' || !canReadBook) return;
    return watchLabourSides(listEntityScope(currentUser), (privRows, hrRows) => {
      setPrivates(sideById(privRows));
      setHrBooks(sideById(hrRows));
    }, (message) => onShowToast(message, 'error'), salaryListEntity(currentUser));
  }, [mode, canReadBook, currentUser, onShowToast]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const issue = projectTaskIssue(tAssignee, tDueDate, assignees.map((user) => user.fullName));
    if (issue) {
      onShowToast(issue, 'error');
      return;
    }
    // Ghi pháp nhân: thiếu trường này thì nhân sự một công ty giao xong không còn thấy việc (danh sách lọc theo pháp nhân).
    const entity = recordEntityFor(currentUser, selectedEntity);
    setSavingTask(true);
    let code = '';
    let projectCode = '';
    try {
      code = await freeCode(tasks.map((item) => item.code), (codes) => nextSeriesCode(codes, `TSK-${vietnamYear()}-`, { floor: 101 }), codeLookup('erp_projects', 'code', entity));
      projectCode = await freeCode(tasks.map((item) => item.projectCode), (codes) => nextSeriesCode(codes, `PRJ-${vietnamYear()}-`), codeLookup('erp_projects', 'projectCode', entity));
    } catch (err) {
      setSavingTask(false);
      onShowToast(saveErrorText(err, 'Không giao được việc.'), 'error');
      return;
    }
    const newTask: ERPTask & { entity: string } = {
      id: `tsk-${Date.now()}`,
      entity,
      code,
      title: tTitle,
      projectCode,
      projectName: tProjectName,
      assignee: tAssignee,
      department: tDept,
      dueDate: tDueDate,
      priority: tPriority,
      status: 'IN_PROGRESS',
      progress: 25,
      updatedAt: new Date().toISOString()
    };
    try {
      await upsertTask(newTask);
      setIsTaskModalOpen(false);
      setTTitle('');
      setTDueDate(null);
      taskDraft.clearSavedDraft();
      onShowToast(`Đã giao việc "${newTask.title}" cho ${newTask.assignee}!`, 'success');
    } catch (err) {
      onShowToast(saveErrorText(err, 'Không giao được việc.'), 'error');
    } finally {
      setSavingTask(false);
    }
  };

  const updateTask = (task: ERPTask) => {
    upsertTask(task).catch((err: unknown) => onShowToast(saveErrorText(err, 'Chưa lưu được tiến độ. Thử lại sau.'), 'error'));
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const entity = recordEntityFor(currentUser, selectedEntity);
    setSavingEmployee(true);
    let code = '';
    try {
      code = await freeCode(employees.map((item) => item.code), (codes) => nextEmployeeCode(codes.map((item) => ({ code: item })), entity), codeLookup('erp_employees', 'code', entity));
    } catch (err) {
      setSavingEmployee(false);
      onShowToast(saveErrorText(err, 'Không lưu được hồ sơ.'), 'error');
      return;
    }
    const newEmp: ERPEmployee = {
      id: `emp-${Date.now()}`,
      code,
      fullName: eFullName,
      degree: eDegree,
      position: ePosition,
      department: eDept,
      entity,
      phone: ePhone,
      email: eEmail,
      joinDate: new Date().toLocaleDateString('vi-VN'),
      skills: [],
      status: 'PENDING_APPROVAL',
      updatedAt: new Date().toISOString()
    };
    try {
      await upsertEmployee(newEmp);
      await upsertApproval(
        buildApprovalRequest({
          id: `apr-hr-${newEmp.id}`,
          title: `Trình duyệt hồ sơ nhân sự ${newEmp.fullName}`,
          dept: currentUser?.departmentName || 'Hành chính nhân sự',
          requester: currentUser?.fullName || 'Nhân sự',
          requesterUid: currentUser?.id,
          entity,
          sourceType: 'erp_employees',
          sourceId: newEmp.id,
          moduleCode: '16_NHAN_SU'
        })
      );
      setIsEmpModalOpen(false);
      setEFullName('');
      employeeDraft.clearSavedDraft();
      onShowToast(`Đã lưu hồ sơ nhân sự ${newEmp.fullName}!`, 'success');
    } catch (err) {
      onShowToast(saveErrorText(err, 'Không lưu được hồ sơ nhân sự.'), 'error');
    } finally {
      setSavingEmployee(false);
    }
  };

  const openLabourBook = async (employee: ERPEmployee, readOnly: boolean) => {
    try {
      const [personal, book, pay] = await Promise.all([readPrivate(employee), readHr(employee), readPay(employee)]);
      const base = book || blankHr(employee, currentUser?.id || '');
      setBookDraft({
        employee,
        priv: personal || blankPrivate(employee, currentUser?.id || ''),
        hr: withPay(base, pay)
      });
      setBookReadOnly(readOnly);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không mở được sổ lao động.', 'error');
    }
  };

  const saveLabourBook = async (draft: LabourDraft) => {
    setSavingBook(true);
    try {
      await saveLabourBookBatch(draft.employee, draft.priv, draft.hr);
      setBookDraft(null);
      onShowToast(`Đã lưu sổ lao động của ${draft.employee.fullName}.`, 'success');
    } catch (err) {
      onShowToast(
        err instanceof LabourBookStaleError ? err.message : err instanceof Error ? err.message : 'Không lưu được sổ lao động.',
        err instanceof LabourBookStaleError ? 'info' : 'error'
      );
    } finally {
      setSavingBook(false);
    }
  };

  const exportLabourBook = async (rows: ERPEmployee[]) => {
    if (!canExportBook) return;
    const exported = includeEnded ? rows : rows.filter((employee) => !isTerminated(hrBooks[employee.id] || null));
    try {
      const pays = await Promise.all(exported.map((employee) => readPayStrict(employee)));
      const sheets = exported.map((employee, index) => ({
        employee,
        priv: privates[employee.id] || null,
        hr: withPay(hrBooks[employee.id] || blankHr(employee, ''), pays[index])
      }));
      const lineCount = sheets.reduce((sum, row) => sum + labourBookOccurrenceCount(row.hr), 0);
      const workbook = await buildLabourBookWorkbook(sheets);
      await downloadWorkbook(workbook, 'So-quan-ly-lao-dong.xlsx');
      try {
        await recordAuditLog({
          moduleCode: '16_NHAN_SU',
          subsystem: '16_NHAN_SU',
          action: 'HR_EXPORT',
          targetCode: 'SO_LAO_DONG',
          summary: `Xuất Sổ quản lý lao động, ${lineCount} dòng.`,
          entity: selectedEntity === 'ALL' ? 'MIG' : selectedEntity
        });
      } catch {
        // File đã tải. Lỗi nhật ký không được báo thành lỗi xuất.
      }
      onShowToast(`Đã xuất ${lineCount} dòng sổ lao động.`, 'success');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Không xuất được sổ lao động.', 'error');
    }
  };

  const linkAccount = async (employee: ERPEmployee, profileId: string, accountName: string) => {
    const [personal, book] = await Promise.all([readPrivate(employee), readHr(employee)]);
    await linkLabourAccount(employee.id, profileId, personal, book);
    await recordAuditLog({
      moduleCode: '16_NHAN_SU',
      subsystem: '16_NHAN_SU',
      action: 'HR_PROFILE_LINK',
      targetId: employee.id,
      targetCode: employee.code,
      summary: profileId
        ? `Gắn tài khoản ${accountName} cho ${employee.fullName} (${employee.code}).`
        : `Gỡ tài khoản khỏi ${employee.fullName} (${employee.code}).`,
      entity: employee.entity
    });
  };

  if (mode === 'projects') {
    return (
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Quản Lý Dự Án Nội Bộ & Phân Công Công Việc (Tasks)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Theo dõi tiến độ thực hiện giữa 6 Khối R&D, Nhà máy SMT và Đội triển khai dự án hiện trường.
            </p>
            <div className="mt-3">
              <PlanStatusStrip entity={selectedEntity} heading="Trạng thái kế hoạch khi mở việc" />
            </div>
          </div>
          <button
            onClick={() => setIsTaskModalOpen(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Giao Việc Mới (Task)
          </button>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
              <tr>
                <th className="p-3">Mã Việc</th>
                <th className="p-3">Nội Dung Công Việc & Dự Án</th>
                <th className="p-3">Nhân Sự Phụ Trách</th>
                <th className="p-3">Hạn Chót</th>
                <th className="p-3">Tiến Độ</th>
                <th className="p-3">Trạng Thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tasks.map((tsk) => (
                <tr key={tsk.id} className="hover:bg-slate-50">
                  <td className="p-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                    {tsk.code}
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{tsk.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Dự án: <strong>{tsk.projectName}</strong> ({tsk.department})
                    </div>
                  </td>
                  <td className="p-3 font-semibold text-slate-800">{tsk.assignee}</td>
                  <td className="p-3 font-mono text-slate-600 whitespace-nowrap">{tsk.dueDate}</td>
                  <td className="p-3 w-36">
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={tsk.progress}
                        disabled={isAssigned(tsk)}
                        title={isAssigned(tsk) ? 'Cập nhật ở phân hệ 23, thẻ Giao việc' : undefined}
                        onChange={(e) =>
                          updateTask({
                            ...tsk,
                            progress: Number(e.target.value),
                            status: Number(e.target.value) === 100 ? 'DONE' : 'IN_PROGRESS'
                          })
                        }
                        className="w-20 accent-blue-600 cursor-pointer"
                      />
                      <span className="font-mono font-bold text-slate-800 tabular-nums">
                        {tsk.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <select
                      value={tsk.status}
                      disabled={isAssigned(tsk)}
                      title={isAssigned(tsk) ? 'Cập nhật ở phân hệ 23, thẻ Giao việc' : undefined}
                      onChange={(e) =>
                        updateTask({
                          ...tsk,
                          status: e.target.value as ERPTask['status'],
                          progress: e.target.value === 'DONE' ? 100 : tsk.progress
                        })
                      }
                      className="p-1.5 bg-slate-50 border border-slate-300 rounded-lg font-bold text-[11px]"
                    >
                      <option value="TODO">Chưa bắt đầu</option>
                      <option value="IN_PROGRESS">Đang thực hiện</option>
                      <option value="REVIEW">Chờ nghiệm thu</option>
                      <option value="DONE">Hoàn thành 100%</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isTaskModalOpen && (
          <Modal open onClose={() => setIsTaskModalOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
              <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
                <h4 className="text-sm font-bold">Giao việc dự án mới</h4>
                <button onClick={() => setIsTaskModalOpen(false)} className="text-slate-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateTask} className="p-5 space-y-3.5 text-xs">
                <DraftRestoreNotice
                  visible={!!taskDraft.savedDraft}
                  onDismiss={taskDraft.dismissDraft}
                  onRestore={() => {
                    const saved = taskDraft.savedDraft;
                    if (!saved) return;
                    if (typeof saved.tTitle === 'string') setTTitle(saved.tTitle);
                    if (typeof saved.tProjectName === 'string') setTProjectName(saved.tProjectName);
                    if (typeof saved.tAssignee === 'string') setTAssignee(saved.tAssignee);
                    if (typeof saved.tDueDate === 'string') setTDueDate(saved.tDueDate);
                    taskDraft.dismissDraft();
                  }}
                />
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tên công việc:</label>
                  <input
                    type="text"
                    required
                    value={tTitle}
                    onChange={(e) => setTTitle(e.target.value)}
                    placeholder="VD: Kiểm thử FCT lô 500 bộ MIG-4G-C8i..."
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Thuộc Dự án / Lệnh SX:</label>
                  <input
                    type="text"
                    required
                    value={tProjectName}
                    onChange={(e) => setTProjectName(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Giao cho nhân sự:</label>
                    <select
                      required
                      value={tAssignee}
                      onChange={(e) => setTAssignee(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                    >
                      <option value="">Chọn người thực hiện</option>
                      {assignees.map((user) => (
                        <option key={user.id} value={user.fullName}>
                          {user.fullName} — {user.departmentName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Hạn hoàn thành:</label>
                    <input
                      type="text"
                      required
                      value={tDueDate}
                      onChange={(e) => setTDueDate(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsTaskModalOpen(false)}
                    className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={savingTask}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-bold"
                  >
                    {savingTask ? 'Đang lưu...' : 'Giao Việc'}
                  </button>
                </div>
              </form>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  // HR Mode
  const pendingEmployeeCount = employees.filter((emp) => emp.status === 'PENDING_APPROVAL').length;
  const secondmentRows = collectSecondments(employees);
  const todayHr = vietnamIso();
  const concurrentUnits = (emp: ERPEmployee) =>
    secondmentsOfPerson(secondmentRows, emp.fullName)
      .filter((s) => isSecondmentActive(s, todayHr))
      .map((s) => `${s.hostUnit} (${s.hostEntity}${s.allocationPct ? `, ${s.allocationPct}%` : ''})`);
  const deptChoiceKey = (entity: string | undefined, label: string | undefined) =>
    `${entity === 'MVN' || entity === 'MSG' ? entity : 'MIG'}|${orgUnitFilterKey(entity, label)}`;
  const deptChoices = [...new Map([
    ...employees.filter((emp) => emp.department).map((emp) => {
      const key = deptChoiceKey(emp.entity, emp.department);
      const entity = emp.entity === 'MVN' || emp.entity === 'MSG' ? emp.entity : 'MIG';
      return [key, `${orgUnitFilterLabel(emp.entity, emp.department)} (${entity})`] as const;
    }),
    ...secondmentRows.filter((s) => isSecondmentActive(s, todayHr)).map((s) => {
      const key = deptChoiceKey(s.hostEntity, s.hostUnit);
      return [key, `${orgUnitFilterLabel(s.hostEntity, s.hostUnit)} (${s.hostEntity})`] as const;
    })
  ]).entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
  const visibleEmployees = (empStatusFilter === 'PENDING_APPROVAL'
    ? employees.filter((emp) => emp.status === 'PENDING_APPROVAL')
    : employees
  ).filter((emp) => {
    if (!empDeptFilter) return true;
    if (deptChoiceKey(emp.entity, emp.department) === empDeptFilter) return true;
    return secondmentsOfPerson(secondmentRows, emp.fullName).some((s) =>
      isSecondmentActive(s, todayHr) && deptChoiceKey(s.hostEntity, s.hostUnit) === empDeptFilter
    );
  });

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Phân Hệ 16: Quản Trị Hồ Sơ Nhân Sự, Phòng Ban & Năng Lực Chuyên Môn ({employees.length} hồ sơ)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Đội ngũ lãnh đạo & chuyên gia nòng cốt: TS. Hà Trần Minh, ThS. Sử Từ Tân (Tổng Giám đốc), ThS. Nguyễn Quang Huy cùng 6 Khối R&D và Nhà máy.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canExportBook && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold"
              >
                Nhập từ Excel
              </button>
              <button
                type="button"
                onClick={() => exportLabourBook(visibleEmployees)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
              >
                Xuất sổ lao động
              </button>
            </>
          )}
          {canWriteBook && (
            <button
              onClick={() => setIsEmpModalOpen(true)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Thêm Hồ Sơ Nhân Sự
            </button>
          )}
        </div>
      </div>
      {canReadBook && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setHrTab('list')} className={`px-3 py-1 rounded-full text-[11px] font-bold ${hrTab === 'list' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'}`}>Danh sách</button>
          <button type="button" onClick={() => setHrTab('expiry')} className={`px-3 py-1 rounded-full text-[11px] font-bold ${hrTab === 'expiry' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'}`}>Báo cáo hợp đồng</button>
          {canWriteBook && (
            <button type="button" onClick={() => setHrTab('link')} className={`px-3 py-1 rounded-full text-[11px] font-bold ${hrTab === 'link' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'}`}>Gắn tài khoản</button>
          )}
          {hrTab === 'list' && canExportBook && (
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
              <input type="checkbox" checked={includeEnded} onChange={(e) => setIncludeEnded(e.target.checked)} />
              Gồm cả người đã nghỉ
            </label>
          )}
        </div>
      )}
      {canReadBook && hrTab === 'expiry' && (
        <ContractExpiryReport
          employees={employees}
          hrById={hrBooks}
          canExport={canExportBook}
          onExported={(name, count) => {
            recordAuditLog({
              moduleCode: '16_NHAN_SU',
              subsystem: '16_NHAN_SU',
              action: 'HR_EXPORT',
              targetCode: 'BAO_CAO_HET_HAN',
              summary: `Xuất ${name}, ${count} dòng.`,
              entity: selectedEntity === 'ALL' ? 'MIG' : selectedEntity
            }).catch(() => undefined);
          }}
          onError={(message) => onShowToast(message, 'error')}
        />
      )}
      {canWriteBook && hrTab === 'link' && (
        <AccountLinkPanel employees={employees} users={userAccounts} onLink={linkAccount} />
      )}

      {(hrTab === 'list' || !canReadBook) && <>
      {/* 3 Structure Cards */}
      <DemoDataBanner message="Số liệu minh họa: ba ô cơ cấu dưới đây (15, 34, 60 người) gõ sẵn, chưa đếm từ danh sách nhân sự." />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
          <h4 className="font-bold text-slate-900 text-sm">Nhân Sự Cấp Cao (15 Người)</h4>
          <div className="space-y-1 text-slate-600">
            <div className="flex justify-between">
              <span>Tiến sĩ:</span> <strong>1 (TS. Hà Trần Minh)</strong>
            </div>
            <div className="flex justify-between">
              <span>Thạc sĩ:</span> <strong>3 (ThS. Sử Từ Tân, ThS. Nguyễn Quang Huy...)</strong>
            </div>
            <div className="flex justify-between">
              <span>Kỹ sư trưởng & Cử nhân:</span> <strong>11</strong>
            </div>
          </div>
        </div>

        <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
          <h4 className="font-bold text-slate-900 text-sm">Kỹ Sư Tay Nghề Cao (34 Người)</h4>
          <div className="space-y-1 text-slate-600">
            <div className="flex justify-between">
              <span>Khối Hardware & Firmware:</span> <strong>24 Kỹ sư</strong>
            </div>
            <div className="flex justify-between">
              <span>Khối Cơ khí & Phần mềm:</span> <strong>10 Kỹ sư</strong>
            </div>
            <div className="flex justify-between">
              <span>Trình độ Đại học / Trên ĐH:</span> <strong>100%</strong>
            </div>
          </div>
        </div>

        <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
          <h4 className="font-bold text-slate-900 text-sm">Công Nhân Kỹ Thuật Nhà Máy (60 Người)</h4>
          <div className="space-y-1 text-slate-600">
            <div className="flex justify-between">
              <span>Vận hành dây chuyền SMT:</span> <strong>24 người</strong>
            </div>
            <div className="flex justify-between">
              <span>Lắp ráp FA & Đóng gói:</span> <strong>22 người</strong>
            </div>
            <div className="flex justify-between">
              <span>Kiểm định QC / FCT / OQC:</span> <strong>14 người</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Employee Directory Table */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEmpStatusFilter('ALL')}
            className={`px-3 py-1 rounded-full text-[11px] font-bold ${empStatusFilter === 'ALL' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            Tất cả ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setEmpStatusFilter('PENDING_APPROVAL')}
            className={`px-3 py-1 rounded-full text-[11px] font-bold ${empStatusFilter === 'PENDING_APPROVAL' ? 'bg-amber-600 text-white' : 'bg-amber-100 text-amber-800'}`}
          >
            Chờ duyệt ({pendingEmployeeCount})
          </button>
          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
            Phòng
            <select
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-normal"
              value={empDeptFilter}
              onChange={(e) => setEmpDeptFilter(e.target.value)}
            >
              <option value="">Tất cả phòng</option>
              {deptChoices.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>
          </label>
        </div>
        <p className="text-[11px] text-slate-500">
          Người kiêm nhiệm hiện ở phòng chính và phòng nhận. Tỷ trọng chỉ để phân công việc; lương vẫn do công ty gốc trả, không tự chia theo phòng.
        </p>
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
            <tr>
              <th className="p-3">Mã NV</th>
              <th className="p-3">Họ Tên & Học Vị</th>
              <th className="p-3">Chức Vụ & Phòng Ban</th>
              <th className="p-3">Pháp Nhân</th>
              <th className="p-3">Liên Hệ</th>
              <th className="p-3">Chuyên Môn Nổi Bật</th>
              <th className="p-3">Trạng Thái</th>
              {canReadBook && <th className="p-3">Sổ</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visibleEmployees.length === 0 && (
              <tr>
                <td colSpan={canReadBook ? 8 : 7} className="p-4 text-center text-slate-500">
                  {empStatusFilter === 'PENDING_APPROVAL' ? 'Không có hồ sơ chờ duyệt.' : 'Chưa có hồ sơ nhân sự.'}
                </td>
              </tr>
            )}
            {visibleEmployees.map((emp) => (
              <tr key={emp.id} className="hover:bg-slate-50">
                <td className="p-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                  {emp.code}
                </td>
                <td className="p-3">
                  <div className="font-bold text-slate-900">{emp.fullName}</div>
                  <div className="text-[11px] text-slate-500">Học vị: {emp.degree}</div>
                </td>
                <td className="p-3">
                  <div className="font-semibold text-slate-900">{emp.position}</div>
                  <div className="text-[11px] text-slate-500">{emp.department}</div>
                  {concurrentUnits(emp).length > 0 && (
                    <div className="text-[11px] text-indigo-700">Kiêm nhiệm: {concurrentUnits(emp).join(' · ')}</div>
                  )}
                </td>
                <td className="p-3 font-mono font-bold text-slate-700">{emp.entity}</td>
                <td className="p-3 text-[11px] text-slate-600">
                  <div>{emp.phone}</div>
                  <div className="text-slate-400">{emp.email}</div>
                </td>
                <td className="p-3 text-[11px] text-slate-600">
                  {(emp.skills || []).join(' · ')}
                </td>
                <td className="p-3 whitespace-nowrap">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${employeeStatusClass(emp.status)}`}>
                    {employeeStatusLabel(emp.status)}
                  </span>
                  {isRecentSelfEdit(privates[emp.id] || null) && (
                    <div className="mt-1 text-[10px] font-bold text-amber-700">Mới cập nhật</div>
                  )}
                </td>
                {canReadBook && (
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => openLabourBook(emp, !canWriteBook)}
                      className="rounded bg-slate-900 px-2 py-1 text-[11px] font-bold text-white"
                    >
                      {canWriteBook ? 'Sổ lao động' : 'Xem'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      </>}

      <LabourBookImportPreview open={importOpen} onClose={() => setImportOpen(false)} />

      {bookDraft && (
        <LabourBookEditor
          initial={bookDraft}
          isNew={false}
          readOnly={bookReadOnly}
          entityLocked
          saving={savingBook}
          onClose={() => setBookDraft(null)}
          onSubmit={saveLabourBook}
          onPublish={bookReadOnly ? undefined : () => {
            void publishLabourPay(bookDraft.employee.id)
              .then((stamp) => {
                setBookDraft((current) => current && current.employee.id === bookDraft.employee.id
                  ? { ...current, hr: { ...current.hr, payUpdatedAt: stamp, payIssued: true } }
                  : current);
                onShowToast('Đã công bố mức lương cho người lao động.', 'success');
              })
              .catch((err: unknown) => onShowToast(err instanceof Error ? err.message : 'Không công bố được mức lương.', 'error'));
          }}
        />
      )}

      {isEmpModalOpen && (
        <Modal open onClose={() => setIsEmpModalOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Thêm Hồ Sơ Nhân Sự Mới (MIG HR)</h4>
              <button onClick={() => setIsEmpModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateEmployee} className="p-5 space-y-3.5 text-xs">
              <DraftRestoreNotice
                visible={!!employeeDraft.savedDraft}
                onDismiss={employeeDraft.dismissDraft}
                onRestore={() => {
                  const saved = employeeDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.eFullName === 'string') setEFullName(saved.eFullName);
                  if (typeof saved.ePosition === 'string') setEPosition(saved.ePosition);
                  if (typeof saved.ePhone === 'string') setEPhone(saved.ePhone);
                  if (typeof saved.eEmail === 'string') setEEmail(saved.eEmail);
                  employeeDraft.dismissDraft();
                }}
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Họ và tên:</label>
                  <input
                    type="text"
                    required
                    value={eFullName}
                    onChange={(e) => setEFullName(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Trình độ / Học vị:</label>
                  <select
                    value={eDegree}
                    onChange={(e) => setEDegree(e.target.value as ERPEmployee['degree'])}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="Tiến sĩ">Tiến sĩ</option>
                    <option value="Thạc sĩ">Thạc sĩ</option>
                    <option value="Kỹ sư">Kỹ sư</option>
                    <option value="Cử nhân">Cử nhân</option>
                    <option value="Chuyên viên / KTV">Chuyên viên / KTV</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chức danh:</label>
                  <input
                    type="text"
                    required
                    value={ePosition}
                    onChange={(e) => setEPosition(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phòng ban / Khối:</label>
                  <input
                    type="text"
                    required
                    value={eDept}
                    onChange={(e) => setEDept(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Điện thoại:</label>
                  <input
                    type="text"
                    value={ePhone}
                    onChange={(e) => setEPhone(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email công vụ:</label>
                  <input
                    type="email"
                    value={eEmail}
                    onChange={(e) => setEEmail(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEmpModalOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEmployee}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-bold"
                >
                  {savingEmployee ? 'Đang lưu...' : 'Lưu Nhân Sự'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};
