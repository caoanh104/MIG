import React, { useState } from 'react';
import {
  Users2,
  FileText,
  ShieldCheck,
  Truck,
  Wrench,
  Download,
  PlusCircle,
  AlertCircle,
  CheckCircle2,
  Clock,
  Send,
  Building,
  QrCode,
  Layers,
  FileCheck
} from 'lucide-react';
import { CONTRACTS_LIST, SAMPLE_SERIAL_DATABASE } from '../../data/migData';

interface PartnerPortalProps {
  onOpenSerialTrace: () => void;
}

export const PartnerPortal: React.FC<PartnerPortalProps> = ({ onOpenSerialTrace }) => {
  // Switch between demo partner accounts
  const [activePartner, setActivePartner] = useState<string>('Sao Mộc');
  const [activeTab, setActiveTab] = useState<'contracts' | 'devices' | 'tickets' | 'shared_docs'>('contracts');

  const partnerAccounts = [
    { id: 'Sao Mộc', name: 'Công ty Cổ phần Công nghệ & Ứng dụng Sao Mộc', type: 'Khách hàng Doanh nghiệp' },
    { id: 'AVIC', name: 'Công ty Cổ phần Năng lượng AVIC', type: 'Khách hàng Năng lượng EVN' },
    { id: 'SAVIOR BRAIN, INC', name: 'SAVIOR BRAIN, INC (Bắc Mỹ)', type: 'Khách hàng Quốc tế' },
    { id: 'Sunhouse', name: 'CTCP NC&SX Công nghệ Sunhouse', type: 'Đối tác Gia công SMT' },
    { id: 'Hòa An', name: 'CTCP XNK Hòa An', type: 'Đối tác Gia công Khuôn vỏ' }
  ];

  // Filter contracts for this partner
  const myContracts = CONTRACTS_LIST.filter(c =>
    c.partnerName.toLowerCase().includes(activePartner.toLowerCase())
  );

  // Filter devices for this partner
  const myDevices = SAMPLE_SERIAL_DATABASE.filter(d =>
    d.customerName.toLowerCase().includes(activePartner.toLowerCase())
  );

  // Tickets state
  const [tickets, setTickets] = useState([
    {
      id: 'TCK-2026-0041',
      partner: 'Sao Mộc',
      title: 'Yêu cầu cấu hình thêm 15 cảm biến nhiệt độ vào cổng RS485 trên C8i',
      createdDate: '10/09/2026',
      priority: 'Trung bình',
      status: 'Đang xử lý',
      slaHours: '4h phản hồi (Đạt)',
      technician: 'Lê Hoàng Long (CSKH MIG)'
    },
    {
      id: 'TCK-2026-0038',
      partner: 'Sao Mộc',
      title: 'Cập nhật danh sách lái xe thẻ RFID cho lô 50 xe container Hải Phòng',
      createdDate: '02/09/2026',
      priority: 'Cao',
      status: 'Đã hoàn thành',
      slaHours: '2h giải quyết',
      technician: 'Vũ Đức Thịnh'
    },
    {
      id: 'TCK-2026-0045',
      partner: 'AVIC',
      title: 'Cảnh báo nhiệt độ pha A trạm biến áp trung gian 110kV An Khánh',
      createdDate: '14/09/2026',
      priority: 'Khẩn cấp',
      status: 'Đang xử lý',
      slaHours: '1h phản hồi',
      technician: 'Đội Kỹ thuật Lưới điện MIG'
    }
  ]);

  const [newTicketTitle, setNewTicketTitle] = useState('');
  const [newTicketNote, setNewTicketNote] = useState('');
  const [isAddingTicket, setIsAddingTicket] = useState(false);

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicketTitle.trim()) return;
    const newT = {
      id: `TCK-2026-${Math.floor(Math.random() * 899 + 100)}`,
      partner: activePartner,
      title: newTicketTitle,
      createdDate: '16/09/2026 (Hôm nay)',
      priority: 'Trung bình',
      status: 'Đang xử lý',
      slaHours: 'Đang đếm giờ SLA (Mục tiêu < 4h)',
      technician: 'Chờ phân công CSKH'
    };
    setTickets([newT, ...tickets]);
    setNewTicketTitle('');
    setNewTicketNote('');
    setIsAddingTicket(false);
  };

  const filteredTickets = tickets.filter(t => t.partner === activePartner);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-blue-600/30 border border-blue-400/30 rounded-xl text-blue-300">
              <Users2 className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold">Cổng Khách Hàng & Đối Tác Chiến Lược MIG</h2>
                <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded text-xs font-semibold">
                  Tài khoản bảo mật B2B
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Không gian làm việc chuyên biệt: Tra cứu hợp đồng, tiến độ bàn giao, bảo hành thiết bị & tài liệu kỹ thuật chia sẻ.
              </p>
            </div>
          </div>

          {/* Switch Partner Demo Account */}
          <div className="bg-slate-800/90 p-2.5 rounded-xl border border-slate-700 text-xs">
            <label className="block text-slate-400 text-[11px] mb-1 font-medium">
              Đang đăng nhập với tư cách:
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
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('contracts')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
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
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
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
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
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
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${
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
              Nguyên tắc bảo mật: Không xem giá thành BOM chi tiết hoặc dữ liệu của đối tác khác.
            </span>
          </div>

          {myContracts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {myContracts.map((ct) => (
                <div key={ct.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                        {ct.code}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 mt-1.5">{ct.description}</h4>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                      {ct.status === 'completed' ? 'Đã hoàn thành' : 'Đang thực hiện'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl space-y-1">
                    <div>Sản phẩm / Hạng mục: <strong>{ct.itemsSummary}</strong></div>
                    <div>Thời hạn thực hiện: <strong>{ct.period}</strong></div>
                    <div>Pháp nhân ký kết: <strong>{ct.entity}</strong></div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-500 block">Giá trị đã nghiệm thu:</span>
                      <span className="text-sm font-bold text-slate-900 font-mono">
                        {ct.value.toLocaleString('vi-VN')} VNĐ
                      </span>
                    </div>

                    <button
                      onClick={() => alert(`Đang tải bản scan PDF nghiệm thu của hợp đồng ${ct.code}...`)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" /> Tải Biên bản
                    </button>
                  </div>
                </div>
              ))}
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
            <button
              onClick={onOpenSerialTrace}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <QrCode className="w-4 h-4" /> Mở công cụ tra cứu Serial chi tiết
            </button>
          </div>

          {myDevices.length > 0 ? (
            <div className="space-y-3">
              {myDevices.map((dev) => (
                <div key={dev.serialNumber} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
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
                      Vị trí lắp đặt: <span className="text-slate-700">{dev.installationSite}</span> • Hạn bảo hành: <span className="font-semibold text-blue-700">{dev.warrantyExpireDate}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={onOpenSerialTrace}
                      className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-semibold border border-blue-200"
                    >
                      Xem lịch sử 11 công đoạn SX
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab('tickets');
                        setIsAddingTicket(true);
                        setNewTicketTitle(`Yêu cầu bảo dưỡng thiết bị Serial ${dev.serialNumber}`);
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
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-3">
              <p className="text-xs text-slate-500">
                Chưa có thiết bị nào gắn trực tiếp dưới tên {activePartner}. Bạn có thể sử dụng công cụ tra cứu số Serial toàn hệ thống.
              </p>
              <button
                onClick={onOpenSerialTrace}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <QrCode className="w-4 h-4" /> Tra cứu số Serial bất kỳ
              </button>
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
                Yêu cầu Hỗ trợ Kỹ thuật & Cam kết SLA
              </h3>
              <p className="text-xs text-slate-500">Thời gian phản hồi ≤ 02 giờ, giải quyết sự cố ≤ 24 giờ</p>
            </div>

            <button
              onClick={() => setIsAddingTicket(!isAddingTicket)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Tạo Phiếu Hỗ Trợ Mới</span>
            </button>
          </div>

          {/* New Ticket Form */}
          {isAddingTicket && (
            <form onSubmit={handleCreateTicket} className="bg-white p-5 rounded-xl border border-blue-200 shadow-md space-y-3 text-xs">
              <h4 className="font-bold text-slate-900 text-sm">Gửi Yêu Cầu Kỹ Thuật Cho Đội Ngũ MIG CSKH</h4>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tiêu đề yêu cầu / Sự cố</label>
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
                <label className="block font-semibold text-slate-700 mb-1">Mô tả chi tiết & Serial thiết bị (nếu có)</label>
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
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" /> Gửi Yêu Cầu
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
                    <th className="p-3">Nội dung hỗ trợ</th>
                    <th className="p-3">Ngày gửi</th>
                    <th className="p-3">Ưu tiên</th>
                    <th className="p-3">Cam kết SLA</th>
                    <th className="p-3">Kỹ sư phụ trách</th>
                    <th className="p-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTickets.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-blue-700">{t.id}</td>
                      <td className="p-3 font-semibold text-slate-900">{t.title}</td>
                      <td className="p-3 text-slate-500">{t.createdDate}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          t.priority === 'Khẩn cấp'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {t.priority}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600 font-mono text-[11px]">{t.slaHours}</td>
                      <td className="p-3 text-slate-700 font-medium">{t.technician}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          t.status === 'Đã hoàn thành'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}>
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  ))}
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
            <span className="text-xs text-slate-500">Phân quyền theo từng đối tác và thời hạn hiệu lực</span>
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
                onClick={() => alert('Đang tải tài liệu đặc tả giao thức API MIG-Protocols-2026.pdf')}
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
                onClick={() => alert('Đang tải bộ chứng nhận hợp quy QCVN...')}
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
                onClick={() => alert('Đang tải gói bản vẽ kỹ thuật CAD...')}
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
