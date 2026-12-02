import { Modal } from '../common/Modal';
import React, { useEffect, useState } from 'react';
import { ERPCustomer } from '../../types/erp';
import {
  CUSTOMER_CATEGORIES,
  CustomerProfileEditInput,
  applyCustomerProfileEdit,
  otherCustomerWithTaxId
} from '../../utils/customerProfile';
import { X } from 'lucide-react';

interface CustomerB2BEditModalProps {
  customer: ERPCustomer;
  customers: readonly ERPCustomer[];
  updatedBy: string;
  onClose: () => void;
  onSave: (customer: ERPCustomer) => Promise<void>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function draftFrom(customer: ERPCustomer): CustomerProfileEditInput {
  return {
    name: customer.name || '',
    taxId: customer.taxId || '',
    address: customer.address || '',
    representative: customer.representative || '',
    position: customer.position || '',
    phone: customer.phone || '',
    email: customer.email || '',
    bankAccount: customer.bankAccount || '',
    category: customer.category,
    industry: customer.industry || '',
    leadSource: customer.leadSource || '',
    assignedTo: customer.assignedTo || '',
    pointOfContact: customer.pointOfContact === 'PM' ? 'PM' : 'ASSIGNEE',
    pmFullName: customer.pmContact?.fullName || '',
    pmEmail: customer.pmContact?.email || ''
  };
}

const fieldClass = 'w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg';

export const CustomerB2BEditModal: React.FC<CustomerB2BEditModalProps> = ({
  customer,
  customers,
  updatedBy,
  onClose,
  onSave,
  onShowToast
}) => {
  const [draft, setDraft] = useState<CustomerProfileEditInput>(() => draftFrom(customer));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(draftFrom(customer));
    setFormError(null);
    // Snapshot Firestore tạo object mới cho cùng mã khách. Chỉ nạp lại khi đổi hồ sơ,
    // nếu không chữ đang gõ bị xóa — kể cả khi lưu lỗi và bản ghi lạc quan thay object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer.id]);

  const set = <K extends keyof CustomerProfileEditInput>(key: K, value: CustomerProfileEditInput[K]) => {
    setFormError(null);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const fail = (message: string) => {
    setFormError(message);
    onShowToast(message, 'error');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = applyCustomerProfileEdit(customer, draft, {
      updatedAt: new Date().toISOString(),
      updatedBy
    });
    if (!result.ok) {
      fail(result.message);
      return;
    }
    const duplicate = otherCustomerWithTaxId(customers, result.customer.taxId, customer.id);
    if (duplicate) {
      fail(`Mã số thuế đã thuộc hồ sơ ${duplicate.code}. Không ghi trùng MST.`);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onSave(result.customer);
      onShowToast(`Đã cập nhật hồ sơ khách hàng ${result.customer.code}.`, 'success');
      onClose();
    } catch (error) {
      const raw = error instanceof Error ? error.message : '';
      const denied = /permission|PERMISSION_DENIED/i.test(raw);
      fail(
        denied || !raw || raw.startsWith('{')
          ? 'Không lưu được hồ sơ khách hàng. Kiểm tra quyền của phòng ban, rồi thử lại.'
          : raw
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      className="fixed inset-0 z-[60] bg-slate-950/70 flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h4 className="text-sm font-bold">Sửa hồ sơ khách hàng doanh nghiệp (B2B)</h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Mã khách hàng và pháp nhân giữ nguyên. Sửa thông tin còn thiếu hoặc ghi sai.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs overflow-y-auto">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="font-semibold text-slate-700 mb-1">Mã khách hàng</div>
              <div className="p-2.5 bg-slate-100 border border-slate-200 rounded-lg font-mono font-bold text-slate-800">
                {customer.code}
              </div>
            </div>
            <div>
              <div className="font-semibold text-slate-700 mb-1">Pháp nhân</div>
              <div className="p-2.5 bg-slate-100 border border-slate-200 rounded-lg font-bold text-slate-800">
                {customer.entity}
              </div>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-name">
              Tên pháp nhân Khách hàng / Chủ đầu tư:
            </label>
            <input
              id="edit-cust-name"
              type="text"
              required
              value={draft.name}
              onChange={(event) => set('name', event.target.value)}
              className={`${fieldClass} font-bold`}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-tax">
                Mã số thuế:
              </label>
              <input
                id="edit-cust-tax"
                type="text"
                required
                value={draft.taxId}
                onChange={(event) => set('taxId', event.target.value)}
                className={`${fieldClass} font-mono`}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-category">
                Nhóm khách hàng:
              </label>
              <select
                id="edit-cust-category"
                value={draft.category}
                onChange={(event) => set('category', event.target.value as ERPCustomer['category'])}
                className={fieldClass}
              >
                {CUSTOMER_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-address">
              Địa chỉ trụ sở:
            </label>
            <input
              id="edit-cust-address"
              type="text"
              required
              value={draft.address}
              onChange={(event) => set('address', event.target.value)}
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-rep">
                Người đại diện pháp luật:
              </label>
              <input
                id="edit-cust-rep"
                type="text"
                required
                value={draft.representative}
                onChange={(event) => set('representative', event.target.value)}
                className={fieldClass}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-position">
                Chức vụ:
              </label>
              <input
                id="edit-cust-position"
                type="text"
                required
                value={draft.position}
                onChange={(event) => set('position', event.target.value)}
                className={fieldClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-phone">
                Số điện thoại:
              </label>
              <input
                id="edit-cust-phone"
                type="text"
                value={draft.phone}
                onChange={(event) => set('phone', event.target.value)}
                className={fieldClass}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-email">
                Email:
              </label>
              <input
                id="edit-cust-email"
                type="email"
                value={draft.email}
                onChange={(event) => set('email', event.target.value)}
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-bank">
              Tài khoản ngân hàng:
            </label>
            <input
              id="edit-cust-bank"
              type="text"
              value={draft.bankAccount}
              onChange={(event) => set('bankAccount', event.target.value)}
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-industry">
                Ngành nghề:
              </label>
              <input
                id="edit-cust-industry"
                type="text"
                value={draft.industry}
                onChange={(event) => set('industry', event.target.value)}
                placeholder="Để trống nếu chưa có"
                className={fieldClass}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-source">
                Nguồn khách:
              </label>
              <input
                id="edit-cust-source"
                type="text"
                value={draft.leadSource}
                onChange={(event) => set('leadSource', event.target.value)}
                placeholder="Để trống nếu chưa có"
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-assignee">
              Người phụ trách:
            </label>
            <input
              id="edit-cust-assignee"
              type="text"
              value={draft.assignedTo}
              onChange={(event) => set('assignedTo', event.target.value)}
              placeholder="Để trống nếu chưa gán"
              className={fieldClass}
            />
          </div>
          <fieldset className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-2">
            <legend className="px-1 font-bold text-indigo-950">Đầu mối liên hệ</legend>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="point-of-contact"
                className="mt-0.5"
                checked={draft.pointOfContact === 'ASSIGNEE'}
                onChange={() => set('pointOfContact', 'ASSIGNEE')}
              />
              <span>Người phụ trách (mặc định)</span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="point-of-contact"
                className="mt-0.5"
                checked={draft.pointOfContact === 'PM'}
                onChange={() => set('pointOfContact', 'PM')}
              />
              <span>Quản lý dự án (PM) — chỉ họ và tên và email công ty</span>
            </label>
            {draft.pointOfContact === 'PM' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-pm-name">
                    Họ và tên PM:
                  </label>
                  <input
                    id="edit-cust-pm-name"
                    type="text"
                    required
                    value={draft.pmFullName}
                    onChange={(event) => set('pmFullName', event.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1" htmlFor="edit-cust-pm-email">
                    Email công ty:
                  </label>
                  <input
                    id="edit-cust-pm-email"
                    type="email"
                    required
                    value={draft.pmEmail}
                    onChange={(event) => set('pmEmail', event.target.value)}
                    placeholder="ten@congty.vn"
                    className={fieldClass}
                  />
                </div>
              </div>
            )}
          </fieldset>
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold">
              {formError}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-bold"
            >
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
