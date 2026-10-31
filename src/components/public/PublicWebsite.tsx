import React, { useState } from 'react';
import {
  ShieldCheck,
  Cpu,
  Factory,
  Globe,
  Award,
  Layers,
  ArrowRight,
  CheckCircle,
  Building,
  Users,
  Search,
  ChevronRight,
  Download,
  Briefcase,
  FileCheck,
  Phone,
  Mail,
  MapPin,
  ExternalLink,
  QrCode
} from 'lucide-react';
import {
  PRODUCTS_LIST,
  CORE_PLATFORMS,
  CONTRACTS_LIST,
  LEGAL_ENTITIES,
  PERSONNEL_STRUCTURE,
  PRODUCTION_11_STEPS
} from '../../data/migData';
import { ProductItem } from '../../types/mig';

interface PublicWebsiteProps {
  onOpenQuoteModal: (productCode?: string) => void;
  onOpenSerialTrace: () => void;
  onNavigateToAdminSubsystem?: (code: string) => void;
}

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({
  onOpenQuoteModal,
  onOpenSerialTrace,
  onNavigateToAdminSubsystem
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(PRODUCTS_LIST[0]);

  const categories = [
    { id: 'ALL', label: 'Tất cả sản phẩm' },
    { id: 'IoT Giám Sát', label: 'IoT & Giám sát hành trình' },
    { id: 'Chuyên Dụng An Ninh', label: 'Thiết bị An ninh Chuyên dụng' },
    { id: 'Thiết Bị Mạng', label: 'Mạng viễn thông & WiFi 7' },
    { id: 'Trạm Biến Áp', label: 'Lưới điện & Trạm biến áp' },
    { id: 'Gia Công Phụ Trợ', label: 'Gia công nhựa & cơ khí' }
  ];

  const filteredProducts = activeCategory === 'ALL'
    ? PRODUCTS_LIST
    : PRODUCTS_LIST.filter(p => p.category === activeCategory);

  return (
    <div className="bg-slate-50 text-slate-800">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-slate-900 via-slate-850 to-slate-900 text-white pt-16 pb-20 border-b border-slate-800">
        <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#3b82f6_1px,transparent_1px)] [background-size:24px_24px] pointer-events-none" />
        
        <div className="max-w-7xl mx-auto px-4 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 border border-blue-400/30 text-blue-300 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Doanh nghiệp Khoa học & Công nghệ Make in Vietnam</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
                Làm chủ trọn vẹn chuỗi giá trị <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-cyan-300 to-indigo-300">
                  Nghiên Cứu • Thiết Kế • Sản Xuất Điện Tử
                </span>
              </h1>

              <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-2xl">
                Công ty Cổ phần Giải pháp MIG tự chủ từ thiết kế vi mạch, phần cứng, firmware, 
                phần mềm nền tảng, cơ khí khuôn vỏ đến tổ chức sản xuất SMT hàng loạt tại Việt Nam. 
                Cung cấp giải pháp IoT công nghiệp, thiết bị viễn thông và sản phẩm chuyên dụng phục vụ an ninh quốc gia.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  onClick={() => onOpenQuoteModal()}
                  className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-lg shadow-blue-600/30 transition-all flex items-center gap-2 text-sm"
                >
                  <span>Yêu Cầu Báo Giá & Hợp Tác</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  onClick={onOpenSerialTrace}
                  className="px-5 py-3 bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 font-semibold rounded-xl transition-colors flex items-center gap-2 text-sm"
                >
                  <QrCode className="w-4 h-4 text-blue-400" />
                  <span>Truy Xuất Nguồn Gốc Serial</span>
                </button>
              </div>

              {/* Trust Badges */}
              <div className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-400 border-t border-slate-800/80">
                <div className="flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>ISO 9001:2015</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>QCVN 31:2014/BGTVT</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>QCVN 12:2015/BTTTT</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Máy chủ tại Việt Nam</span>
                </div>
              </div>
            </div>

            {/* Quick Hero Dashboard Teaser */}
            <div className="lg:col-span-5">
              <div className="bg-slate-800/90 backdrop-blur-md rounded-2xl border border-slate-700 p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-700 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                    <span className="font-bold text-slate-200">Hệ Sinh Thái Năng Lực MIG</span>
                  </div>
                  <span className="text-slate-400 font-mono">Cập nhật Q3/2026</span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800">
                    <span className="text-slate-400 block text-[11px]">Quy mô nhân sự</span>
                    <span className="text-xl font-black text-white">109</span>
                    <span className="text-[10px] text-blue-400 block mt-0.5">Gần 50 kỹ sư R&D</span>
                  </div>
                  <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800">
                    <span className="text-slate-400 block text-[11px]">Năng lực dây chuyền</span>
                    <span className="text-xl font-black text-white">23 Lines</span>
                    <span className="text-[10px] text-emerald-400 block mt-0.5">Đồng Nai & Sunhouse</span>
                  </div>
                  <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800">
                    <span className="text-slate-400 block text-[11px]">Sản lượng xuất xưởng</span>
                    <span className="text-xl font-black text-white">124.282</span>
                    <span className="text-[10px] text-cyan-400 block mt-0.5">FPY 99.61%</span>
                  </div>
                  <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800">
                    <span className="text-slate-400 block text-[11px]">Vốn điều lệ đăng ký</span>
                    <span className="text-xl font-black text-white">148.8 Tỷ</span>
                    <span className="text-[10px] text-indigo-300 block mt-0.5">Tự chủ 98.48% CSH</span>
                  </div>
                </div>

                {/* Quick Serial Lookup bar inside Hero */}
                <div className="p-3 bg-blue-950/40 rounded-xl border border-blue-800/40 text-xs">
                  <span className="text-blue-300 font-semibold flex items-center gap-1.5 mb-1.5">
                    <Search className="w-3.5 h-3.5 text-blue-400" />
                    Tra cứu nguồn gốc tức thì:
                  </span>
                  <div className="flex gap-1.5">
                    <div className="bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-700 font-mono text-slate-300 text-[11px] flex-1 truncate">
                      MIG-C8I-2025-0892
                    </div>
                    <button
                      onClick={onOpenSerialTrace}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold text-[11px] transition-colors"
                    >
                      Tra cứu
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Core Software Platforms */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
            <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-bold uppercase tracking-wider">
              Nền Tảng Công Nghệ Lõi Độc Quyền
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              03 Nền Tảng Phần Mềm Đã Đăng Ký Bản Quyền Tác Giả
            </h2>
            <p className="text-sm text-slate-600">
              Toàn bộ mã nguồn do MIG tự phát triển, quản lý trên GitLab nội bộ bảo mật tại Việt Nam,
              không phụ thuộc vào dịch vụ đám mây nước ngoài, bảo đảm chủ quyền dữ liệu quốc gia.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {CORE_PLATFORMS.map((platform, idx) => (
              <div
                key={idx}
                className="bg-slate-50 hover:bg-white rounded-2xl p-6 border border-slate-200 hover:border-blue-300 transition-all hover:shadow-lg flex flex-col justify-between group"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800 font-mono">
                      GCN: {platform.certNumber}
                    </span>
                    <span className="text-xs font-semibold text-slate-400">Năm {platform.certYear}</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                    {platform.name}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {platform.desc}
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-200/80">
                  <div className="text-[11px] text-slate-500 font-mono">
                    Vai trò: <strong className="text-slate-700">{platform.role}</strong>
                  </div>
                  <div className="text-[10px] text-blue-700 bg-blue-50 p-2 rounded-lg mt-2 font-mono">
                    {platform.techStack}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Products & Solutions Showcase with Filters */}
      <section className="py-16 bg-slate-50 border-b border-slate-200" id="products-section">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-bold uppercase tracking-wider">
                Danh Mục Thiết Bị Sản Xuất
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
                Sản Phẩm Make In Vietnam & Thiết Bị Chuyên Dụng
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Thiết kế phần cứng, mạch in PCB, nạp firmware bảo mật và sản xuất hàng loạt
              </p>
            </div>

            <button
              onClick={() => onOpenQuoteModal()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            >
              <span>Yêu cầu báo giá toàn danh mục</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-2 mb-8">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                  activeCategory === cat.id
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Product Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => (
              <div
                key={product.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
              >
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-bold text-xs border border-blue-100">
                      {product.code}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      {product.category}
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-slate-900 leading-snug">
                    {product.name}
                  </h4>

                  <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                    {product.description}
                  </p>

                  {/* Standards */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {product.standards.map((std, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded text-[10px] font-semibold"
                      >
                        {std}
                      </span>
                    ))}
                  </div>

                  {/* Technical Specs Preview */}
                  <div className="bg-slate-50 p-2.5 rounded-lg text-[11px] space-y-1 font-mono text-slate-600">
                    {Object.entries(product.specs).slice(0, 3).map(([key, val], idx) => (
                      <div key={idx} className="flex justify-between">
                        <span className="text-slate-500">{key}:</span>
                        <span className="font-semibold text-slate-800 text-right">{val}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-mono text-slate-500">
                    FW: <strong className="text-blue-700">{product.firmwareLatest}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onOpenQuoteModal(product.code)}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors"
                    >
                      Báo giá
                    </button>
                    <button
                      onClick={onOpenSerialTrace}
                      className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-white rounded-lg border border-slate-200 transition-colors"
                      title="Xem dữ liệu truy xuất mẫu cho sản phẩm này"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Manufacturing & 23 Production Lines Overview */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <span className="px-3 py-1 bg-indigo-100 text-indigo-800 rounded-full text-xs font-bold uppercase tracking-wider">
                Năng Lực Sản Xuất Điện Tử Hàng Loạt
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
                23 Dây Chuyền Sản Xuất Huy Động Khép Kín Bắc - Nam
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Hệ sinh thái MIG tổ chức theo hướng chuyên môn hóa từng công đoạn trong chuỗi tạo ra sản phẩm. 
                Hai cơ sở sản xuất lớn gồm Nhà máy Meritronics Sài Gòn (Đồng Nai) và Cơ sở hợp tác Sunhouse Tech (Hà Nội), 
                kết hợp đúc ép nhựa chính xác từ Công ty XNK Hòa An (Bắc Ninh).
              </p>

              <div className="space-y-4">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Factory className="w-4 h-4 text-blue-600" />
                      Nhà máy Meritronics Sài Gòn (Đồng Nai) - 5.400 m²
                    </h4>
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded text-xs font-bold">09 Dây chuyền</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Gồm 03 line SMT, 01 line DIP, 01 line MI và 04 line FA đóng gói hoàn thiện. 
                    Chuyên sản xuất bo mạch linh kiện lớn, đóng gói theo yêu cầu môi trường, phục vụ đơn hàng phía Nam, OEM & xuất khẩu Bắc Mỹ.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-indigo-600" />
                      Cơ sở liên kết Sunhouse Tech (Quốc Oai, Hà Nội)
                    </h4>
                    <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded text-xs font-bold">14 Dây chuyền</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Gồm 10 line SMT, 02 line MI, 02 line FA và 04 line AI. 
                    Chuyên sản xuất bo mạch điện tử linh kiện siêu nhỏ (sản phẩm IoT), phục vụ đơn hàng phía Bắc và quốc tế.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-600" />
                      Phụ trợ Khuôn mẫu & Ép nhựa Hòa An (Thuận Thành, Bắc Ninh)
                    </h4>
                    <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-xs font-bold">Đối tác cơ khí</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Đảm nhiệm gia công, đúc ép chi tiết cơ khí, vỏ hộp nhựa kỹ thuật cao chống cháy, 
                    khuôn mẫu V3 cho các dòng thiết bị định vị và giảm chấn SoftShox V3.
                  </p>
                </div>
              </div>
            </div>

            {/* 11 Steps Card */}
            <div className="lg:col-span-6 bg-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div>
                  <h4 className="text-base font-bold text-white">Quy Trình Sản Xuất Điện Tử Chuẩn 11 Công Đoạn</h4>
                  <p className="text-xs text-slate-400">Kiểm soát chất lượng ngặt nghèo theo tiêu chuẩn IPC-A-610 & ISO 9001</p>
                </div>
                <span className="px-2 py-1 bg-emerald-500/20 text-emerald-400 rounded text-xs font-mono font-bold">
                  FPY: 99.61%
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {PRODUCTION_11_STEPS.map((s) => (
                  <div key={s.step} className="p-2.5 bg-slate-800/70 rounded-lg border border-slate-700/60 flex items-start gap-2">
                    <span className="w-5 h-5 rounded bg-blue-600 text-white font-mono font-bold flex items-center justify-center shrink-0 text-[11px]">
                      {s.step}
                    </span>
                    <div>
                      <div className="font-bold text-slate-200">{s.name}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{s.controlPoint}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 text-center text-xs text-slate-400">
                Tuỳ chọn bổ sung đo kiểm In-Circuit Test (ICT) và kiểm tra xuyên thấu X-Ray phát hiện lỗi ẩn.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Projects & Customer Testimonials */}
      <section className="py-16 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-2">
            <span className="px-3 py-1 bg-cyan-100 text-cyan-800 rounded-full text-xs font-bold uppercase tracking-wider">
              Khách Hàng & Dự Án Tiêu Biểu
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Được Tin Tưởng Bởi Các Doanh Nghiệp Lớn & Đối Tác Quốc Tế
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Triển khai hơn 100 dự án trong nước và quốc tế, xây dựng mạng lưới trên 30 đối tác công nghệ
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {CONTRACTS_LIST.slice(0, 4).map((contract) => (
              <div key={contract.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    Nghiệm thu thành công
                  </span>
                  <span className="text-slate-400 text-xs font-mono">{contract.period.split(' - ')[0]}</span>
                </div>
                <h4 className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                  {contract.partnerName}
                </h4>
                <p className="text-xs text-slate-600 line-clamp-2">
                  {contract.description}
                </p>
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500 block">Giá trị hợp đồng nghiệm thu:</span>
                  <span className="text-sm font-bold text-blue-700 font-mono">
                    {contract.value.toLocaleString('vi-VN')} VNĐ
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* International and domestic partners logo badges */}
          <div className="mt-12 p-6 bg-white rounded-2xl border border-slate-200 text-center">
            <div className="text-xs font-semibold uppercase text-slate-500 tracking-wider mb-4">
              Mạng lưới đối tác & Khách hàng trọng điểm
            </div>
            <div className="flex flex-wrap items-center justify-center gap-6 text-sm font-bold text-slate-700">
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">Cục CSGT (Bộ Công an)</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">Lực lượng PCCC & CNCH</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">Tập đoàn VNPT</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">SAFETRUST INC (Hoa Kỳ)</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">SAVIOR BRAIN INC (Hoa Kỳ)</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">MVINIX CORPORATION</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">Năng Lượng AVIC</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">Công nghệ Sao Mộc</span>
              <span className="px-3 py-1.5 bg-slate-100 rounded-lg">EGT Việt Nam</span>
            </div>
          </div>
        </div>
      </section>

      {/* Leadership & Organization Showcase */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-full text-xs font-bold uppercase tracking-wider">
              Đội Ngũ Lãnh Đạo & Chuyên Gia
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Con Người Là Nền Tảng Cốt Lõi
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Quy tụ các tiến sĩ, thạc sĩ, kỹ sư đầu ngành điện tử viễn thông và khoa học công nghệ
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-3">
              <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg">
                HTM
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">Ông Hà Trần Minh</h4>
                <p className="text-xs font-semibold text-blue-700">Chủ tịch Hội đồng Quản trị</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tiến sĩ Kinh tế, Kỹ sư chuyên ngành Điện tử - Viễn thông. Định hướng chiến lược phát triển công nghệ lõi và chuỗi giá trị Make in Vietnam.
              </p>
            </div>

            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-3">
              <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-lg">
                STT
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">Ông Sử Từ Tân</h4>
                <p className="text-xs font-semibold text-indigo-700">Tổng Giám đốc (Đại diện pháp luật)</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Thạc sĩ chuyên ngành Khoa học công nghệ. Điều hành toàn diện hoạt động nghiên cứu phát triển, mở rộng sản xuất và hợp tác quốc tế.
              </p>
            </div>

            <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-lg">
                NQH
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">Ông Nguyễn Quang Huy</h4>
                <p className="text-xs font-semibold text-emerald-700">Thành viên Ban Lãnh đạo / Tài chính</p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Thạc sĩ Tài chính - Ngân hàng. Quản trị cơ cấu vốn tự chủ 98.48%, hoạch định chiến lược đầu tư cơ sở hạ tầng công nghệ cao.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Recruitment & Careers Banner */}
      <section className="py-14 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <span className="px-3 py-1 bg-white/10 rounded-full text-xs font-semibold text-blue-200">
              Tuyển Dụng Nhân Tài R&D 2026
            </span>
            <h3 className="text-2xl font-bold">Gia Nhập Đội Ngũ Kỹ Sư Công Nghệ MIG</h3>
            <p className="text-xs sm:text-sm text-slate-300">
              MIG đang tìm kiếm Kỹ sư Thiết kế Phần cứng (Hardware/PCB), Kỹ sư Firmware nhúng (C/C++), Kỹ sư AI Edge, và Kỹ sư Thiết kế Cơ khí 3D.
            </p>
          </div>
          <button
            onClick={() => onNavigateToAdminSubsystem ? onNavigateToAdminSubsystem('02_CMS') : onOpenQuoteModal()}
            className="px-6 py-3 bg-white hover:bg-slate-100 text-slate-900 font-bold rounded-xl text-xs sm:text-sm transition-colors shadow-md"
          >
            Ứng Tuyển Ngay
          </button>
        </div>
      </section>

      {/* Public Footer */}
      <footer className="bg-slate-950 text-slate-400 text-xs py-12 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="font-black text-lg text-white">CÔNG TY CỔ PHẦN GIẢI PHÁP MIG</span>
            </div>
            <p className="text-slate-500 leading-relaxed text-[11px]">
              Doanh nghiệp Khoa học & Công nghệ làm chủ trọn chuỗi nghiên cứu, thiết kế phần cứng vi mạch, 
              firmware, phần mềm nền tảng và sản xuất điện tử tại Việt Nam.
            </p>
            <div className="text-slate-400 font-mono text-[11px]">
              Mã số thuế: 0109685908
            </div>
          </div>

          <div className="space-y-2">
            <h5 className="font-bold text-white uppercase tracking-wider text-xs">Trụ sở & Cơ sở</h5>
            <div className="flex items-start gap-2 text-[11px]">
              <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
              <span>Trụ sở chính: BT2-15 Khu đô thị mới Trung Văn, Phường Đại Mỗ, TP Hà Nội</span>
            </div>
            <div className="flex items-start gap-2 text-[11px]">
              <Factory className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>Nhà máy Đồng Nai: Ấp Thanh Hóa, Xã Hố Nai, Trảng Bom, Đồng Nai (5.400 m²)</span>
            </div>
          </div>

          <div className="space-y-2">
            <h5 className="font-bold text-white uppercase tracking-wider text-xs">Liên hệ & Hỗ trợ</h5>
            <div className="flex items-center gap-2 text-[11px]">
              <Phone className="w-3.5 h-3.5 text-blue-400" />
              <span>0913 222 303</span>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <Mail className="w-3.5 h-3.5 text-blue-400" />
              <span>sututan@mig.com.vn</span>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <Globe className="w-3.5 h-3.5 text-blue-400" />
              <span>www.mig.com.vn</span>
            </div>
          </div>

          <div className="space-y-3">
            <h5 className="font-bold text-white uppercase tracking-wider text-xs">Cổng Dịch Vụ</h5>
            <div className="space-y-1.5">
              <button
                onClick={onOpenSerialTrace}
                className="block text-blue-400 hover:underline text-[11px]"
              >
                Tra cứu bảo hành theo Serial
              </button>
              <button
                onClick={() => onOpenQuoteModal()}
                className="block text-blue-400 hover:underline text-[11px]"
              >
                Gửi yêu cầu báo giá doanh nghiệp
              </button>
              <span className="block text-slate-500 text-[11px]">
                Phiên bản đề xuất 1.0 • 16 tháng 9 năm 2026
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
