import React, { useEffect, useState } from 'react';
import { Modal } from '../../common/Modal';
import { X } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import type { ERPEmployee } from '../../../types/erp';
import {
  EmployeeHr,
  EmployeePrivate,
  GENDERS,
  blankHr,
  blankPrivate,
  formatVnd,
  formatVnDate,
  personalFieldIssues,
  selfEditChanges,
  withPay
} from '../../../utils/labourBook';
import { countOwnEmployees, loadOwnEmployee, ownEmployeeCountWarning, readHr, readPay, readPrivate, saveSelfLabourProfile } from '../../../utils/labourBookStore';

const INPUT = 'w-full rounded-lg border border-slate-300 p-2 text-xs';

export const MyLabourProfile: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { currentUser } = useERP();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [warning, setWarning] = useState('');
  const [employee, setEmployee] = useState<ERPEmployee | null>(null);
  const [baselineEmployee, setBaselineEmployee] = useState<ERPEmployee | null>(null);
  const [priv, setPriv] = useState<EmployeePrivate | null>(null);
  const [baselinePrivate, setBaselinePrivate] = useState<EmployeePrivate | null>(null);
  const [hr, setHr] = useState<EmployeeHr | null>(null);
  const [showPay, setShowPay] = useState(false);

  useEffect(() => {
    if (!open) {
      setEmployee(null);
      setPriv(null);
      setHr(null);
      setShowPay(false);
      setBaselineEmployee(null);
      setBaselinePrivate(null);
      setMessage('');
      setLoading(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setEmployee(null);
    setPriv(null);
    setHr(null);
    setShowPay(false);
    setMessage('');
    (async () => {
      try {
        const count = await countOwnEmployees();
        const found = await loadOwnEmployee();
        if (cancelled) return;
        setWarning(ownEmployeeCountWarning(count));
        setEmployee(found);
        setBaselineEmployee(found);
        if (!found) {
          setPriv(null);
          setHr(null);
          return;
        }
        const [personal, book, pay] = await Promise.all([readPrivate(found), readHr(found), readPay(found)]);
        if (cancelled) return;
        const personalDoc = personal || blankPrivate(found, currentUser?.id || '');
        setPriv(personalDoc);
        setBaselinePrivate(personalDoc);
        setHr(book ? withPay(book, pay) : null);
        setShowPay(pay != null);
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : 'Không tải được hồ sơ.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, currentUser?.id]);

  const save = async () => {
    if (!employee || !priv || !baselineEmployee || !baselinePrivate) return;
    const issues = personalFieldIssues(employee, {
      ...priv,
      cccdNo: priv.cccdNo.replace(/\D/g, ''),
      taxCode: priv.taxCode.replace(/\D/g, '')
    });
    if (issues.length > 0) {
      setMessage(issues.join(' '));
      return;
    }
    const nextPriv = { ...priv, cccdNo: priv.cccdNo.replace(/\D/g, ''), taxCode: priv.taxCode.replace(/\D/g, '') };
    const changes = selfEditChanges(baselineEmployee, employee, baselinePrivate, nextPriv);
    if (changes.length === 0) {
      setMessage('Không có thay đổi để lưu.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const patch: Partial<Pick<ERPEmployee, 'gender' | 'nationality' | 'phone' | 'qualification' | 'skillLevel'>> = {};
      if ((baselineEmployee.gender || '') !== (employee.gender || '')) patch.gender = employee.gender || '';
      if ((baselineEmployee.nationality || '') !== (employee.nationality || '')) patch.nationality = employee.nationality || '';
      if (baselineEmployee.phone !== employee.phone) patch.phone = employee.phone;
      if ((baselineEmployee.qualification || '') !== (employee.qualification || '')) patch.qualification = employee.qualification || '';
      if ((baselineEmployee.skillLevel || '') !== (employee.skillLevel || '')) patch.skillLevel = employee.skillLevel || '';
      await saveSelfLabourProfile({
        employeeId: employee.id,
        actorName: currentUser?.fullName || employee.fullName,
        employeePatch: patch,
        priv: nextPriv,
        changes
      });
      setBaselineEmployee(employee);
      setBaselinePrivate(nextPriv);
      setPriv(nextPriv);
      setMessage('Đã lưu. Phòng Nhân sự thấy nhật ký các trường vừa đổi.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được hồ sơ.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-3 text-white">
          <h4 className="text-sm font-bold">Hồ sơ của tôi</h4>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-4 p-4 text-xs">
          <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sky-950">
            Thông tin này phục vụ sổ quản lý lao động và thủ tục bảo hiểm theo Nghị định 13/2023/NĐ-CP. Anh/chị chỉ điền thông tin của mình. Hợp đồng, lương và bảo hiểm do Phòng Nhân sự quản lý; anh/chị xem được phần của mình nhưng không sửa.
          </p>
          {loading && <p>Đang tải hồ sơ...</p>}
          {warning && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{warning}</p>}
          {!loading && !employee && (
            <p className="rounded-lg border border-slate-200 p-3 text-slate-700">
              Phòng Nhân sự chưa tạo hồ sơ lao động cho bạn. Nếu anh/chị đã có hồ sơ giấy, hãy báo Phòng Nhân sự gắn tài khoản đăng nhập. Anh/chị không tự tạo hồ sơ mới.
            </p>
          )}
          {employee && priv && (
            <>
              <section className="space-y-2">
                <h5 className="font-bold text-slate-900">Thông tin cá nhân</h5>
                <div className="grid gap-3 md:grid-cols-2">
                  <Readonly label="Họ và tên" value={employee.fullName} />
                  <label>Giới tính
                    <select className={INPUT} value={employee.gender || ''} onChange={(e) => setEmployee({ ...employee, gender: e.target.value as ERPEmployee['gender'] })}>
                      <option value="">Chưa chọn</option>
                      {GENDERS.map((gender) => <option key={gender}>{gender}</option>)}
                    </select>
                  </label>
                  <label>Quốc tịch
                    <input className={INPUT} maxLength={64} value={employee.nationality || ''} onChange={(e) => setEmployee({ ...employee, nationality: e.target.value })} />
                  </label>
                  <label>Số điện thoại
                    <input className={INPUT} maxLength={32} value={employee.phone} onChange={(e) => setEmployee({ ...employee, phone: e.target.value })} />
                  </label>
                  <Readonly label="Email" value={employee.email} />
                  <Readonly label="Chức danh" value={employee.position} />
                  <Readonly label="Bộ phận" value={employee.department} />
                  <label className="md:col-span-2">Trình độ chuyên môn kỹ thuật
                    <input className={INPUT} maxLength={300} value={employee.qualification || ''} onChange={(e) => setEmployee({ ...employee, qualification: e.target.value })} />
                  </label>
                  <label>Bậc trình độ kỹ năng nghề
                    <input className={INPUT} maxLength={64} value={employee.skillLevel || ''} onChange={(e) => setEmployee({ ...employee, skillLevel: e.target.value })} />
                  </label>
                </div>
              </section>
              <section className="space-y-2">
                <h5 className="font-bold text-slate-900">Giấy tờ CCCD / mã số thuế</h5>
                <div className="grid gap-3 md:grid-cols-2">
                  <label>Ngày sinh<input type="date" className={INPUT} value={priv.dateOfBirth} onChange={(e) => setPriv({ ...priv, dateOfBirth: e.target.value })} /></label>
                  <label>Nơi thường trú<input className={INPUT} maxLength={500} value={priv.permanentAddress} onChange={(e) => setPriv({ ...priv, permanentAddress: e.target.value })} /></label>
                  <label className="md:col-span-2">Chỗ ở hiện nay<input className={INPUT} maxLength={500} value={priv.currentAddress} onChange={(e) => setPriv({ ...priv, currentAddress: e.target.value })} /></label>
                  <label>Số CCCD<input className={INPUT} value={priv.cccdNo} onChange={(e) => setPriv({ ...priv, cccdNo: e.target.value })} /></label>
                  <label>Ngày cấp<input type="date" className={INPUT} value={priv.cccdIssueDate} onChange={(e) => setPriv({ ...priv, cccdIssueDate: e.target.value })} /></label>
                  <label>Nơi cấp<input className={INPUT} maxLength={200} value={priv.cccdIssuePlace} onChange={(e) => setPriv({ ...priv, cccdIssuePlace: e.target.value })} /></label>
                  <label>Mã số thuế<input className={INPUT} value={priv.taxCode} onChange={(e) => setPriv({ ...priv, taxCode: e.target.value })} /></label>
                  <label>Ngày đăng ký<input type="date" className={INPUT} value={priv.taxRegDate} onChange={(e) => setPriv({ ...priv, taxRegDate: e.target.value })} /></label>
                  <label>Nơi đăng ký<input className={INPUT} maxLength={200} value={priv.taxRegPlace} onChange={(e) => setPriv({ ...priv, taxRegPlace: e.target.value })} /></label>
                </div>
              </section>
              <section className="space-y-2">
                <h5 className="font-bold text-slate-900">Hợp đồng – lương – bảo hiểm</h5>
                <ContractView hr={hr || blankHr(employee, '')} empty={!hr} showPay={showPay} />
              </section>
              <div className="flex items-center justify-between gap-3">
                <p className="text-slate-600">{message}</p>
                <button type="button" disabled={saving || loading} onClick={save} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                  {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </>
          )}
          {message && !employee && <p className="text-red-700">{message}</p>}
        </div>
      </div>
    </Modal>
  );
};

function Readonly({ label, value }: { label: string; value: string }) {
  return (
    <label className="block text-slate-500">{label}
      <input className={`${INPUT} bg-slate-50`} value={value} disabled />
    </label>
  );
}

function ContractView({ hr, empty, showPay }: { hr: EmployeeHr; empty: boolean; showPay: boolean }) {
  if (empty) return <p className="text-slate-500">Phòng Nhân sự chưa nhập hợp đồng, lương và bảo hiểm.</p>;
  const lines = [
    ['Hợp đồng dịch vụ', hr.serviceContract.no, hr.serviceContract.expiryDate],
    ['Thử việc', hr.probation.no, hr.probation.expiryDate],
    ['HĐLĐ lần đầu', `${hr.contract1.type} ${hr.contract1.no}`.trim(), hr.contract1.expiryDate],
    ['HĐLĐ lần 2', `${hr.contract2.type} ${hr.contract2.no}`.trim(), hr.contract2.expiryDate],
    ['HĐLĐ lần 3', `${hr.contract3?.type || ''} ${hr.contract3?.no || ''}`.trim(), hr.contract3?.expiryDate || '']
  ];
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      {lines.map(([label, no, expiry]) => (
        <div key={label} className="flex justify-between gap-3">
          <span>{label}</span>
          <span className="text-right">{no || '—'}{expiry ? ` · hết hạn ${formatVnDate(expiry)}` : ''}</span>
        </div>
      ))}
      {showPay && <div className="flex justify-between"><span>Mức lương chính</span><strong>{formatVnd(hr.baseSalary)}</strong></div>}
      {showPay && <div className="flex justify-between"><span>Mức lương đóng BHXH</span><strong>{formatVnd(hr.insuranceSalary)}</strong></div>}
      <div className="flex justify-between"><span>Mã số BHXH</span><span>{hr.insuranceCode || '—'}</span></div>
      {showPay && <div className="flex justify-between"><span>Mức đóng</span><strong>{formatVnd(hr.insuranceFee)}</strong></div>}
      <div className="flex justify-between"><span>Tháng bắt đầu</span><span>{hr.insuranceStartMonth || '—'}</span></div>
    </div>
  );
}
