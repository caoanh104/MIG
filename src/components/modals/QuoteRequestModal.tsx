import { Modal } from '../common/Modal';
import React, { useState } from 'react';
import { X, Send, CheckCircle2, Building, Phone, Mail, FileText, AlertCircle } from 'lucide-react';
import { PRODUCTS_LIST } from '../../data/migData';
import { vietnamYear } from '../../utils/vietnamYear';
import { useERP } from '../../context/ERPContext';
import { ERPLead } from '../../types/erp';
import { friendlyError } from '../../utils/friendlyError';

interface QuoteRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultProductCode?: string;
  onSuccessSubmit?: (data: any) => void;
  onSuccess?: () => void;
}

export const QuoteRequestModal: React.FC<QuoteRequestModalProps> = ({
  isOpen,
  onClose,
  defaultProductCode = '',
  onSuccessSubmit,
  onSuccess,
}) => {
  const { upsertLead } = useERP();
  const [formData, setFormData] = useState({
    companyName: '',
    taxId: '',
    contactPerson: '',
    phone: '',
    email: '',
    productCode: defaultProductCode || 'MIG-4G-C8i',
    quantity: '100',
    deploymentScope: 'Bắc Bộ',
    note: '',
  });
  const [submitted, setSubmitted] = useState(false);
  const [createdCode, setCreatedCode] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setIsSaving(true);

    try {
      const selectedProduct = PRODUCTS_LIST.find((p) => p.code === formData.productCode);
      const qty = Math.max(1, Number(formData.quantity) || 100);
      const oppCode = `OPP-${vietnamYear()}-MIG${Math.floor(Math.random() * 899 + 100)}`;
      const leadDoc: ERPLead = {
        id: `lead-web-${Date.now()}`,
        code: oppCode,
        title: `[Website] ${formData.companyName.trim()} — ${
          selectedProduct ? selectedProduct.name : formData.productCode
        } (${qty} bộ)`,
        customerId: `web-cus-${Date.now()}`,
        customerName: formData.companyName.trim(),
        contactPerson: formData.contactPerson.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        taxId: formData.taxId.trim(),
        productInterest: selectedProduct
          ? `[${selectedProduct.code}] ${selectedProduct.name}`
          : formData.productCode,
        estimatedValue: qty * 1850000,
        stage: 'NEW',
        assignedTo: 'Phòng Kinh Doanh Dự Án MIG',
        notes: `Khu vực: ${formData.deploymentScope}. Ghi chú: ${formData.note.trim() || 'Đăng ký từ Website MIG'}`,
        leadSource: 'Website Công Khai MIG',
        entity: 'MIG',
        updatedAt: new Date().toISOString(),
      };

      await upsertLead(leadDoc);
      setCreatedCode(oppCode);
      setSubmitted(true);
      if (onSuccessSubmit) onSuccessSubmit(formData);
      if (onSuccess) onSuccess();
    } catch (err: unknown) {
      setSubmitError(
        friendlyError(err, 'Chưa gửi được yêu cầu lúc này. Vui lòng thử lại sau ít phút hoặc gọi số điện thoại của MIG.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setSubmitted(false);
    setSubmitError(null);
    onClose();
  };

  return (
    <Modal open onClose={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 bg-blue-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-800 rounded-lg text-blue-200">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Yêu Cầu Báo Giá & Tư Vấn Kỹ Thuật MIG</h3>
              <p className="text-xs text-blue-200">
                Hệ thống tự động liên thông tạo Cơ hội bán hàng trên Firestore (CRM Phân hệ 04)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-16 h-16 mx-auto bg-emerald-100 rounded-full flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h4 className="text-lg font-bold text-slate-900">Gửi Yêu Cầu Báo Giá Thành Công!</h4>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Thông tin đã được lưu trực tiếp vào hệ thống CRM nội bộ MIG với mã cơ hội{' '}
              <strong className="font-mono text-blue-700">{createdCode}</strong>. Trưởng bộ phận
              Kinh doanh đã phân công chuyên viên liên hệ giải pháp kỹ thuật và gửi hồ sơ báo giá
              trong vòng 04 giờ làm việc.
            </p>
            <div className="pt-4">
              <button
                onClick={handleReset}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                Xác nhận & Đóng
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
            {submitError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tên Doanh nghiệp / Tổ chức <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Building className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    placeholder="VD: Tập đoàn VNPT, Sao Mộc..."
                    value={formData.companyName}
                    onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mã số thuế (nếu có)
                </label>
                <input
                  type="text"
                  placeholder="VD: 0109685908"
                  value={formData.taxId}
                  onChange={(e) => setFormData({ ...formData, taxId: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Người đại diện liên hệ <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Họ tên người phụ trách"
                  value={formData.contactPerson}
                  onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Số điện thoại <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="tel"
                    required
                    placeholder="0913xxxxxx"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Email doanh nghiệp <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  placeholder="contact@company.vn"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Dòng sản phẩm / Thiết bị quan tâm <span className="text-red-500">*</span>
                </label>
                <select
                  value={formData.productCode}
                  onChange={(e) => setFormData({ ...formData, productCode: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500 font-medium"
                >
                  {PRODUCTS_LIST.map((p) => (
                    <option key={p.id} value={p.code}>
                      [{p.code}] {p.name}
                    </option>
                  ))}
                  <option value="CUSTOM_RD">
                    Yêu cầu Đặt hàng R&D / Thiết kế Phần cứng theo yêu cầu
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Dự kiến số lượng (Bộ / Chiếc)
                </label>
                <input
                  type="number"
                  placeholder="100"
                  value={formData.quantity}
                  onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Ghi chú yêu cầu kỹ thuật đặc thù
              </label>
              <textarea
                rows={3}
                placeholder="VD: Cần cấu hình giao thức truyền tin nội bộ APN riêng, kiểm định hợp quy, tích hợp phần mềm theo dõi..."
                value={formData.note}
                onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-slate-600 hover:text-slate-900 font-medium"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold rounded-lg shadow-sm flex items-center gap-1.5 transition-colors"
              >
                <Send className="w-4 h-4" />
                {isSaving ? 'Đang lưu lên CRM...' : 'Gửi Yêu Cầu Báo Giá'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
