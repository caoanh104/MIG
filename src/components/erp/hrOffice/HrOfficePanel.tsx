import React, { useEffect, useState } from 'react';
import { useERP } from '../../../context/ERPContext';
import { buildApprovalRequest } from '../../../utils/approvals';
import { recordEntityFor } from '../../../utils/dutyRoles';
import { auth } from '../../../lib/firebase';
import { saveHrDoc, saveHrDocs, subscribeHrOffice } from '../../../lib/hrOfficeApi';
import {
  applyAssignment,
  approvalIdFor,
  buildHire,
  canSeePay,
  findEmployeeForDecision,
  HR_COLLECTION,
  HR_MODULE,
  hrWriteError,
  isHrManager,
  touchHrDoc,
  type HrDoc,
  type HrEntity
} from '../../../utils/hrOffice';
import type { LegalEntityId } from '../../../types/mig';
import { RecruitTab } from './RecruitTab';
import { DecisionTab } from './DecisionTab';
import { TrainingTab } from './TrainingTab';
import { KpiTab } from './KpiTab';

interface Props {
  selectedEntity: LegalEntityId;
  onShowToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const TABS = [
  { id: 'recruit', label: 'Tuyển dụng' },
  { id: 'decision', label: 'Quyết định nhân sự' },
  { id: 'training', label: 'Đào tạo' },
  { id: 'kpi', label: 'KPI' }
] as const;

export default function HrOfficePanel({ selectedEntity, onShowToast }: Props) {
  const { currentUser, userAccounts, employees, upsertEmployee, upsertApproval, recordAuditLog } = useERP();
  const profileId = currentUser?.id || '';
  const uid = auth.currentUser?.uid || profileId;
  const seen = (id: string) => id === uid || id === profileId;
  const [rows, setRows] = useState<HrDoc[]>([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('recruit');
  const [applyDoc, setApplyDoc] = useState<HrDoc | null>(null);
  const entity = recordEntityFor(currentUser, selectedEntity) as HrEntity;
  const manager = isHrManager(currentUser);
  const head = currentUser?.role === 'DEPT_HEAD';
  const dept = currentUser?.departmentCode || '';

  useEffect(() => {
    setError('');
    return subscribeHrOffice(currentUser, uid, setRows, setError, uid);
  }, [currentUser, uid]);

  const persist = async (doc: HrDoc | HrDoc[], summary: string) => {
    const items = Array.isArray(doc) ? doc : [doc];
    try {
      if (items.length > 1) await saveHrDocs(items);
      else await saveHrDoc(items[0]);
      const first = items[0];
      void recordAuditLog({
        moduleCode: HR_MODULE,
        action: first.kind,
        targetId: first.id,
        targetCode: String(first.body.code || first.body.title || first.id).slice(0, 60),
        summary,
        entity: first.entity
      });
    } catch (err) {
      onShowToast(hrWriteError(err), 'error');
      throw err;
    }
  };

  const submit = async (doc: HrDoc) => {
    const pending = doc.status === 'P' ? doc : touchHrDoc(doc, { status: 'P' });
    if (doc.status !== 'P') {
      await persist(pending, doc.kind === 'DEC' ? `Trình quyết định ${doc.body.code || ''}` : `Trình yêu cầu tuyển ${doc.body.title || ''}`);
    }
    try {
      await upsertApproval(buildApprovalRequest({
      id: approvalIdFor(doc.id),
      title: doc.kind === 'DEC' ? `Quyết định nhân sự ${doc.body.code || ''}` : `Yêu cầu tuyển dụng: ${doc.body.title || ''}`,
      dept: currentUser?.departmentName || 'Phòng ban',
      requester: currentUser?.fullName || 'Nhân sự',
      requesterUid: currentUser?.id,
      entity: doc.entity,
      sourceType: HR_COLLECTION,
      sourceId: doc.id,
      moduleCode: HR_MODULE
    }));
    } catch (err) {
      onShowToast('Hồ sơ đang chờ duyệt nhưng chưa tạo được tờ trình. Bấm gửi lại.', 'error');
      throw err;
    }
    onShowToast('Đã gửi tờ trình. Phê duyệt nằm ở Công việc & Phê duyệt.', 'success');
  };

  const confirmApply = async () => {
    if (!applyDoc) return;
    const employee = findEmployeeForDecision(employees, applyDoc);
    if (!employee) {
      onShowToast('Không thấy hồ sơ nhân sự tương ứng trong Mục 16.', 'error');
      return;
    }
    const next = applyAssignment(employee, applyDoc);
    if (!next) {
      onShowToast('Quyết định này không đổi phòng ban hoặc chức danh.', 'error');
      return;
    }
    await upsertEmployee({ ...next, updatedAt: new Date().toISOString() });
    await recordAuditLog({
      moduleCode: HR_MODULE,
      action: 'CAP_NHAT_HO_SO',
      targetId: employee.id,
      targetCode: employee.code,
      summary: `Cập nhật phòng ban / chức danh theo quyết định ${applyDoc.body.code || ''}`,
      entity: employee.entity
    });
    setApplyDoc(null);
    onShowToast('Đã cập nhật hồ sơ nhân sự qua Mục 16.', 'success');
  };

  const people = userAccounts || [];

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h3 className="text-base font-bold text-slate-900">Tuyển dụng, quyết định nhân sự, đào tạo và KPI</h3>
        <p className="text-xs text-slate-500">
          Pháp nhân {entity}. Phòng Hành chính - Nhân sự và Ban Giám đốc quản lý sổ. Phòng ban lập yêu cầu tuyển và tự đánh giá KPI.
          Hồ sơ ứng viên chỉ hiện với HC-NS, Ban Giám đốc và người được giao phỏng vấn. Mức lương không hiện với người còn lại.
        </p>
      </div>
      {error && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${tab === item.id ? 'bg-rose-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'recruit' && (
        <RecruitTab
          rows={rows.filter((row) => row.entity === entity || row.viewers.some(seen))}
          entity={entity}
          dept={dept}
          uid={uid}
          profileId={profileId}
          manager={manager}
          people={people}
          onSave={persist}
          onSubmit={submit}
          onError={(message) => onShowToast(message, 'error')}
          onHire={async (candidate, form) => {
            if (candidate.body.employeeRecordId) {
              onShowToast('Ứng viên này đã có hồ sơ nhân sự chờ duyệt.', 'info');
              return;
            }
            if (!form.fullName.trim() || !form.position.trim() || !form.department.trim()) {
              onShowToast('Nhập họ tên, chức danh và phòng ban.', 'error');
              return;
            }
            const plan = buildHire({
              ...form,
              entity,
              existingCount: employees.length,
              employeeId: `emp-${candidate.id}`.slice(0, 80),
              requesterName: currentUser?.fullName || 'Nhân sự',
              requesterUid: currentUser?.id,
              deptName: currentUser?.departmentName || 'Hành chính nhân sự'
            });
            await upsertEmployee(plan.employee);
            await upsertApproval(plan.approval);
            await persist(touchHrDoc(candidate, {
              status: 'H',
              body: { ...candidate.body, employeeRecordId: plan.employee.id, employeeCode: plan.employee.code }
            }), `Trình hồ sơ nhân sự ${plan.employee.fullName} theo Mục 16`);
            onShowToast('Đã tạo hồ sơ nhân sự ở trạng thái chờ duyệt.', 'success');
          }}
        />
      )}
      {tab === 'decision' && (
        <DecisionTab
          rows={rows.filter((row) => row.entity === entity || seen(row.owner))}
          entity={entity}
          uid={uid}
          profileId={profileId}
          manager={manager}
          canPay={canSeePay(currentUser)}
          people={people}
          employees={employees}
          onSave={persist}
          onSubmit={submit}
          onApply={setApplyDoc}
          onError={(message) => onShowToast(message, 'error')}
        />
      )}
      {tab === 'training' && (
        <TrainingTab
          rows={rows.filter((row) => row.entity === entity || seen(row.owner) || row.viewers.some(seen))}
          entity={entity}
          uid={uid}
          profileId={profileId}
          manager={manager}
          people={people}
          onSave={persist}
          onError={(message) => onShowToast(message, 'error')}
        />
      )}
      {tab === 'kpi' && (
        <KpiTab
          rows={rows.filter((row) => row.entity === entity || seen(row.owner) || row.viewers.some(seen) || row.dept === dept)}
          entity={entity}
          uid={uid}
          profileId={profileId}
          dept={dept}
          manager={manager}
          head={head}
          people={people}
          onSave={persist}
          onError={(message) => onShowToast(message, 'error')}
          onInfo={(message) => onShowToast(message, 'info')}
        />
      )}
      {applyDoc && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
          <p>
            Quyết định {String(applyDoc.body.code || '')} đã ban hành. Cập nhật phòng ban và chức danh trên hồ sơ Mục 16 của {String(applyDoc.body.employeeName || '')}?
          </p>
          <p className="mt-1">Sang: {String(applyDoc.body.toDept || 'giữ phòng')} / {String(applyDoc.body.toTitle || 'giữ chức danh')}.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="rounded-lg bg-rose-700 px-3 py-2 font-bold text-white" onClick={() => void confirmApply()}>Xác nhận cập nhật</button>
            <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2" onClick={() => setApplyDoc(null)}>Để sau</button>
          </div>
        </div>
      )}
    </div>
  );
}
