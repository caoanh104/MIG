/**
 * CẤU HÌNH PHÁP NHÂN TRUNG TÂM - MIG, MVN, MSG
 * Mọi biểu mẫu Báo giá, Hợp đồng, Nghiệm thu, Bàn giao, Đề nghị thanh toán,
 * Thanh lý, Biên bản bàn giao tài sản và Con dấu đỏ đều lấy từ cấu hình này,
 * theo pháp nhân của hợp đồng/hồ sơ (getCompanyProfile), không mặc định là MIG.
 */

export interface CompanyLegalProfile {
  id: 'MIG' | 'MVN' | 'MSG';
  name: string;
  upperName: string;
  shortName: string;
  englishName: string;
  taxId: string;
  address: string;
  factoryAddress: string;
  phone: string;
  hotline: string;
  email: string;
  website: string;
  bankAccount: string;
  bankName: string;
  bankBranch: string;
  /**
   * false = chủ dự án chưa xác nhận người đại diện. Khi đó để trống tên và chức danh:
   * giấy tờ in dòng trống để điền tay, không tự gắn chữ ký và con dấu.
   * Khi có xác nhận: sửa đúng ba dòng representative... của pháp nhân đó, không sửa nơi nào khác.
   */
  representativeConfirmed: boolean;
  representativeName: string;
  representativeTitle: string;
  chiefAccountant: string;
  sealTextTop: string;
  sealTextCenter: string;
  sealTextBottom: string;
  /** Nơi lập giấy, ghi trước ngày tháng. */
  issuePlace: string;
  /** Dòng địa danh trên con dấu. */
  sealPlace: string;
}

export const COMPANY_PROFILES: Record<'MIG' | 'MVN' | 'MSG', CompanyLegalProfile> = {
  MIG: {
    id: 'MIG',
    name: 'Công ty Cổ phần Giải pháp MIG',
    upperName: 'CÔNG TY CỔ PHẦN GIẢI PHÁP MIG',
    shortName: 'MIG SOLUTIONS',
    englishName: 'MIG SOLUTIONS JOINT STOCK COMPANY',
    taxId: '0109685908',
    address: 'BT2-15 Khu đô thị mới Trung Văn, Phường Đại Mỗ, TP Hà Nội',
    factoryAddress: 'Nhà máy Meritronics Sài Gòn - Ấp Thanh Hóa, Xã Hố Nai, Trảng Bom, Tỉnh Đồng Nai',
    phone: '024.6688.5908',
    hotline: '0989.685.908',
    email: 'info@mig.com.vn',
    website: 'https://mig.com.vn',
    bankAccount: '19036859088888',
    bankName: 'Ngân hàng TMCP Kỹ thương Việt Nam (Techcombank)',
    bankBranch: 'Chi nhánh Hà Nội',
    representativeConfirmed: true,
    representativeName: 'Ông Sử Từ Tân',
    representativeTitle: 'Tổng Giám đốc',
    chiefAccountant: 'Bà Hoàng Thị Hương',
    sealTextTop: 'CÔNG TY CỔ PHẦN',
    sealTextCenter: 'GIẢI PHÁP MIG',
    sealTextBottom: 'M.S.D.N: 0109685908 • TP. HÀ NỘI',
    issuePlace: 'Hà Nội',
    sealPlace: 'TP. HÀ NỘI'
  },
  MVN: {
    id: 'MVN',
    name: 'Công ty Cổ phần Meritronics Việt Nam',
    upperName: 'CÔNG TY CỔ PHẦN MERITRONICS VIỆT NAM',
    shortName: 'MERITRONICS VN',
    englishName: 'MERITRONICS VIETNAM JOINT STOCK COMPANY',
    taxId: '3603418290',
    address: 'BT2-15 Khu đô thị mới Trung Văn, Phường Đại Mỗ, TP Hà Nội',
    factoryAddress: 'Ấp Thanh Hóa, Xã Hố Nai, Trảng Bom, Tỉnh Đồng Nai',
    phone: '024.6688.5908',
    hotline: '0989.685.908',
    email: 'contact@meritronics.vn',
    website: 'https://mig.com.vn',
    bankAccount: '19034182908888',
    bankName: 'Ngân hàng TMCP Ngoại thương Việt Nam (Vietcombank)',
    bankBranch: 'Chi nhánh Thành Công',
    representativeConfirmed: true,
    representativeName: 'Ông Hà Trần Minh',
    representativeTitle: 'Giám đốc',
    chiefAccountant: 'Bà Nguyễn Thị Gấm',
    sealTextTop: 'CÔNG TY CỔ PHẦN',
    sealTextCenter: 'MERITRONICS VIỆT NAM',
    sealTextBottom: 'M.S.D.N: 3603418290',
    issuePlace: 'Hà Nội',
    sealPlace: 'TP. HÀ NỘI'
  },
  MSG: {
    id: 'MSG',
    name: 'Công ty Cổ phần Meritronics Sài Gòn',
    upperName: 'CÔNG TY CỔ PHẦN MERITRONICS SÀI GÒN',
    shortName: 'MERITRONICS SÀI GÒN',
    englishName: 'MERITRONICS SAIGON JOINT STOCK COMPANY',
    taxId: '3603729102',
    address: 'Ấp Thanh Hóa, Xã Hố Nai, Trảng Bom, Tỉnh Đồng Nai',
    factoryAddress: 'Ấp Thanh Hóa, Xã Hố Nai, Trảng Bom, Tỉnh Đồng Nai (5.400 m²)',
    phone: '0251.3685.908',
    hotline: '0989.685.908',
    email: 'factory@meritronics.vn',
    website: 'https://mig.com.vn',
    bankAccount: '19037291026868',
    bankName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam (BIDV)',
    bankBranch: 'Chi nhánh Đồng Nai',
    representativeConfirmed: true,
    representativeName: 'Ông Nguyễn Quang Huy',
    representativeTitle: 'Giám đốc',
    // Chưa có tên đúng: để trống trên giấy in, không ghi trùng giám đốc.
    chiefAccountant: '',
    sealTextTop: 'CÔNG TY CỔ PHẦN',
    sealTextCenter: 'MERITRONICS SÀI GÒN',
    sealTextBottom: 'M.S.D.N: 3603729102 • ĐỒNG NAI',
    issuePlace: 'Đồng Nai',
    sealPlace: 'ĐỒNG NAI'
  }
};

// Riêng của MIG. Giấy tờ của hợp đồng/hồ sơ phải dùng getCompanyProfile(pháp nhân).
export const COMPANY_CONFIG: CompanyLegalProfile = COMPANY_PROFILES.MIG;

export function getCompanyProfile(entity?: string): CompanyLegalProfile {
  if (entity === 'MVN') return COMPANY_PROFILES.MVN;
  if (entity === 'MSG') return COMPANY_PROFILES.MSG;
  return COMPANY_PROFILES.MIG;
}

/**
 * Escape HTML/SVG entities nghiêm ngặt chống XSS khi nội suy dữ liệu người dùng vào SVG, Word (.doc) hoặc iframe in A4
 */
export function escapeHtmlStrict(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Tạo SVG Con dấu đỏ pháp nhân chính thức của Công ty Cổ phần Giải pháp MIG
 */
export function generateRedSealSvgString(entity: 'MIG' | 'MVN' | 'MSG' = 'MIG'): string {
  const profile = getCompanyProfile(entity);
  const safeEntity = escapeHtmlStrict(entity);
  const safeTop = escapeHtmlStrict(profile.sealTextTop);
  const safeTax = escapeHtmlStrict(profile.taxId);
  const safeCenter = escapeHtmlStrict(profile.sealTextCenter);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" width="160" height="160">
    <defs>
      <path id="topArc_${safeEntity}" d="M 32,110 A 78,78 0 1,1 188,110" />
      <path id="bottomArc_${safeEntity}" d="M 188,110 A 78,78 0 1,1 32,110" />
    </defs>
    <g opacity="0.92" transform="rotate(-6 110 110)">
      <circle cx="110" cy="110" r="102" fill="none" stroke="#dc2626" stroke-width="4.5" />
      <circle cx="110" cy="110" r="95" fill="none" stroke="#dc2626" stroke-width="1.5" />
      <circle cx="110" cy="110" r="64" fill="none" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="3,2" />
      <text fill="#dc2626" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" letter-spacing="1.5">
        <textPath href="#topArc_${safeEntity}" startOffset="50%" text-anchor="middle">${safeTop}</textPath>
      </text>
      <text fill="#dc2626" font-family="Arial, sans-serif" font-size="9.5" font-weight="bold" letter-spacing="1">
        <textPath href="#bottomArc_${safeEntity}" startOffset="50%" text-anchor="middle">★ MST: ${safeTax} ★</textPath>
      </text>
      <polygon points="110,66 114,76 125,76 116,82 119,92 110,86 101,92 104,82 95,76 106,76" fill="#dc2626" />
      <text x="110" y="114" text-anchor="middle" fill="#dc2626" font-family="Arial, sans-serif" font-size="13.5" font-weight="900">${safeCenter}</text>
      <text x="110" y="132" text-anchor="middle" fill="#dc2626" font-family="Arial, sans-serif" font-size="9" font-weight="bold">ĐÃ KÝ SỐ PHÁP NHÂN</text>
    </g>
  </svg>`;
}

/**
 * Sinh ảnh chữ ký số nội bộ (Data URL SVG) đã được escape chống XSS tuyệt đối
 */
export function generateAutoSignatureDataUrl(
  signerName: string,
  signerTitle: string,
  includeRedSeal: boolean = false,
  entity: 'MIG' | 'MVN' | 'MSG' = 'MIG'
): string {
  const profile = getCompanyProfile(entity);
  const rawName = (signerName || profile.representativeName).trim();
  const cleanName = escapeHtmlStrict(rawName.replace(/^(Ông|Bà|TS\.|ThS\.)\s+/i, '').trim());
  const safeFullName = escapeHtmlStrict(rawName);
  const safeTitle = escapeHtmlStrict(signerTitle || profile.representativeTitle);
  const safeTop = escapeHtmlStrict(profile.sealTextTop);
  const safeCenter = escapeHtmlStrict(profile.sealTextCenter);
  const safeTax = escapeHtmlStrict(profile.taxId);
  const timestamp = escapeHtmlStrict(new Date().toLocaleString('vi-VN'));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="170" viewBox="0 0 380 170">
    <rect width="380" height="170" fill="transparent" />
    ${includeRedSeal ? `
    <g transform="translate(15, 5) scale(0.72)" opacity="0.88">
      <circle cx="110" cy="110" r="100" fill="none" stroke="#dc2626" stroke-width="5" />
      <circle cx="110" cy="110" r="92" fill="none" stroke="#dc2626" stroke-width="1.8" />
      <circle cx="110" cy="110" r="62" fill="none" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="3,2" />
      <text x="110" y="42" text-anchor="middle" fill="#dc2626" font-family="Arial, sans-serif" font-size="11" font-weight="bold">${safeTop}</text>
      <polygon points="110,64 114,74 124,74 116,80 119,90 110,84 101,90 104,80 96,74 106,74" fill="#dc2626" />
      <text x="110" y="112" text-anchor="middle" fill="#dc2626" font-family="Arial, sans-serif" font-size="13" font-weight="900">${safeCenter}</text>
      <text x="110" y="130" text-anchor="middle" fill="#dc2626" font-family="Arial, sans-serif" font-size="9.5" font-weight="bold">MST: ${safeTax}</text>
      <text x="110" y="186" text-anchor="middle" fill="#dc2626" font-family="Arial, sans-serif" font-size="10" font-weight="bold">★ ${escapeHtmlStrict(profile.sealPlace)} ★</text>
    </g>
    ` : ''}
    <g transform="translate(${includeRedSeal ? '135' : '30'}, 25)">
      <path d="M 10,65 Q 45,15 80,55 T 155,40 Q 185,35 215,58 M 30,75 L 195,62" fill="none" stroke="#1d4ed8" stroke-width="2.6" stroke-linecap="round" />
      <text x="105" y="55" text-anchor="middle" fill="#1e3a8a" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="bold" font-size="25">${cleanName}</text>
      <text x="105" y="92" text-anchor="middle" fill="#0f172a" font-family="Arial, sans-serif" font-weight="bold" font-size="12.5">${safeFullName}</text>
      <text x="105" y="110" text-anchor="middle" fill="#475569" font-family="Arial, sans-serif" font-size="10.5">${safeTitle}</text>
      <rect x="10" y="118" width="195" height="20" rx="4" fill="#ecfdf5" stroke="#10b981" stroke-width="1" />
      <text x="107" y="132" text-anchor="middle" fill="#047857" font-family="monospace, sans-serif" font-weight="bold" font-size="9.5">✓ Ký số xác thực: ${timestamp}</text>
    </g>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Chuyển đổi số tiền (VNĐ) sang chữ tiếng Việt chuẩn kế toán - pháp lý
 * Hỗ trợ đầy đủ số âm (điều chỉnh giảm phụ lục), số thập phân và số lớn (tỷ tỷ)
 */
export function numberToVietnameseWords(amount: number): string {
  if (amount === null || amount === undefined || Number.isNaN(amount) || !Number.isFinite(amount)) {
    return 'Không đồng';
  }
  if (amount === 0) return 'Không đồng chẵn.';

  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);
  const integerPart = Math.floor(absAmount);
  const decimalStr = absAmount.toString().includes('.')
    ? absAmount.toFixed(2).split('.')[1].replace(/0+$/, '')
    : '';

  const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn', 'triệu', 'tỷ'];
  const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

  const readThreeDigits = (num: number, showZeroHundred: boolean): string => {
    const hundred = Math.floor(num / 100);
    const ten = Math.floor((num % 100) / 10);
    const unit = num % 10;
    let result = '';

    if (hundred > 0 || showZeroHundred) {
      result += digits[hundred] + ' trăm ';
    }

    if (ten > 1) {
      result += digits[ten] + ' mươi ';
      if (unit === 1) result += 'mốt ';
      else if (unit === 4) result += 'tư ';
      else if (unit === 5) result += 'lăm ';
      else if (unit > 0) result += digits[unit] + ' ';
    } else if (ten === 1) {
      result += 'mười ';
      if (unit === 5) result += 'lăm ';
      else if (unit > 0) result += digits[unit] + ' ';
    } else if (ten === 0 && unit > 0) {
      if (hundred > 0 || showZeroHundred) {
        result += 'lẻ ';
      }
      result += digits[unit] + ' ';
    }

    return result.trim();
  };

  let remaining = integerPart;
  const groups: number[] = [];
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const textParts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const grp = groups[i];
    if (grp > 0) {
      const showZero = i < groups.length - 1;
      const grpText = readThreeDigits(grp, showZero);
      // Từ nghìn tỷ trở lên: chữ "tỷ" chỉ đọc một lần ở nhóm cuối cùng còn số, ví dụ "một nghìn năm trăm tỷ".
      const billions = i > 3 && !groups.slice(3, i).some((g) => g > 0) ? ' tỷ' : '';
      const unitLabel = `${units[i] || ''}${billions}`;
      textParts.push(`${grpText} ${unitLabel}`.trim());
    }
  }

  let fullText = textParts.join(' ').replace(/\s+/g, ' ').trim();
  if (!fullText) fullText = 'không';

  if (decimalStr) {
    const decWords = decimalStr
      .split('')
      .map((ch) => digits[Number(ch)] || '')
      .join(' ');
    fullText += ` phẩy ${decWords} đồng.`;
  } else {
    fullText += ' đồng chẵn.';
  }

  if (isNegative) {
    fullText = `âm ${fullText}`;
  }

  return fullText.charAt(0).toUpperCase() + fullText.slice(1);
}

export const readMoneyInVietnamese = numberToVietnameseWords;
