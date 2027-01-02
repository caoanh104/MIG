import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Users2,
  FileText,
  ShieldCheck,
  Wrench,
  Download,
  Info,
  Layers,
  FileCheck,
  PenTool,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { db } from '../../lib/firebase';
import { ERPContract, ERPWarrantyTicket } from '../../types/erp';
import { printContractA4 } from '../../utils/wordExportUtils';
import { openSupportDesk } from '../../support/routeContext';
import { PortalOrderProgress } from './PortalOrderProgress';
import { getCompanyProfile } from '../../config/company';
import {
  contractStatusLabel,
  portalContractValueText,
  isUrgentPriority,
  portalDevices,
  ticketPriorityLabel,
  ticketStatusLabel,
  traceSerialFor
} from '../../utils/portalView';

// Cổng chưa có kho tệp cho khách tải. Nói thật để khách không chờ một tệp không bao giờ tới.
const DOC_NOT_READY_TEXT =
  'Tài liệu này chưa tải trực tiếp được từ cổng. Vui lòng bấm Góp ý hoặc liên hệ bộ phận Kinh doanh MIG để nhận tệp.';

interface PartnerPortalProps {
  onOpenSerialTrace: (serial?: string) => void;
  portalType?: 'customer' | 'partner';
  /** Mở hộp đăng nhập khi khách chưa đăng nhập mà vào cổng. */
  onOpenLogin?: () => void;
}

export const PartnerPortal: React.FC<PartnerPortalProps> = ({
  onOpenSerialTrace,
  portalType = 'customer',
  onOpenLogin,
}) => {
  const {
    currentUser,
    openOnlineSigning,
  } = useERP();
  const [scopedContracts, setScopedContracts] = useState<ERPContract[]>([]);
  const [scopedTickets, setScopedTickets] = useState<ERPWarrantyTicket[]>([]);
  const [portalError, setPortalError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'contracts' | 'devices' | 'tickets' | 'shared_docs'>('contracts');
  const [portalNotice, setPortalNotice] = useState<string | null>(null);

  const notify = (msg: string) => {
    setPortalNotice(msg);
    setTimeout(() => setPortalNotice(null), 4000);
  };

  const loginEmail = (currentUser?.email || '').trim().toLowerCase();
  const signedIn = !!currentUser;

  useEffect(() => {
    if (!loginEmail) {
      setScopedContracts([]);
      setScopedTickets([]);
      return;
    }
    const contractQuery = query(
      collection(db, 'erp_contracts'),
      where('viewerEmails', 'array-contains', loginEmail),
      limit(50)
    );
    const ticketQuery = query(
      collection(db, 'erp_warranty_tickets'),
      where('viewerEmails', 'array-contains', loginEmail),
      limit(50)
    );
    const unsubContracts = onSnapshot(
      contractQuery,
      (snapshot) => {
        setPortalError(null);
        setScopedContracts(snapshot.docs.map((entry) => entry.data() as ERPContract));
      },
      () => setPortalError('Không đọc được hợp đồng của email này.')
    );
    const unsubTickets = onSnapshot(
      ticketQuery,
      (snapshot) => {
        setScopedTickets(snapshot.docs.map((entry) => entry.data() as ERPWarrantyTicket));
      },
      () => setPortalError('Không đọc được phiếu bảo hành của email này.')
    );
    return () => {
      unsubContracts();
      unsubTickets();
    };
  }, [loginEmail]);

  const myContracts = scopedContracts;
  const portalLabel = myContracts[0]?.partnerName || loginEmail;
  // Hợp đồng cũ có thể thiếu danh sách nghiệm thu hoặc hạng mục: đọc an toàn để cổng không vỡ.
  const myDevices = portalDevices(myContracts);
  const filteredTickets = scopedTickets;

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {portalError && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          {portalError} Nếu anh/chị đã có hợp đồng với MIG mà chưa thấy ở đây, vui lòng liên hệ bộ phận Kinh doanh MIG để được gắn email vào hồ sơ.
        </div>
      )}
      {portalNotice && (
        <div role="status" className="p-4 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-2 shadow-lg">
          <Info className="w-4 h-4 text-sky-300 shrink-0" />
          <span>{portalNotice}</span>
        </div>
      )}
      {!currentUser && (
        <div className="p-5 rounded-2xl bg-white border border-blue-200 shadow-sm flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-slate-700 max-w-2xl">
            Anh/chị cần đăng nhập bằng email đã đăng ký với MIG để xem hợp đồng, thiết bị đã bàn giao và phiếu bảo hành của mình.
          </p>
          {onOpenLogin && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              Đăng nhập
            </button>
          )}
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

          <button
            type="button"
            onClick={() => (currentUser ? openSupportDesk('compose') : onOpenLogin?.())}
            className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-900"
          >
            Góp ý
          </button>
          <div className="bg-slate-800/90 p-2.5 rounded-xl border border-slate-700 text-xs max-w-sm">
            <div className="text-slate-400 text-[11px] mb-1 font-medium">Hồ sơ gắn với email đăng nhập</div>
            <div className="font-bold text-white">
              {!currentUser
                ? 'Chưa đăng nhập'
                : portalLabel || loginEmail || 'Email chưa được gắn với khách hàng'}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs: chỉ khi đã đăng nhập. Chưa đăng nhập mà hiện "chưa có hợp đồng" là nói sai. */}
      {signedIn && (
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab('contracts')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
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
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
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
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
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
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'shared_docs'
              ? 'border-blue-600 text-blue-600 bg-white'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Download className="w-4 h-4" />
          <span>Tài Liệu & Bản Vẽ Kỹ Thuật Cho Phép</span>
        </button>
      </div>

      )}

      {/* Tab 1: Contracts */}
      {signedIn && activeTab === 'contracts' && (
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
                const fullErpContract = ct;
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
                        {contractStatusLabel(ct.status)}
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
                        Pháp nhân ký kết: <strong>{getCompanyProfile(ct.entity).name}</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-500 block">Giá trị hợp đồng:</span>
                        <span className="text-sm font-bold text-slate-900 font-mono">
                          {portalContractValueText(ct as { value?: unknown; totalValue?: unknown })}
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
                              <PenTool className="w-3.5 h-3.5" /> Xem bản ký số
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <PortalOrderProgress contract={ct} />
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
      {signedIn && activeTab === 'devices' && (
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
                  key={dev.key}
                  className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {dev.serialNumber || 'Chưa ghi số serial'}
                      </span>
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-xs font-semibold">
                        Bảo hành: Đang hiệu lực
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-800">{dev.productName}</div>
                    <div className="text-xs text-slate-500">
                      Vị trí lắp đặt: <span className="text-slate-700">{dev.installationSite}</span> • Hạn bảo hành:{' '}
                      <span className="font-semibold text-blue-700">{dev.warrantyExpireDate}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Không có số serial thì không mở màn hình truy xuất: màn hình đó sẽ hiện một thiết bị mẫu. */}
                    {traceSerialFor(dev.serialNumber) && (
                      <button
                        onClick={() => onOpenSerialTrace(traceSerialFor(dev.serialNumber))}
                        className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-semibold"
                      >
                        Truy xuất nguồn gốc
                      </button>
                    )}
                    <span className="px-3 py-1.5 bg-slate-100 text-slate-500 rounded-lg text-xs font-semibold">
                      Chỉ xem
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-2">
              <p className="text-xs text-slate-500">
                Chưa có thiết bị đã bàn giao trên hợp đồng của tài khoản này.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Tickets & SLA */}
      {signedIn && activeTab === 'tickets' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Yêu cầu hỗ trợ kỹ thuật và cam kết thời gian xử lý
              </h3>
              <p className="text-xs text-slate-500">
                Thời gian phản hồi ≤ 02 giờ, giải quyết sự cố ≤ 24 giờ
              </p>
            </div>

            <span className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-xs font-semibold">
              Cổng chỉ xem — không tạo phiếu từ đây
            </span>
          </div>

          {/* Tickets List */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-semibold uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Mã phiếu</th>
                    <th className="p-3">Số serial thiết bị</th>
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
                            isUrgentPriority(t.priority)
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {ticketPriorityLabel(t.priority)}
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
                          {ticketStatusLabel(t)}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredTickets.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-500">
                        Chưa có phiếu yêu cầu hỗ trợ kỹ thuật nào cho tài khoản này.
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
      {signedIn && activeTab === 'shared_docs' && (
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
                onClick={() => notify(DOC_NOT_READY_TEXT)}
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
                onClick={() => notify(DOC_NOT_READY_TEXT)}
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
                onClick={() => notify(DOC_NOT_READY_TEXT)}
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
