import React, { useState } from 'react';
import {
  Users2,
  FileText,
  ShieldCheck,
  Wrench,
  Download,
  PlusCircle,
  CheckCircle2,
  Send,
  Layers,
  FileCheck,
  PenTool,
} from 'lucide-react';
import { CONTRACTS_LIST, SAMPLE_SERIAL_DATABASE } from '../../data/migData';
import { useERP } from '../../context/ERPContext';
import { ERPWarrantyTicket } from '../../types/erp';
import { printContractA4 } from '../../utils/wordExportUtils';

interface PartnerPortalProps {
  onOpenSerialTrace: (serial?: string) => void;
  portalType?: 'customer' | 'partner';
}

export const PartnerPortal: React.FC<PartnerPortalProps> = ({
  onOpenSerialTrace,
  portalType = 'customer',
}) => {
  const {
    contracts: erpContracts,
    warrantyTickets,
    upsertWarrantyTicket,
    openOnlineSigning,
  } = useERP();

  const customerAccounts = [
    { id: 'Sao Mộc', name: 'Công ty Cổ phần Công nghệ & Ứng dụng Sao Mộc', type: 'Khách hàng Doanh nghiệp' },
    { id: 'AVIC', name: 'Công ty Cổ phần Năng lượng AVIC', type: 'Khách hàng Năng lượng EVN' },
    { id: 'SAVIOR BRAIN, INC', name: 'SAVIOR BRAIN, INC (Bắc Mỹ)', type: 'Khách hàng Quốc tế' },
  ];

  const strategicPartnerAccounts = [
    { id: 'Sunhouse', name: 'CTCP NC&SX Công nghệ Sunhouse', type: 'Đối tác Gia công SMT' },
    { id: 'Hòa An', name: 'CTCP XNK Hòa An', type: 'Đối tác Gia công Khuôn vỏ' },
  ];

  const partnerAccounts = portalType === 'partner' ? strategicPartnerAccounts : customerAccounts;

  const [activePartner, setActivePartner] = useState<string>(
    portalType === 'partner' ? 'Sunhouse' : 'Sao Mộc'
  );
  const [activeTab, setActiveTab] = useState<'contracts' | 'devices' | 'tickets' | 'shared_docs'>('contracts');
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setActivePartner(portalType === 'partner' ? 'Sunhouse' : 'Sao Mộc');
  }, [portalType]);

  const notify = (msg: string) => {
    setPortalNotice(msg);
    setTimeout(() => setPortalNotice(null), 4000);
  };

  // Merge real Firestore contracts with static seed list
  const combinedContracts = erpContracts.length > 0 ? erpContracts : CONTRACTS_LIST;
  const myContracts = combinedContracts.filter((c) =>
    c.partnerName.toLowerCase().includes(activePartner.toLowerCase())
  );

  // Filter devices for this partner
  const myDevices = SAMPLE_SERIAL_DATABASE.filter((d) =>
    d.customerName.toLowerCase().includes(activePartner.toLowerCase())
  );

  const [newTicketTitle, setNewTicketTitle] = useState('');
  const [newTicketSerial, setNewTicketSerial] = useState('');
  const [newTicketNote, setNewTicketNote] = useState('');
  const [isAddingTicket, setIsAddingTicket] = useState(false);
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicketTitle.trim()) return;
    setIsSubmittingTicket(true);
    try {
      const code = `BH-2026-${Math.floor(Math.random() * 899 + 100)}`;
      const ticketPayload: ERPWarrantyTicket = {
        id: `wt-portal-${Date.now()}`,
        code,
        customerId: `partner-${activePartner}`,
        customerName: activePartner,
        contractCode: myContracts[0]?.code || 'HĐ-MIG-2026',
        serialNumber: newTicketSerial.trim() || myDevices[0]?.serialNumber || 'MIG-C8I-2025-0892',
        productCode: myDevices[0]?.productCode || 'MIG-4G-C8i',
        productName: myDevices[0]?.productName || 'Thiết bị Giám sát & Điều khiển MIG',
        warrantyStatus: 'IN_WARRANTY',
        warrantyExpireDate: '31/12/2027',
        issueDescription: `${newTicketTitle.trim()}${newTicketNote.trim() ? ' — ' + newTicketNote.trim() : ''}`,
        technicalDiagnosis: 'Đã tiếp nhận từ Cổng Khách hàng/Đối tác B2B, đang phân luồng kỹ sư SLA.',
        solution: 'Kiểm tra log OTA từ xa và phản hồi trong 02 giờ làm việc.',
        step: 'RECEIVED',
        status: 'RECEIVED',
        priority: 'MEDIUM',
        slaTargetHours: 4,
        slaActualHours: 0,
        assignedEngineer: 'Ban Kỹ thuật & Bảo hành MIG',
        receivedDate: new Date().toLocaleDateString('vi-VN'),
        entity: 'MIG',
        updatedAt: new Date().toISOString(),
      };
      await upsertWarrantyTicket(ticketPayload);
      setNewTicketTitle('');
      setNewTicketSerial('');
      setNewTicketNote('');
      setIsAddingTicket(false);
      notify(`Đã ghi nhận phiếu hỗ trợ kỹ thuật ${code} lên hệ thống Bảo hành Firestore!`);
    } catch (err: any) {
      notify(err?.message || 'Không thể tạo phiếu hỗ trợ lúc này.');
    } finally {
      setIsSubmittingTicket(false);
    }
  };

  const filteredTickets = warrantyTickets.filter((t) =>
    t.customerName.toLowerCase().includes(activePartner.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {portalNotice && (
        <div className="p-4 rounded-xl bg-emerald-900 text-white text-xs font-semibold flex items-center gap-2 shadow-lg">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{portalNotice}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-blue-600/30 border border-blue-400/30 rounded-xl text-blue-300">
              <Users2 className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold">
                  {portalType === 'partner'
                    ? 'Cổng Đối Tác Chiến Lược MIG'
                    : 'Cổng Khách Hàng Doanh Nghiệp MIG'}
                </h2>
                <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded text-xs font-semibold">
                  Đồng bộ ERP Thời gian thực
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                {portalType === 'partner'
                  ? 'Không gian làm việc dành cho Đối tác gia công & cung ứng: Theo dõi hợp đồng, đơn hàng gia công, chất lượng & bản vẽ kỹ thuật.'
                  : 'Không gian làm việc dành cho Khách hàng: Theo dõi hợp đồng, tiến độ bàn giao, bảo hành thiết bị & hỗ trợ kỹ thuật SLA.'}
              </p>
            </div>
          </div>

          <div className="bg-slate-800/90 p-2.5 rounded-xl border border-slate-700 text-xs">
            <label className="block text-slate-400 text-[11px] mb-1 font-medium">
              Đang xem hồ sơ của đơn vị:
            </label>
            <select
              value={activePartner}
              onChange={(e) => setActivePartner(e.target.value)}
              aria-label="Chọn tài khoản đối tác"
              className="bg-slate-900 text-white border border-slate-700 rounded-lg px-3 py-1.5 font-bold focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              {partnerAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.type})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab('contracts')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'contracts'
              ? 'border-blue-600 text-blue-600 bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Hợp Đồng & Tiến Độ Bàn Giao ({myContracts.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('devices')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'devices'
              ? 'border-blue-600 text-blue-600 bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Thiết Bị Đã Lắp Đặt & Bảo Hành ({myDevices.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('tickets')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'tickets'
              ? 'border-blue-600 text-blue-600 bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>Yêu Cầu Hỗ Trợ Kỹ Thuật / SLA ({filteredTickets.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('shared_docs')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'shared_docs'
              ? 'border-blue-600 text-blue-600 bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Download className="w-4 h-4" />
          <span>Tài Liệu & Bản Vẽ Kỹ Thuật Cho Phép</span>
        </button>
      </div>

      {/* Tab 1: Contracts */}
      {activeTab === 'contracts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Danh sách Hợp đồng / Đơn hàng trong phạm vi được cấp quyền
            </h3>
            <span className="text-xs text-slate-500">
              Nguyên tắc bảo mật: Không hiển thị giá vốn BOM chi tiết hoặc dữ liệu của đối tác khác.
            </span>
          </div>

          {myContracts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {myContracts.map((ct) => {
                const fullErpContract = erpContracts.find((ec) => ec.id === ct.id || ec.code === ct.code);
                return (
                  <div
                    key={ct.id}
                    className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                          {ct.code}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900 mt-1.5">
                          {ct.description}
                        </h4>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                        {ct.status === 'completed' ? 'Đã hoàn thành' : 'Đang thực hiện'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl space-y-1">
                      <div>
                        Sản phẩm / Hạng mục: <strong>{ct.itemsSummary}</strong>
                      </div>
                      <div>
                        Thời hạn thực hiện: <strong>{ct.period}</strong>
                      </div>
                      <div>
                        Pháp nhân ký kết: <strong>{ct.entity}</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-500 block">Giá trị hợp đồng:</span>
                        <span className="text-sm font-bold text-slate-900 font-mono">
                          {ct.value.toLocaleString('vi-VN')} VNĐ
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {fullErpContract && (
                          <>
                            <button
                              onClick={() => printContractA4(fullErpContract)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" /> In PDF A4
                            </button>
                            <button
                              onClick={() =>
                                openOnlineSigning(
                                  'contract',
                                  fullErpContract.id,
                                  undefined,
                                  fullErpContract.signToken
                                )
                              }
                              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
                            >
                              <PenTool className="w-3.5 h-3.5" /> Ký số Bên A
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-500 text-xs">
              Chưa phát sinh hợp đồng kinh tế cho đơn vị này hoặc đang trong quá trình thương thảo báo giá.
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Devices & Warranty */}
      {activeTab === 'devices' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Thiết bị đã xuất kho & Bàn giao lắp đặt
            </h3>
          </div>

          {myDevices.length > 0 ? (
            <div className="space-y-3">
              {myDevices.map((dev) => (
                <div
                  key={dev.serialNumber}
                  className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {dev.serialNumber}
                      </span>
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-xs font-semibold">
                        Bảo hành: {dev.warrantyStatus === 'ACTIVE' ? 'Đang hiệu lực' : 'Hết hạn'}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-800">{dev.productName}</div>
                    <div className="text-xs text-slate-500">
                      Vị trí lắp đặt: <span className="text-slate-700">{dev.installationSite}</span> • Hạn bảo hành:{' '}
                      <span className="font-semibold text-blue-700">{dev.warrantyExpireDate}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onOpenSerialTrace(dev.serialNumber)}
                      className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-semibold"
                    >
                      Truy xuất nguồn gốc
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab('tickets');
                        setIsAddingTicket(true);
                        setNewTicketSerial(dev.serialNumber);
                        setNewTicketTitle(`Yêu cầu bảo dưỡng / kiểm tra thiết bị Serial ${dev.serialNumber}`);
                      }}
                      className="px-3 py-1.5 bg-slate-800 text-white hover:bg-slate-900 rounded-lg text-xs font-semibold"
                    >
                      Báo sự cố thiết bị
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-2">
              <p className="text-xs text-slate-500">
                Chưa có thiết bị nào gắn trực tiếp dưới tên {activePartner}.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Tickets & SLA */}
      {activeTab === 'tickets' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Yêu cầu Hỗ trợ Kỹ thuật & Cam kết SLA (Đồng bộ Phân hệ Bảo hành KD11)
              </h3>
              <p className="text-xs text-slate-500">
                Thời gian phản hồi ≤ 02 giờ, giải quyết sự cố ≤ 24 giờ
              </p>
            </div>

            <button
              onClick={() => setIsAddingTicket(!isAddingTicket)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Tạo Phiếu Hỗ Trợ Mới</span>
            </button>
          </div>

          {isAddingTicket && (
            <form
              onSubmit={handleCreateTicket}
              className="bg-white p-5 rounded-xl border border-blue-200 shadow-md space-y-3 text-xs"
            >
              <h4 className="font-bold text-slate-900 text-sm">
                Gửi Yêu Cầu Kỹ Thuật Cho Đội Ngũ MIG CSKH
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tiêu đề yêu cầu / Sự cố <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="VD: Cần hỗ trợ cập nhật firmware cho lô thiết bị C8i..."
                    value={newTicketTitle}
                    onChange={(e) => setNewTicketTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Số Serial thiết bị (nếu có)
                  </label>
                  <input
                    type="text"
                    placeholder="VD: MIG-C8I-2025-0892"
                    value={newTicketSerial}
                    onChange={(e) => setNewTicketSerial(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mô tả chi tiết hiện tượng kỹ thuật
                </label>
                <textarea
                  rows={2}
                  placeholder="Mô tả hiện tượng, mã lỗi, mốc thời gian phát sinh..."
                  value={newTicketNote}
                  onChange={(e) => setNewTicketNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddingTicket(false)}
                  className="px-3 py-1.5 text-slate-600 hover:text-slate-900"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingTicket}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold rounded-lg flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isSubmittingTicket ? 'Đang gửi...' : 'Gửi Yêu Cầu'}
                </button>
              </div>
            </form>
          )}

          {/* Tickets List */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-semibold uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Mã Ticket</th>
                    <th className="p-3">Serial Thiết Bị</th>
                    <th className="p-3">Nội dung hỗ trợ</th>
                    <th className="p-3">Ngày gửi</th>
                    <th className="p-3">Ưu tiên</th>
                    <th className="p-3">Kỹ sư phụ trách</th>
                    <th className="p-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTickets.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-700">{t.code}</td>
                      <td className="p-3 font-mono text-slate-700">{t.serialNumber}</td>
                      <td className="p-3 font-semibold text-slate-900">{t.issueDescription}</td>
                      <td className="p-3 text-slate-500">{t.receivedDate}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            t.priority === 'CRITICAL' || t.priority === 'HIGH'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {t.priority}
                        </span>
                      </td>
                      <td className="p-3 text-slate-700 font-medium">{t.assignedEngineer}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            t.step === 'COMPLETED' || t.step === 'CLOSED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {t.step || t.status || 'RECEIVED'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredTickets.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-500">
                        Chưa có phiếu yêu cầu hỗ trợ kỹ thuật nào cho đơn vị {activePartner}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Shared Documents */}
      {activeTab === 'shared_docs' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Tài liệu kỹ thuật & Hướng dẫn sử dụng được chia sẻ
            </h3>
            <span className="text-xs text-slate-500">
              Phân quyền theo từng đối tác và thời hạn hiệu lực
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-blue-700">
                <FileText className="w-5 h-5" />
                <span className="font-bold text-xs">Tài liệu API & Giao thức truyền tin</span>
              </div>
              <p className="text-xs text-slate-600">
                Đặc tả giao thức bản tin TCP/UDP, mã hóa đường truyền APN riêng cho thiết bị C8i & M8i.
              </p>
              <button
                onClick={() =>
                  notify('Đã gửi yêu cầu trích xuất tài liệu MIG-Protocols-2026.pdf theo quyền B2B.')
                }
                className="w-full py-2 bg-slate-50 hover:bg-slate-100 text-blue-700 rounded-lg text-xs font-semibold border border-slate-200 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Tải tài liệu (PDF)
              </button>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-indigo-700">
                <FileCheck className="w-5 h-5" />
                <span className="font-bold text-xs">Hồ sơ Hợp chuẩn & Hợp quy</span>
              </div>
              <p className="text-xs text-slate-600">
                Giấy chứng nhận QCVN 31:2014/BGTVT và QCVN 12:2015/BTTTT phục vụ hồ sơ đăng kiểm phương tiện.
              </p>
              <button
                onClick={() => notify('Đã chuẩn bị bộ hồ sơ chứng nhận hợp quy QCVN (PDF).')}
                className="w-full py-2 bg-slate-50 hover:bg-slate-100 text-indigo-700 rounded-lg text-xs font-semibold border border-slate-200 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Tải Chứng chỉ (PDF)
              </button>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-emerald-700">
                <Layers className="w-5 h-5" />
                <span className="font-bold text-xs">Bản vẽ Kỹ thuật Cơ khí & Jig</span>
              </div>
              <p className="text-xs text-slate-600">
                Bản vẽ 2D/3D kích thước lắp ráp hộp bảo vệ, tiêu chuẩn ép keo UV dành cho đối tác gia công.
              </p>
              <button
                onClick={() => notify('Đã kiểm tra quyền truy cập gói bản vẽ kỹ thuật CAD đối tác.')}
                className="w-full py-2 bg-slate-50 hover:bg-slate-100 text-emerald-700 rounded-lg text-xs font-semibold border border-slate-200 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Tải Bản vẽ (ZIP)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
