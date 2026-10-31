import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Cpu,
  Factory,
  Globe,
  Layers,
  CheckCircle,
  Phone,
  Mail,
  MapPin,
  Zap,
  Award,
  Radio,
  Sparkles
} from 'lucide-react';
import {
  PRODUCTS_LIST,
  CORE_PLATFORMS,
  CONTRACTS_LIST,
  PRODUCTION_11_STEPS
} from '../../data/migData';

interface PublicWebsiteProps {
  onOpenQuoteModal?: (productCode?: string) => void;
  onOpenQuoteRequest?: () => void;
  onOpenSerialTrace?: () => void;
  onExploreInternal?: () => void;
  onSelectSubsystem?: (code: any) => void;
  onNavigateToAdminSubsystem?: (code: string) => void;
}

const RUNNING_TICKER_ITEMS = [
  'DOANH NGHIỆP KHOA HỌC & CÔNG NGHỆ MAKE IN VIETNAM',
  'TỰ CHỦ 100% THIẾT KẾ VI MẠCH • PCB • FIRMWARE • NỀN TẢNG AIoT',
  '23 DÂY CHUYỀN SẢN XUẤT SMT CÔNG NGHỆ CAO BẮC - NAM (FPY 99.61%)',
  'CHỨNG NHẬN QUỐC TẾ ISO 9001:2015 • IPC-A-610 • QCVN 31:2014/BGTVT & QCVN 12:2015/BTTTT',
  'ĐỐI TÁC CHIẾN LƯỢC BẮC MỸ, CHÂU ÂU & CÁC TẬP ĐOÀN CÔNG NGHỆ HÀNG ĐẦU',
  'HỆ THỐNG MÁY CHỦ BẢO MẬT ĐẶT TẠI VIỆT NAM — ĐẢM BẢO CHỦ QUYỀN DỮ LIỆU QUỐC GIA'
];

const FLASH_HIGHLIGHT_LINES = [
  {
    badge: 'CÔNG NGHỆ LÕI ĐỘC QUYỀN',
    text: 'Tự chủ thiết kế phần cứng vi mạch, mạch in PCB đa lớp & Firmware bảo mật nhúng',
    accent: 'from-blue-600 via-cyan-500 to-indigo-600'
  },
  {
    badge: 'NĂNG LỰC SẢN XUẤT QUY MÔ LỚN',
    text: '23 dây chuyền SMT tự động hóa khép kín Bắc - Nam • Tỷ lệ đạt chuẩn FPY 99.61%',
    accent: 'from-emerald-600 via-teal-500 to-cyan-600'
  },
  {
    badge: 'NỀN TẢNG PHẦN MỀM BẢN QUYỀN',
    text: '03 nền tảng IoT/AIoT & GIS đã đăng ký bản quyền tác giả, vận hành độc lập tại Việt Nam',
    accent: 'from-indigo-600 via-blue-600 to-sky-500'
  },
  {
    badge: 'TIÊU CHUẨN QUỐC PHÒNG & QUỐC TẾ',
    text: 'Cung cấp thiết bị chuyên dụng an ninh quốc gia & xuất khẩu sang thị trường Hoa Kỳ',
    accent: 'from-amber-600 via-orange-500 to-red-600'
  }
];

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({ onOpenQuoteModal }) => {
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [activeHighlightIndex, setActiveHighlightIndex] = useState<number>(0);
  const [spotlightPos, setSpotlightPos] = useState<{ x: number; y: number }>({ x: 50, y: 35 });

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveHighlightIndex((prev) => (prev + 1) % FLASH_HIGHLIGHT_LINES.length);
    }, 3600);
    return () => clearInterval(timer);
  }, []);

  const categories = [
    { id: 'ALL', label: 'Tất cả sản phẩm' },
    { id: 'IoT Giám Sát', label: 'IoT & Giám sát hành trình' },
    { id: 'Chuyên Dụng An Ninh', label: 'Thiết bị An ninh Chuyên dụng' },
    { id: 'Thiết Bị Mạng', label: 'Mạng viễn thông & WiFi 7' },
    { id: 'Trạm Biến Áp', label: 'Lưới điện & Trạm biến áp' },
    { id: 'Gia Công Phụ Trợ', label: 'Gia công nhựa & cơ khí' }
  ];

  const filteredProducts =
    activeCategory === 'ALL'
      ? PRODUCTS_LIST
      : PRODUCTS_LIST.filter((p) => p.category === activeCategory);

  const currentHighlight = FLASH_HIGHLIGHT_LINES[activeHighlightIndex];

  return (
    <div className="bg-slate-50 text-slate-900 selection:bg-blue-600 selection:text-white">
      {/* 1. TOP RUNNING MARQUEE TICKER (Dòng chữ chạy nổi bật trên nền sáng hiện đại) */}
      <div className="relative overflow-hidden bg-gradient-to-r from-blue-700 via-indigo-700 to-cyan-700 text-white py-2.5 border-b border-blue-400/30 shadow-md">
        {/* Flash Beam across ticker */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="w-1/4 h-full bg-gradient-to-r from-transparent via-white/30 to-transparent animate-flash-beam-fast" />
        </div>
        <div className="animate-marquee flex items-center gap-10 text-xs font-extrabold tracking-wide uppercase">
          {[...RUNNING_TICKER_ITEMS, ...RUNNING_TICKER_ITEMS].map((item, idx) => (
            <div key={idx} className="flex items-center gap-3 whitespace-nowrap">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-amber-400 text-slate-950 font-black shadow-xs">
                <Zap className="w-3 h-3" />
              </span>
              <span className="bg-white/15 backdrop-blur-xs px-3 py-1 rounded-lg border border-white/20 text-white shadow-xs">
                {item}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. BRIGHT FLASH-ILLUMINATED HERO SECTION */}
      <section
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
          const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
          setSpotlightPos({ x, y });
        }}
        className="relative overflow-hidden bg-gradient-to-br from-white via-sky-50/90 to-indigo-50/80 pt-14 pb-20 border-b border-blue-100"
      >
        {/* Interactive Flash Spotlight Following Mouse + Ambient Light Orbs */}
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(750px circle at ${spotlightPos.x}% ${spotlightPos.y}%, rgba(56, 189, 248, 0.22), rgba(59, 130, 246, 0.08) 45%, transparent 80%)`
          }}
        />
        <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-cyan-300/30 blur-3xl animate-spotlight-pulse" />
        <div className="pointer-events-none absolute top-10 right-0 w-[30rem] h-[30rem] rounded-full bg-blue-400/20 blur-3xl animate-spotlight-pulse" />

        {/* Sweeping Flash Light Beam Across Entire Hero */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="w-1/3 h-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-flash-beam" />
        </div>

        {/* Subtle Architectural Grid */}
        <div className="absolute inset-0 opacity-35 bg-[radial-gradient(#3b82f6_1px,transparent_1px)] [background-size:28px_28px] pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Column: High-Contrast Modern Typography & Animated Running Highlight Box */}
            <div className="lg:col-span-7 space-y-6">
              {/* Luminous Kicker */}
              <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-extrabold shadow-lg shadow-blue-500/25 relative overflow-hidden">
                <span className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-flash-beam-fast" />
                <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0 relative z-10" />
                <span className="uppercase tracking-wider relative z-10">
                  Doanh nghiệp Khoa học & Công nghệ Make in Vietnam
                </span>
              </div>

              {/* Main Headline with Flash Shimmer & Tailored Text Backdrops */}
              <div className="space-y-3">
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-slate-950 leading-[1.15]">
                  Làm chủ trọn vẹn chuỗi giá trị
                </h1>
                <div className="inline-block relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 px-5 py-3.5 shadow-xl shadow-blue-900/15 border border-blue-400/30">
                  <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-cyan-300/25 to-transparent animate-flash-beam-fast" />
                  <span className="text-2xl sm:text-3xl lg:text-4xl font-black bg-gradient-to-r from-cyan-300 via-white to-amber-300 bg-clip-text text-transparent animate-text-shimmer relative z-10">
                    Nghiên Cứu • Thiết Kế • Sản Xuất Điện Tử
                  </span>
                </div>
              </div>

              {/* Dynamic Running / Cycling Highlight Banner (Chữ chạy xuất hiện nhấn mạnh từng trọng tâm) */}
              <div className="relative overflow-hidden rounded-2xl bg-white/95 backdrop-blur-md border-2 border-blue-200/90 p-4 shadow-xl shadow-blue-500/10">
                <div className="pointer-events-none absolute inset-0 w-1/3 bg-gradient-to-r from-transparent via-sky-200/50 to-transparent animate-flash-beam-fast" />
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-gradient-to-r ${currentHighlight.accent} text-white text-[11px] font-black uppercase tracking-wider shadow-xs`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                    {currentHighlight.badge}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {FLASH_HIGHLIGHT_LINES.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveHighlightIndex(idx)}
                        aria-label={`Chọn điểm nhấn ${idx + 1}`}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          activeHighlightIndex === idx
                            ? 'w-7 bg-blue-600'
                            : 'w-2 bg-slate-300 hover:bg-blue-400'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <p
                  key={activeHighlightIndex}
                  className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug animate-in fade-in slide-in-from-bottom-2 duration-500"
                >
                  {currentHighlight.text}
                </p>
              </div>

              {/* Clear High-Contrast Description Box */}
              <p className="text-slate-700 text-sm sm:text-base leading-relaxed font-medium bg-white/80 backdrop-blur-xs p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                <strong className="text-blue-800 font-extrabold">Công ty Cổ phần Giải pháp MIG</strong> tự chủ toàn diện từ thiết kế vi mạch, phần cứng, firmware, phần mềm nền tảng, cơ khí khuôn vỏ đến tổ chức sản xuất SMT hàng loạt tại Việt Nam. Cung cấp giải pháp IoT công nghiệp, thiết bị viễn thông và sản phẩm chuyên dụng phục vụ an ninh quốc gia.
              </p>

              {/* Trust Standards on Clean Modern Plates */}
              <div className="pt-2 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-bold">
                <div className="flex items-center gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-blue-100 shadow-xs text-slate-800">
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>ISO 9001:2015</span>
                </div>
                <div className="flex items-center gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-blue-100 shadow-xs text-slate-800">
                  <CheckCircle className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>QCVN 31:2014</span>
                </div>
                <div className="flex items-center gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-blue-100 shadow-xs text-slate-800">
                  <CheckCircle className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>QCVN 12:2015</span>
                </div>
                <div className="flex items-center gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-blue-100 shadow-xs text-slate-800">
                  <CheckCircle className="w-4 h-4 text-cyan-600 shrink-0" />
                  <span>Server Việt Nam</span>
                </div>
              </div>

              {onOpenQuoteModal && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenQuoteModal()}
                    className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-blue-500/25 flex items-center gap-2 transition-all cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>Đăng Ký Tư Vấn Kỹ Thuật & Đặt Hàng R&D / SMT</span>
                  </button>
                </div>
              )}
            </div>

            {/* Right Column: Luminous Flash-Illuminated Capacity Showcase */}
            <div className="lg:col-span-5">
              <div className="relative overflow-hidden bg-white/95 backdrop-blur-xl rounded-3xl border-2 border-blue-200/80 p-6 shadow-[0_20px_60px_rgba(37,99,235,0.14)] space-y-5">
                {/* Flash Beam across card */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  <div className="w-1/2 h-full bg-gradient-to-r from-transparent via-sky-100/70 to-transparent animate-flash-beam" />
                </div>

                <div className="flex items-center justify-between pb-3.5 border-b border-slate-200 relative z-10">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-emerald-500 animate-ping" />
                    <span className="font-black text-sm text-slate-900 uppercase tracking-wide">
                      Hệ Sinh Thái Năng Lực MIG
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-mono text-xs font-extrabold border border-blue-200">
                    Make in Vietnam
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5 text-xs relative z-10">
                  <div className="p-4 bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-2xl shadow-md shadow-blue-600/20 relative overflow-hidden">
                    <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-flash-beam-fast" />
                    <span className="text-blue-100 block text-[11px] font-semibold">Quy mô nhân sự</span>
                    <span className="text-2xl font-black text-white mt-0.5 block">109</span>
                    <span className="text-[11px] text-amber-300 font-bold block mt-1">
                      Gần 50 kỹ sư R&D
                    </span>
                  </div>

                  <div className="p-4 bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl shadow-md shadow-emerald-600/20 relative overflow-hidden">
                    <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-flash-beam-fast" />
                    <span className="text-emerald-100 block text-[11px] font-semibold">Năng lực dây chuyền</span>
                    <span className="text-2xl font-black text-white mt-0.5 block">23 Lines</span>
                    <span className="text-[11px] text-amber-200 font-bold block mt-1">
                      Đồng Nai & Sunhouse
                    </span>
                  </div>

                  <div className="p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 shadow-md relative overflow-hidden">
                    <span className="text-slate-300 block text-[11px] font-semibold">Sản lượng xuất xưởng</span>
                    <span className="text-2xl font-black text-cyan-300 mt-0.5 block">124.282</span>
                    <span className="text-[11px] text-emerald-400 font-bold block mt-1">
                      Tỷ lệ FPY 99.61%
                    </span>
                  </div>

                  <div className="p-4 bg-slate-900 text-white rounded-2xl border border-slate-800 shadow-md relative overflow-hidden">
                    <span className="text-slate-300 block text-[11px] font-semibold">Vốn điều lệ đăng ký</span>
                    <span className="text-2xl font-black text-amber-300 mt-0.5 block">148.8 Tỷ</span>
                    <span className="text-[11px] text-sky-300 font-bold block mt-1">
                      Tự chủ 98.48% CSH
                    </span>
                  </div>
                </div>

                {/* Highlight Banner inside card */}
                <div className="p-3.5 bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 rounded-2xl border border-blue-200 text-xs relative z-10 flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-blue-600 text-white shrink-0">
                    <Radio className="w-4 h-4" />
                  </div>
                  <div className="text-slate-800 font-semibold leading-snug">
                    Làm chủ toàn trình từ <strong className="text-blue-700">Thiết kế R&D</strong> đến <strong className="text-indigo-700">Sản xuất SMT 11 công đoạn</strong>.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. THREE CORE SOFTWARE PLATFORMS (Sáng sủa, nền chữ tương phản cao) */}
      <section className="py-16 bg-white border-b border-slate-200 relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 relative z-10">
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-sm">
              <Award className="w-4 h-4 text-amber-300" />
              <span>Nền Tảng Công Nghệ Lõi Độc Quyền</span>
            </div>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-950">
              03 Nền Tảng Phần Mềm Đã Đăng Ký Bản Quyền Tác Giả
            </h2>
            <p className="text-sm text-slate-600 font-medium">
              Toàn bộ mã nguồn do MIG tự phát triển, quản lý trên GitLab nội bộ bảo mật tại Việt Nam,
              không phụ thuộc vào dịch vụ đám mây nước ngoài, bảo đảm chủ quyền dữ liệu quốc gia.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {CORE_PLATFORMS.map((platform, idx) => (
              <div
                key={idx}
                className="relative overflow-hidden bg-gradient-to-b from-white to-sky-50/60 hover:to-blue-50/80 rounded-2xl p-6 border-2 border-slate-200 hover:border-blue-400 transition-all shadow-sm hover:shadow-xl flex flex-col justify-between group"
              >
                <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent opacity-0 group-hover:opacity-100 animate-flash-beam-fast" />
                <div className="space-y-3 relative z-10">
                  <div className="flex items-center justify-between">
                    <span className="px-3 py-1 rounded-lg text-xs font-extrabold bg-blue-600 text-white font-mono shadow-xs">
                      GCN: {platform.certNumber}
                    </span>
                    <span className="text-xs font-bold text-slate-500">Năm {platform.certYear}</span>
                  </div>
                  <h3 className="text-lg font-black text-slate-950 group-hover:text-blue-700 transition-colors">
                    {platform.name}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                    {platform.desc}
                  </p>
                </div>

                <div className="pt-4 mt-5 border-t border-slate-200/90 relative z-10">
                  <div className="text-xs text-slate-700 font-medium">
                    Vai trò: <strong className="text-slate-950 font-extrabold">{platform.role}</strong>
                  </div>
                  <div className="text-[11px] font-bold text-white bg-gradient-to-r from-slate-900 to-blue-950 p-2.5 rounded-xl mt-2.5 font-mono shadow-xs">
                    {platform.techStack}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. PRODUCTS & SOLUTIONS SHOWCASE (Nền sáng, thẻ sản phẩm rõ nét) */}
      <section className="py-16 bg-gradient-to-b from-sky-50/60 via-white to-slate-50 border-b border-slate-200" id="products-section">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <span className="inline-block px-3.5 py-1 bg-emerald-600 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-xs">
                Danh Mục Thiết Bị Sản Xuất
              </span>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-950 mt-2.5">
                Sản Phẩm Make In Vietnam & Thiết Bị Chuyên Dụng
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 font-medium mt-1">
                Thiết kế phần cứng, mạch in PCB, nạp firmware bảo mật và sản xuất hàng loạt
              </p>
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex flex-wrap gap-2 mb-8">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  activeCategory === cat.id
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/25'
                    : 'bg-white hover:bg-blue-50 text-slate-700 border border-slate-200'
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
                className="relative overflow-hidden bg-white rounded-2xl border-2 border-slate-200/90 hover:border-blue-400 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between group"
              >
                <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-sky-100/60 to-transparent opacity-0 group-hover:opacity-100 animate-flash-beam-fast" />
                <div className="p-6 space-y-3.5 relative z-10">
                  <div className="flex items-center justify-between">
                    <span className="px-3 py-1 rounded-lg bg-slate-900 text-amber-300 font-mono font-extrabold text-xs shadow-xs">
                      {product.code}
                    </span>
                    <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                      {product.category}
                    </span>
                  </div>

                  <h4 className="text-base font-black text-slate-950 leading-snug group-hover:text-blue-700 transition-colors">
                    {product.name}
                  </h4>

                  <p className="text-xs text-slate-700 line-clamp-3 leading-relaxed font-medium">
                    {product.description}
                  </p>

                  {/* Standards */}
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] font-bold text-emerald-800">
                    {product.standards.map((std, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-0.5 bg-emerald-50 border border-emerald-200 rounded-md"
                      >
                        {std}
                      </span>
                    ))}
                  </div>

                  {/* Technical Specs Preview */}
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 text-[11px] space-y-1.5 font-mono text-slate-700">
                    {Object.entries(product.specs)
                      .slice(0, 3)
                      .map(([key, val], idx) => (
                        <div key={idx} className="flex justify-between gap-2">
                          <span className="text-slate-500 font-semibold">{key}:</span>
                          <span className="font-bold text-slate-950 text-right">{val}</span>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="px-6 py-3.5 bg-gradient-to-r from-slate-50 to-blue-50/60 border-t border-slate-200 flex items-center justify-between relative z-10">
                  <span className="text-xs font-mono text-slate-700 font-semibold">
                    FW: <strong className="text-blue-700 font-extrabold">{product.firmwareLatest}</strong>
                  </span>
                  <span className="text-xs font-extrabold text-emerald-700">
                    Make in Vietnam
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. MANUFACTURING & 23 PRODUCTION LINES */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <span className="inline-block px-3.5 py-1 bg-indigo-600 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-xs">
                Năng Lực Sản Xuất Điện Tử Hàng Loạt
              </span>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-950 leading-tight">
                23 Dây Chuyền Sản Xuất Huy Động Khép Kín Bắc - Nam
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed font-medium">
                Hệ sinh thái MIG tổ chức theo hướng chuyên môn hóa từng công đoạn trong chuỗi tạo ra sản phẩm.
                Hai cơ sở sản xuất lớn gồm Nhà máy Meritronics Sài Gòn (Đồng Nai) và Cơ sở hợp tác Sunhouse Tech (Hà Nội),
                kết hợp đúc ép nhựa chính xác từ Công ty XNK Hòa An (Bắc Ninh).
              </p>

              <div className="space-y-4">
                <div className="p-5 bg-gradient-to-r from-blue-50/80 to-white rounded-2xl border-2 border-blue-100 shadow-xs">
                  <div className="flex items-center justify-between mb-1.5">
                    <h4 className="text-sm font-black text-slate-950 flex items-center gap-2">
                      <Factory className="w-4 h-4 text-blue-600" />
                      Nhà máy Meritronics Sài Gòn (Đồng Nai) - 5.400 m²
                    </h4>
                    <span className="px-2.5 py-1 bg-blue-600 text-white rounded-lg text-xs font-extrabold">
                      09 Dây chuyền
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">
                    Gồm 03 line SMT, 01 line DIP, 01 line MI và 04 line FA đóng gói hoàn thiện.
                    Chuyên sản xuất bo mạch linh kiện lớn, đóng gói theo yêu cầu môi trường, phục vụ đơn hàng phía Nam, OEM & xuất khẩu Bắc Mỹ.
                  </p>
                </div>

                <div className="p-5 bg-gradient-to-r from-indigo-50/80 to-white rounded-2xl border-2 border-indigo-100 shadow-xs">
                  <div className="flex items-center justify-between mb-1.5">
                    <h4 className="text-sm font-black text-slate-950 flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-indigo-600" />
                      Cơ sở liên kết Sunhouse Tech (Quốc Oai, Hà Nội)
                    </h4>
                    <span className="px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-xs font-extrabold">
                      14 Dây chuyền
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">
                    Gồm 10 line SMT, 02 line MI, 02 line FA và 04 line AI.
                    Chuyên sản xuất bo mạch điện tử linh kiện siêu nhỏ (sản phẩm IoT), phục vụ đơn hàng phía Bắc và quốc tế.
                  </p>
                </div>

                <div className="p-5 bg-gradient-to-r from-emerald-50/80 to-white rounded-2xl border-2 border-emerald-100 shadow-xs">
                  <div className="flex items-center justify-between mb-1.5">
                    <h4 className="text-sm font-black text-slate-950 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-600" />
                      Phụ trợ Khuôn mẫu & Ép nhựa Hòa An (Thuận Thành, Bắc Ninh)
                    </h4>
                    <span className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-xs font-extrabold">
                      Đối tác cơ khí
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium leading-relaxed">
                    Đảm nhiệm gia công, đúc ép chi tiết cơ khí, vỏ hộp nhựa kỹ thuật cao chống cháy,
                    khuôn mẫu V3 cho các dòng thiết bị định vị và giảm chấn SoftShox V3.
                  </p>
                </div>
              </div>
            </div>

            {/* 11 Steps Card with Luminous Flash Sweep */}
            <div className="lg:col-span-6 relative overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white p-6 rounded-3xl border border-blue-400/30 shadow-2xl space-y-4">
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="w-1/3 h-full bg-gradient-to-r from-transparent via-cyan-300/15 to-transparent animate-flash-beam" />
              </div>

              <div className="flex items-center justify-between pb-3 border-b border-blue-800/60 relative z-10">
                <div>
                  <h4 className="text-base font-black text-white">
                    Quy Trình Sản Xuất Điện Tử Chuẩn 11 Công Đoạn
                  </h4>
                  <p className="text-xs text-cyan-200 font-medium">
                    Kiểm soát chất lượng ngặt nghèo theo tiêu chuẩn IPC-A-610 & ISO 9001
                  </p>
                </div>
                <span className="px-3 py-1 bg-emerald-500 text-slate-950 rounded-lg text-xs font-mono font-black shadow-xs">
                  FPY: 99.61%
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs relative z-10">
                {PRODUCTION_11_STEPS.map((s) => (
                  <div
                    key={s.step}
                    className="p-3 bg-white/10 hover:bg-white/15 backdrop-blur-xs rounded-xl border border-white/15 flex items-start gap-2.5 transition-colors"
                  >
                    <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 font-mono font-black flex items-center justify-center shrink-0 text-xs shadow-xs">
                      {s.step}
                    </span>
                    <div>
                      <div className="font-extrabold text-white">{s.name}</div>
                      <div className="text-[11px] text-sky-200 mt-0.5 line-clamp-2">{s.controlPoint}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. FEATURED PROJECTS & RUNNING PARTNER STREAM */}
      <section className="py-16 bg-gradient-to-b from-slate-50 to-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-2.5">
            <span className="inline-block px-3.5 py-1 bg-cyan-600 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-xs">
              Khách Hàng & Dự Án Tiêu Biểu
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-950">
              Được Tin Tưởng Bởi Các Doanh Nghiệp Lớn & Đối Tác Quốc Tế
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Triển khai hơn 100 dự án trong nước và quốc tế, xây dựng mạng lưới trên 30 đối tác công nghệ
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {CONTRACTS_LIST.slice(0, 4).map((contract) => (
              <div
                key={contract.id}
                className="bg-white p-5 rounded-2xl border-2 border-slate-200/90 hover:border-blue-400 shadow-sm hover:shadow-lg transition-all space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                      Nghiệm thu thành công
                    </span>
                    <span className="text-slate-500 font-mono font-bold">
                      {contract.period.split(' - ')[0]}
                    </span>
                  </div>
                  <h4 className="text-sm font-black text-slate-950 leading-snug line-clamp-2">
                    {contract.partnerName}
                  </h4>
                  <p className="text-xs text-slate-600 line-clamp-2 font-medium">
                    {contract.description}
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500 font-semibold block">
                    Giá trị hợp đồng nghiệm thu:
                  </span>
                  <span className="text-sm font-black text-blue-700 font-mono">
                    {contract.value.toLocaleString('vi-VN')} VNĐ
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Running Partner Marquee Stream */}
          <div className="mt-12 p-6 bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 rounded-3xl border border-blue-400/30 shadow-xl overflow-hidden relative">
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="w-1/3 h-full bg-gradient-to-r from-transparent via-white/15 to-transparent animate-flash-beam" />
            </div>
            <div className="text-xs font-extrabold uppercase text-cyan-300 tracking-wider mb-4 text-center">
              Mạng lưới đối tác & Khách hàng trọng điểm trong nước và quốc tế
            </div>
            <div className="overflow-hidden">
              <div className="animate-marquee-reverse flex items-center gap-4">
                {[
                  'Cục CSGT (Bộ Công an)',
                  'Lực lượng PCCC & CNCH',
                  'Tập đoàn VNPT',
                  'SAFETRUST INC (Hoa Kỳ)',
                  'SAVIOR BRAIN INC (Hoa Kỳ)',
                  'MVINIX CORPORATION',
                  'Công ty Cổ phần Năng Lượng AVIC',
                  'Công ty Cổ phần Công nghệ Sao Mộc',
                  'Sunhouse Tech',
                  'EGT Việt Nam',
                  'Cục CSGT (Bộ Công an)',
                  'Lực lượng PCCC & CNCH',
                  'Tập đoàn VNPT',
                  'SAFETRUST INC (Hoa Kỳ)',
                  'SAVIOR BRAIN INC (Hoa Kỳ)'
                ].map((partner, idx) => (
                  <span
                    key={idx}
                    className="px-4 py-2 bg-white/10 backdrop-blur-xs border border-white/20 text-white rounded-xl text-xs font-extrabold whitespace-nowrap shadow-xs"
                  >
                    {partner}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. LEADERSHIP & ORGANIZATION SHOWCASE (Nêu bật các Giám đốc điều hành) */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2.5">
            <span className="inline-block px-3.5 py-1 bg-amber-500 text-slate-950 rounded-xl text-xs font-black uppercase tracking-wider shadow-xs">
              Ban Lãnh Đạo & Giám Đốc Điều Hành
            </span>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-950">
              Đội Ngũ Giám Đốc & Chuyên Gia Đầu Ngành
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Quy tụ các tiến sĩ, thạc sĩ, kỹ sư đầu ngành điện tử viễn thông, khoa học công nghệ và tài chính doanh nghiệp
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="relative overflow-hidden bg-gradient-to-b from-blue-50/70 to-white p-6 rounded-2xl border-2 border-blue-200/80 shadow-md space-y-3 group">
              <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/80 to-transparent animate-flash-beam" />
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center font-black text-base shadow-md">
                HTM
              </div>
              <div>
                <h4 className="text-lg font-black text-slate-950">TS. Hà Trần Minh</h4>
                <p className="text-xs font-extrabold text-blue-700 mt-0.5">
                  Chủ tịch Hội đồng Quản trị • Giám đốc Chiến lược
                </p>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed font-medium">
                Tiến sĩ Kinh tế, Kỹ sư chuyên ngành Điện tử - Viễn thông. Định hướng chiến lược phát triển công nghệ lõi và chuỗi giá trị Make in Vietnam.
              </p>
            </div>

            <div className="relative overflow-hidden bg-gradient-to-b from-indigo-50/70 to-white p-6 rounded-2xl border-2 border-indigo-200/80 shadow-md space-y-3 group">
              <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/80 to-transparent animate-flash-beam" />
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-700 text-white flex items-center justify-center font-black text-base shadow-md">
                STT
              </div>
              <div>
                <h4 className="text-lg font-black text-slate-950">ThS. Sử Từ Tân</h4>
                <p className="text-xs font-extrabold text-indigo-700 mt-0.5">
                  Tổng Giám đốc Điều hành (Đại diện pháp luật)
                </p>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed font-medium">
                Thạc sĩ chuyên ngành Khoa học công nghệ. Điều hành toàn diện hoạt động nghiên cứu phát triển, mở rộng sản xuất và hợp tác quốc tế.
              </p>
            </div>

            <div className="relative overflow-hidden bg-gradient-to-b from-emerald-50/70 to-white p-6 rounded-2xl border-2 border-emerald-200/80 shadow-md space-y-3 group">
              <div className="pointer-events-none absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/80 to-transparent animate-flash-beam" />
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center font-black text-base shadow-md">
                NQH
              </div>
              <div>
                <h4 className="text-lg font-black text-slate-950">ThS. Nguyễn Quang Huy</h4>
                <p className="text-xs font-extrabold text-emerald-700 mt-0.5">
                  Giám đốc Tài chính • Thành viên Ban Giám đốc
                </p>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed font-medium">
                Thạc sĩ Tài chính - Ngân hàng. Quản trị cơ cấu vốn tự chủ 98.48%, hoạch định chiến lược đầu tư cơ sở hạ tầng công nghệ cao.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 8. RECRUITMENT & CAREERS BANNER */}
      <section className="relative overflow-hidden py-14 bg-gradient-to-r from-blue-700 via-indigo-700 to-cyan-700 text-white">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="w-1/3 h-full bg-gradient-to-r from-transparent via-white/25 to-transparent animate-flash-beam" />
        </div>
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center justify-between gap-6 relative z-10">
          <div className="space-y-2 max-w-3xl">
            <span className="inline-block px-3 py-1 bg-amber-400 text-slate-950 rounded-lg text-xs font-black uppercase">
              Phát Triển Nguồn Nhân Lực R&D Công Nghệ Cao
            </span>
            <h3 className="text-2xl sm:text-3xl font-black">
              Hệ Sinh Thái Kỹ Sư Công Nghệ Điện Tử & AIoT MIG
            </h3>
            <p className="text-xs sm:text-sm text-blue-100 font-medium">
              Đội ngũ Kỹ sư Thiết kế Phần cứng (Hardware/PCB), Kỹ sư Firmware nhúng (C/C++), Kỹ sư AI Edge và Kỹ sư Cơ khí Khuôn mẫu làm việc tại Hà Nội & Đồng Nai.
            </p>
          </div>
        </div>
      </section>

      {/* 9. PUBLIC FOOTER */}
      <footer className="bg-slate-950 text-slate-400 text-xs py-12 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="font-black text-lg text-white">CÔNG TY CỔ PHẦN GIẢI PHÁP MIG</span>
            </div>
            <p className="text-slate-400 leading-relaxed text-[11px]">
              Doanh nghiệp Khoa học & Công nghệ làm chủ trọn chuỗi nghiên cứu, thiết kế phần cứng vi mạch,
              firmware, phần mềm nền tảng và sản xuất điện tử tại Việt Nam.
            </p>
            <div className="text-cyan-400 font-mono font-bold text-[11px]">
              Mã số thuế: 0109685908
            </div>
          </div>

          <div className="space-y-2">
            <h5 className="font-bold text-white uppercase tracking-wider text-xs">Trụ sở & Cơ sở</h5>
            <div className="flex items-start gap-2 text-[11px]">
              <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
              <span>Trụ sở chính: BT2-15 Khu đô thị mới Trung Văn, Phường Đại Mỗ, TP Hà Nội</span>
            </div>
            <div className="flex items-start gap-2 text-[11px]">
              <Factory className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>Nhà máy Đồng Nai: Ấp Thanh Hóa, Xã Hố Nai, Trảng Bom, Đồng Nai (5.400 m²)</span>
            </div>
          </div>

          <div className="space-y-2">
            <h5 className="font-bold text-white uppercase tracking-wider text-xs">Ban Giám Đốc & Liên Hệ</h5>
            <div className="flex items-center gap-2 text-[11px]">
              <Phone className="w-3.5 h-3.5 text-cyan-400" />
              <span>0913 222 303 (TGĐ ThS. Sử Từ Tân)</span>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <Mail className="w-3.5 h-3.5 text-cyan-400" />
              <span>sututan@mig.com.vn</span>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span>www.mig.com.vn</span>
            </div>
          </div>

          <div className="space-y-3">
            <h5 className="font-bold text-white uppercase tracking-wider text-xs">Chứng Nhận & Tiêu Chuẩn</h5>
            <div className="space-y-1.5 text-[11px] text-slate-300">
              <span className="block">ISO 9001:2015 • IPC-A-610</span>
              <span className="block">QCVN 31:2014/BGTVT • QCVN 12:2015/BTTTT</span>
              <span className="block text-slate-500">
                Bản quyền © Công ty Cổ phần Giải pháp MIG
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};


