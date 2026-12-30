/**
 * TIỆN ÍCH XUẤT FILE WORD (.DOC) CHUẨN PHÁP LÝ VIỆT NAM (Times New Roman, khổ A4)
 * Hỗ trợ: Báo giá, Hợp đồng kinh tế, Phụ lục, Nghiệm thu & Bàn giao,
 * Giấy Đề nghị thanh toán, Biên bản Thanh lý hợp đồng, Biên bản Bàn giao Tài sản.
 * Tất cả các trường dữ liệu người dùng đều được escape qua escapeHtmlStrict chống XSS.
 */

import { placeCustomerSignature } from './customerSignature';
import {
  ERPQuote,
  ERPContract,
  ContractAnnex,
  ContractAcceptance,
  ContractPaymentRequest,
  ContractLiquidation,
  ERPAsset,
  AssetAssignmentRecord,
  DigitalSignatureInfo
} from '../types/erp';
import { getCompanyProfile, numberToVietnameseWords, escapeHtmlStrict, type CompanyLegalProfile } from '../config/company';
import {
  BLANK_LINE,
  FILL_BY_HAND_NOTE,
  inheritedPartyBSignature,
  printedRepresentative,
  wrongRepresentativeBanner
} from './companyRepresentative';
import { printHtmlDocument } from './printUtils';
import { quotePrintTitle } from './quoteType';

const e = escapeHtmlStrict;

function sanitizeSignatureImgSrc(url?: string): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,') ||
    trimmed.startsWith('data:image/svg+xml;utf8,')
  ) {
    return trimmed.replace(/"/g, '&quot;');
  }
  return '';
}

function triggerWordDownload(filename: string, bodyContent: string): void {
  const safeTitle = e(filename);
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset="utf-8">
  <title>${safeTitle}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page Section1 {
      size: 21cm 29.7cm;
      margin: 2cm 2cm 2cm 2.5cm;
    }
    div.Section1 { page: Section1; }
    body {
      font-family: "Times New Roman", Times, serif;
      font-size: 13pt;
      line-height: 1.4;
      color: #000000;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 8pt 0;
    }
    th, td {
      border: 1pt solid #000000;
      padding: 5pt 6pt;
      font-size: 12pt;
    }
    th {
      background-color: #f0f4f8;
      font-weight: bold;
    }
    .no-border, .no-border td, .no-border th {
      border: none !important;
    }
  </style>
</head>
<body>
  <div class="Section1">
    ${bodyContent}
  </div>
</body>
</html>`;

  const blob = new Blob(['\ufeff', fullHtml], {
    type: 'application/msword;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function renderNationalHeaderHtml(entity: 'MIG' | 'MVN' | 'MSG', docCode: string, dateStr: string): string {
  const company = getCompanyProfile(entity);
  return `
  <table class="no-border" style="width:100%; border:none; margin-bottom:12pt;">
    <tr class="no-border">
      <td class="no-border" style="width:46%; text-align:center; vertical-align:top; border:none;">
        <div style="font-weight:bold; font-size:11.5pt; text-transform:uppercase;">${e(company.upperName)}</div>
        <div style="font-size:10.5pt;">MST: ${e(company.taxId)}</div>
        <div style="font-size:11pt; margin-top:4pt;">Số: <strong>${e(docCode)}</strong></div>
      </td>
      <td class="no-border" style="width:54%; text-align:center; vertical-align:top; border:none;">
        <div style="font-weight:bold; font-size:12pt;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div style="font-weight:bold; font-size:12pt; text-decoration:underline;">Độc lập - Tự do - Hạnh phúc</div>
        <div style="font-style:italic; font-size:11pt; margin-top:6pt;">${e(company.issuePlace)}, ngày ${e(dateStr)}</div>
      </td>
    </tr>
  </table>`;
}

function partyBLabel(company?: CompanyLegalProfile): string {
  return !company || company.id === 'MIG' ? 'CÔNG TY MIG' : company.shortName;
}

function renderTwoPartySignaturesHtml(
  partyATitle: string,
  partyARep: string,
  partyASig?: DigitalSignatureInfo,
  partyBTitle?: string,
  partyBRep?: string,
  partyBSig?: DigitalSignatureInfo,
  company?: CompanyLegalProfile
): string {
  const safePartyASrc = sanitizeSignatureImgSrc(partyASig?.signatureDataUrl);
  const safePartyBSrc = sanitizeSignatureImgSrc(partyBSig?.signatureDataUrl);

  return `
  <table class="no-border" style="width:100%; border:none; margin-top:20pt; page-break-inside:avoid;">
    <tr class="no-border">
      <td class="no-border" style="width:50%; text-align:center; vertical-align:top; border:none;">
        <div style="font-weight:bold; font-size:12pt; text-transform:uppercase;">ĐẠI DIỆN BÊN A (KHÁCH HÀNG)</div>
        <div style="font-style:italic; font-size:11pt;">(${e(partyATitle || 'Ký, ghi rõ họ tên và đóng dấu')})</div>
        <div style="min-height:95px; margin:10pt 0;">
          ${partyASig?.signed && safePartyASrc
            ? `<img src="${safePartyASrc}" alt="Chữ ký Bên A" style="max-height:95px;" />`
            : '<div style="height:80px;"></div>'}
        </div>
        <div style="font-weight:bold; font-size:12pt;">${e(partyASig?.signerName || partyARep || '')}</div>
      </td>
      <td class="no-border" style="width:50%; text-align:center; vertical-align:top; border:none;">
        <div style="font-weight:bold; font-size:12pt; text-transform:uppercase;">ĐẠI DIỆN BÊN B (${e(partyBLabel(company))})</div>
        <div style="font-style:italic; font-size:11pt;">(${e(partyBTitle || 'Ký, ghi rõ họ tên và đóng dấu pháp nhân')})</div>
        <div style="min-height:95px; margin:10pt 0;">
          ${partyBSig?.signed && safePartyBSrc
            ? `<img src="${safePartyBSrc}" alt="Chữ ký Bên B MIG" style="max-height:105px;" />`
            : '<div style="height:80px;"></div>'}
        </div>
        ${partyBSig?.signerName || partyBRep || !company
          ? `<div style="font-weight:bold; font-size:12pt;">${e(partyBSig?.signerName || partyBRep || '')}</div>`
          : `<div style="font-size:12pt;">Họ và tên: ${BLANK_LINE}</div>
        <div style="font-size:12pt;">Chức danh: ${BLANK_LINE}</div>
        <div style="font-size:10.5pt; font-style:italic;">${FILL_BY_HAND_NOTE}</div>`}
      </td>
    </tr>
  </table>`;
}

// 1. BÁO GIÁ (QUOTE)
export function buildQuoteHtml(quote: ERPQuote): string {
  const company = getCompanyProfile(quote.entity);
  const partyB = quote.partyBSignature;
  const rep = printedRepresentative(company, partyB);
  const rowsHtml = quote.items
    .map(
      (item, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${e(item.itemCode)}</strong><br/><span style="font-size:11pt;">${e(item.description)}</span></td>
        <td style="text-align:center;">${e(item.category)}</td>
        <td style="text-align:center;">${e(item.unit)}</td>
        <td style="text-align:right;">${Number(item.quantity || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:right;">${Number(item.unitPrice || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:right; font-weight:bold;">${Number(item.amount || 0).toLocaleString('vi-VN')}</td>
      </tr>`
    )
    .join('');

  return `
    ${wrongRepresentativeBanner(company.id, partyB)}${renderNationalHeaderHtml(quote.entity, quote.code, quote.date)}
    <div style="text-align:center; margin:16pt 0;">
      <div style="font-size:16pt; font-weight:bold;">${e(quotePrintTitle(quote.quoteType))}</div>
      <div style="font-size:12pt; font-style:italic;">V/v: ${e(quote.subject)}</div>
    </div>

    <div style="margin-bottom:10pt;">
      <div><strong>Kính gửi (Bên A):</strong> <strong>${e(quote.customerName)}</strong></div>
      <div>Mã số thuế: ${e(quote.customerTaxId || '---')} | Địa chỉ: ${e(quote.customerAddress)}</div>
      <div>Người đại diện / Liên hệ: <strong>${e(quote.customerRep)}</strong> (${e(quote.customerPosition)}) - ĐT: ${e(quote.customerPhone)}</div>
      <div style="margin-top:6pt;"><strong>Đơn vị chào giá (Bên B):</strong> <strong>${e(company.upperName)}</strong></div>
      <div>Mã số thuế: ${e(company.taxId)} | Địa chỉ: ${e(company.address)}</div>
      <div>Đại diện pháp luật: <strong>${rep.name}</strong> - Chức vụ: <strong>${rep.title}</strong>${rep.note}</div>
      <div>Tài khoản ngân hàng: ${e(company.bankAccount)} - ${e(company.bankName)} (${e(company.bankBranch)})</div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:5%;">TT</th>
          <th style="width:35%;">Mã &amp; Mô tả Hàng hóa / Dịch vụ Kỹ thuật</th>
          <th style="width:15%;">Phân loại</th>
          <th style="width:8%;">ĐVT</th>
          <th style="width:9%;">SL</th>
          <th style="width:13%;">Đơn giá (VNĐ)</th>
          <th style="width:15%;">Thành tiền (VNĐ)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr>
          <td colspan="6" style="text-align:right; font-weight:bold;">Cộng tiền hàng trước thuế:</td>
          <td style="text-align:right; font-weight:bold;">${Number(quote.subtotal || 0).toLocaleString('vi-VN')}</td>
        </tr>
        <tr>
          <td colspan="6" style="text-align:right; font-weight:bold;">Thuế GTGT (VAT ${Number(quote.vatRate || 0)}%):</td>
          <td style="text-align:right; font-weight:bold;">${Number(quote.vatAmount || 0).toLocaleString('vi-VN')}</td>
        </tr>
        <tr>
          <td colspan="6" style="text-align:right; font-weight:bold; font-size:13pt;">TỔNG CỘNG GIÁ TRỊ BÁO GIÁ:</td>
          <td style="text-align:right; font-weight:bold; font-size:13pt;">${Number(quote.totalAmount || 0).toLocaleString('vi-VN')}</td>
        </tr>
      </tbody>
    </table>

    <div style="margin:8pt 0; font-style:italic;">
      <strong>Số tiền bằng chữ:</strong> ${e(numberToVietnameseWords(quote.totalAmount))}
    </div>

    <div style="margin-top:10pt;">
      <div><strong>1. Điều kiện giao hàng:</strong> ${e(quote.deliveryTerms)}</div>
      <div><strong>2. Điều khoản thanh toán:</strong> ${e(quote.paymentTerms)}</div>
      <div><strong>3. Chính sách bảo hành &amp; SLA:</strong> ${e(quote.warrantyTerms)}</div>
      <div><strong>4. Hiệu lực báo giá:</strong> Đến hết ngày ${e(quote.validUntil)}.</div>
    </div>

    ${renderTwoPartySignaturesHtml(
      'Xác nhận đồng ý đặt hàng',
      quote.customerRep,
      quote.partyASignature,
      rep.rawTitle,
      rep.rawName,
      partyB,
      company
    )}
  `;
}

export function exportQuoteToWord(quote: ERPQuote): void {
  triggerWordDownload(`Bao_Gia_${quote.code.replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`, buildQuoteHtml(quote));
}

export function printQuoteA4(quote: ERPQuote): void {
  printHtmlDocument(`Báo giá ${quote.code}`, buildQuoteHtml(quote));
}

// 2. HỢP ĐỒNG KINH TẾ (CONTRACT)
export function buildContractHtml(contract: ERPContract): string {
  const company = getCompanyProfile(contract.entity);
  const partyB = contract.partyBSignature;
  const rep = printedRepresentative(company, partyB);
  const itemsRows = (contract.items || []).length > 0
    ? contract.items
        .map(
          (it, idx) => `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td><strong>${e(it.itemCode)}</strong> - ${e(it.description)}</td>
          <td style="text-align:center;">${e(it.unit)}</td>
          <td style="text-align:right;">${Number(it.quantity || 0).toLocaleString('vi-VN')}</td>
          <td style="text-align:right;">${Number(it.unitPrice || 0).toLocaleString('vi-VN')}</td>
          <td style="text-align:right; font-weight:bold;">${Number(it.amount || 0).toLocaleString('vi-VN')}</td>
        </tr>`
        )
        .join('')
    : `<tr>
        <td style="text-align:center;">1</td>
        <td><strong>${e(contract.description)}</strong><br/>(${e(contract.itemsSummary)})</td>
        <td style="text-align:center;">Trọn gói</td>
        <td style="text-align:right;">1</td>
        <td style="text-align:right;">${Number(contract.value || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:right; font-weight:bold;">${Number(contract.value || 0).toLocaleString('vi-VN')}</td>
      </tr>`;

  return `
    ${wrongRepresentativeBanner(company.id, partyB)}${renderNationalHeaderHtml(contract.entity, contract.code, contract.signDate)}
    <div style="text-align:center; margin:16pt 0;">
      <div style="font-size:16pt; font-weight:bold;">HỢP ĐỒNG KINH TẾ</div>
      <div style="font-size:12pt; font-weight:bold;">Số: ${e(contract.code)}</div>
      <div style="font-size:11.5pt; font-style:italic;">V/v: ${e(contract.description)}</div>
    </div>

    <div style="margin-bottom:10pt; text-align:justify;">
      <div><em>- Căn cứ Bộ luật Dân sự số 91/2015/QH13 và Luật Thương mại số 36/2005/QH11 của Quốc hội nước CHXHCN Việt Nam;</em></div>
      <div><em>- Căn cứ nhu cầu kỹ thuật và năng lực nghiên cứu, thiết kế, sản xuất thiết bị điện tử của hai bên.</em></div>
      <div style="margin-top:6pt;">Hôm nay, ngày ${e(contract.signDate)}, chúng tôi gồm có:</div>
    </div>

    <div style="margin-bottom:10pt;">
      <div style="font-weight:bold; text-transform:uppercase;">BÊN A (BÊN MUA / CHỦ ĐẦU TƯ): ${e(contract.partnerName)}</div>
      <div>Mã số thuế: <strong>${e(contract.partnerTaxId || '---')}</strong></div>
      <div>Địa chỉ trụ sở: ${e(contract.partnerAddress || 'Việt Nam')}</div>
      <div>Đại diện pháp luật: <strong>${e(contract.partnerRep || 'Đại diện Bên A')}</strong> - Chức vụ: <strong>${e(contract.partnerPosition || 'Giám đốc')}</strong></div>
      <div>Điện thoại: ${e(contract.partnerPhone || '---')} | Tài khoản: ${e(contract.partnerBank || '---')}</div>
    </div>

    <div style="margin-bottom:12pt;">
      <div style="font-weight:bold; text-transform:uppercase;">BÊN B (BÊN CUNG CẤP / NHÀ THẦU): ${e(company.upperName)}</div>
      <div>Mã số thuế: <strong>${e(company.taxId)}</strong></div>
      <div>Địa chỉ trụ sở: ${e(company.address)}</div>
      <div>Nhà máy sản xuất: ${e(company.factoryAddress)}</div>
      <div>Đại diện pháp luật: <strong>${rep.name}</strong> - Chức vụ: <strong>${rep.title}</strong>${rep.note}</div>
      <div>Điện thoại: ${e(company.phone)} | Email: ${e(company.email)} | Website: ${e(company.website)}</div>
      <div>Tài khoản ngân hàng: <strong>${e(company.bankAccount)}</strong> tại ${e(company.bankName)} (${e(company.bankBranch)})</div>
    </div>

    <div style="font-weight:bold; margin-top:10pt;">ĐIỀU 1. NỘI DUNG HÀNG HÓA, DỊCH VỤ &amp; GIÁ TRỊ HỢP ĐỒNG</div>
    <table>
      <thead>
        <tr>
          <th style="width:6%;">TT</th>
          <th style="width:44%;">Tên Thiết bị / Hạng mục Kỹ thuật</th>
          <th style="width:10%;">ĐVT</th>
          <th style="width:10%;">Số lượng</th>
          <th style="width:15%;">Đơn giá (VNĐ)</th>
          <th style="width:15%;">Thành tiền (VNĐ)</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRows}
        <tr>
          <td colspan="5" style="text-align:right; font-weight:bold; font-size:12.5pt;">TỔNG GIÁ TRỊ HỢP ĐỒNG (ĐÃ BAO GỒM VAT):</td>
          <td style="text-align:right; font-weight:bold; font-size:12.5pt;">${Number(contract.value || 0).toLocaleString('vi-VN')}</td>
        </tr>
      </tbody>
    </table>
    <div style="margin:6pt 0; font-style:italic;">
      <strong>Bằng chữ:</strong> ${e(numberToVietnameseWords(contract.value))}
    </div>

    <div style="margin-top:10pt; text-align:justify;">
      <div><strong>ĐIỀU 2. THỜI GIAN &amp; ĐỊA ĐIỂM THỰC HIỆN:</strong></div>
      <div>- Thời hạn thực hiện hợp đồng: ${e(contract.period)}.</div>
      <div>- Địa điểm bàn giao &amp; nghiệm thu: ${e(contract.deliveryLocation || contract.partnerAddress)}.</div>
      <div style="margin-top:6pt;"><strong>ĐIỀU 3. ĐIỀU KHOẢN THANH TOÁN:</strong></div>
      <div>- ${e(contract.paymentTerms)}</div>
      <div>- Thông tin thụ hưởng Bên B: <strong>${e(company.upperName)}</strong> - STK: <strong>${e(company.bankAccount)}</strong> tại ${e(company.bankName)}.</div>
      <div style="margin-top:6pt;"><strong>ĐIỀU 4. BẢO HÀNH KỸ THUẬT &amp; CAM KẾT CHẤT LƯỢNG:</strong></div>
      <div>- Toàn bộ thiết bị được sản xuất trên dây chuyền SMT/FA chuẩn ISO 9001:2015, kiểm tra 11 công đoạn (IQC, SPI, SMT, Reflow, AOI, DIP, Firmware, FCT, Potting, OQC, Đóng gói) và dán tem truy xuất Serial/QR duy nhất.</div>
      <div>- Thời gian bảo hành: ${Number(contract.warrantyMonths || 24)} tháng kể từ ngày ký Biên bản nghiệm thu bàn giao.</div>
    </div>

    ${renderTwoPartySignaturesHtml(
      contract.partnerPosition,
      contract.partnerRep,
      placeCustomerSignature(contract).partyASignature,
      rep.rawTitle,
      rep.rawName,
      partyB,
      company
    )}
  `;
}

export function exportContractToWord(contract: ERPContract): void {
  triggerWordDownload(`Hop_Dong_${contract.code.replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`, buildContractHtml(contract));
}

export function printContractA4(contract: ERPContract): void {
  printHtmlDocument(`Hợp đồng ${contract.code}`, buildContractHtml(contract));
}

// 3. PHỤ LỤC HỢP ĐỒNG (ANNEX)
export function buildAnnexHtml(contract: ERPContract, annex: ContractAnnex): string {
  const company = getCompanyProfile(contract.entity);
  const partyB = annex.partyBSignature || inheritedPartyBSignature(contract);
  const rep = printedRepresentative(company, partyB);
  return `
    ${wrongRepresentativeBanner(company.id, partyB)}${renderNationalHeaderHtml(contract.entity, annex.code, annex.signDate)}
    <div style="text-align:center; margin:16pt 0;">
      <div style="font-size:16pt; font-weight:bold;">PHỤ LỤC HỢP ĐỒNG KINH TẾ</div>
      <div style="font-size:12pt; font-weight:bold;">Số: ${e(annex.code)} (Kèm theo Hợp đồng số ${e(contract.code)})</div>
      <div style="font-size:12pt; font-style:italic;">V/v: ${e(annex.title)}</div>
    </div>

    <div style="margin-bottom:10pt;">
      <div><strong>BÊN A (KHÁCH HÀNG):</strong> <strong>${e(contract.partnerName)}</strong> (MST: ${e(contract.partnerTaxId)})</div>
      <div>Đại diện: <strong>${e(contract.partnerRep)}</strong> - Chức vụ: ${e(contract.partnerPosition)}</div>
      <div style="margin-top:6pt;"><strong>BÊN B (${e(partyBLabel(company))}):</strong> <strong>${e(company.upperName)}</strong> (MST: ${e(company.taxId)})</div>
      <div>Đại diện: <strong>${rep.name}</strong> - Chức vụ: ${rep.title}${rep.note}</div>
    </div>

    <div style="margin-top:10pt; text-align:justify;">
      <div><strong>Điều 1. Nội dung điều chỉnh, bổ sung:</strong></div>
      <div style="margin:6pt 0; padding:8pt; border:1pt solid #cbd5e1;">${e(annex.contentSummary)}</div>
      <div><strong>Điều 2. Giá trị điều chỉnh hợp đồng:</strong> ${annex.adjustmentAmount >= 0 ? '+' : ''}${Number(annex.adjustmentAmount || 0).toLocaleString('vi-VN')} VNĐ (${e(numberToVietnameseWords(annex.adjustmentAmount))})</div>
      ${annex.newDeliveryDate ? `<div><strong>Điều 3. Gia hạn mốc bàn giao mới:</strong> ${e(annex.newDeliveryDate)}</div>` : ''}
      <div style="margin-top:6pt;">Các điều khoản khác của Hợp đồng số <strong>${e(contract.code)}</strong> không nêu tại Phụ lục này giữ nguyên hiệu lực pháp lý.</div>
    </div>

    ${renderTwoPartySignaturesHtml(
      contract.partnerPosition,
      contract.partnerRep,
      annex.partyASignature,
      rep.rawTitle,
      rep.rawName,
      partyB,
      company
    )}
  `;
}

export function exportAnnexToWord(contract: ERPContract, annex: ContractAnnex): void {
  triggerWordDownload(`Phu_Luc_${annex.code.replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`, buildAnnexHtml(contract, annex));
}

export function printAnnexA4(contract: ERPContract, annex: ContractAnnex): void {
  printHtmlDocument(`Phụ lục ${annex.code}`, buildAnnexHtml(contract, annex));
}

// 4. BIÊN BẢN NGHIỆM THU & BÀN GIAO (ACCEPTANCE & HANDOVER)
export function buildAcceptanceHtml(contract: ERPContract, acc: ContractAcceptance): string {
  const company = getCompanyProfile(contract.entity);
  const partyB = acc.partyBSignature;
  const rep = printedRepresentative(company, partyB);
  const docHeading =
    acc.type === 'HANDOVER'
      ? 'BIÊN BẢN BÀN GIAO THIẾT BỊ &amp; HỒ SƠ KỸ THUẬT'
      : 'BIÊN BẢN NGHIỆM THU KỸ THUẬT &amp; KHỐI LƯỢNG HOÀN THÀNH';

  const itemRows = acc.items
    .map(
      (it, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${e(it.name)}</strong></td>
        <td style="text-align:center;">${e(it.unit)}</td>
        <td style="text-align:right;">${Number(it.contractQty || 0).toLocaleString('vi-VN')}</td>
        <td style="text-align:right; font-weight:bold;">${Number(it.acceptedQty || 0).toLocaleString('vi-VN')}</td>
        <td><code>${e(it.serialRange)}</code></td>
        <td>${e(it.qualityResult)}</td>
      </tr>`
    )
    .join('');

  return `
    ${wrongRepresentativeBanner(company.id, partyB)}${renderNationalHeaderHtml(contract.entity, acc.code, acc.date)}
    <div style="text-align:center; margin:16pt 0;">
      <div style="font-size:15.5pt; font-weight:bold;">${docHeading}</div>
      <div style="font-size:12pt; font-weight:bold;">Số: ${e(acc.code)} (Đợt ${Number(acc.batchNumber || 1)} - Hợp đồng số ${e(contract.code)})</div>
      <div style="font-size:11.5pt; font-style:italic;">${e(acc.title)}</div>
    </div>

    <div style="margin-bottom:10pt;">
      <div><strong>1. Căn cứ Hợp đồng kinh tế số:</strong> <strong>${e(contract.code)}</strong> ký ngày ${e(contract.signDate)}.</div>
      <div><strong>2. Địa điểm thực hiện:</strong> ${e(acc.location)}</div>
      <div style="margin-top:6pt;"><strong>BÊN A (BÊN NHẬN / NGHIỆM THU):</strong> <strong>${e(contract.partnerName)}</strong></div>
      <div>Đại diện: <strong>${e(contract.partnerRep)}</strong> - Chức vụ: ${e(contract.partnerPosition)}</div>
      <div style="margin-top:4pt;"><strong>BÊN B (BÊN GIAO / NHÀ THẦU):</strong> <strong>${e(company.upperName)}</strong></div>
      <div>Đại diện: <strong>${rep.name}</strong> - Chức vụ: ${rep.title}${rep.note}</div>
    </div>

    <div style="font-weight:bold; margin-top:8pt;">I. KHỐI LƯỢNG, DẢI SỐ SERIAL &amp; KẾT QUẢ KIỂM ĐỊNH CHẤT LƯỢNG:</div>
    <table>
      <thead>
        <tr>
          <th style="width:5%;">TT</th>
          <th style="width:28%;">Tên Thiết bị / Hạng mục</th>
          <th style="width:8%;">ĐVT</th>
          <th style="width:10%;">SL HĐ</th>
          <th style="width:11%;">SL Đợt này</th>
          <th style="width:20%;">Dải Serial / Mã Lô</th>
          <th style="width:18%;">Đánh giá OQC / Kỹ thuật</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
      </tbody>
    </table>

    <div style="margin-top:8pt;">
      <div><strong>Giá trị khối lượng nghiệm thu / bàn giao đợt này:</strong> <strong>${Number(acc.acceptedValue || 0).toLocaleString('vi-VN')} VNĐ</strong></div>
      <div style="font-style:italic;">(Bằng chữ: ${e(numberToVietnameseWords(acc.acceptedValue))})</div>
      <div style="margin-top:6pt;"><strong>II. KẾT LUẬN CỦA HAI BÊN:</strong></div>
      <div>- ${e(acc.notes || `Toàn bộ thiết bị được bàn giao mới 100%, đúng chủng loại, thông số kỹ thuật và đạt tiêu chuẩn xuất xưởng OQC của ${company.id}. Biên bản này là căn cứ pháp lý để hai bên thực hiện thanh toán và bảo hành.`)}</div>
    </div>

    ${renderTwoPartySignaturesHtml(
      contract.partnerPosition,
      contract.partnerRep,
      acc.partyASignature,
      rep.rawTitle,
      rep.rawName,
      partyB,
      company
    )}
  `;
}

export function exportAcceptanceToWord(contract: ERPContract, acc: ContractAcceptance): void {
  const prefix = acc.type === 'HANDOVER' ? 'Bien_Ban_Ban_Giao' : 'Bien_Ban_Nghiem_Thu';
  triggerWordDownload(`${prefix}_${acc.code.replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`, buildAcceptanceHtml(contract, acc));
}

export function printAcceptanceA4(contract: ERPContract, acc: ContractAcceptance): void {
  printHtmlDocument(`Biên bản ${acc.code}`, buildAcceptanceHtml(contract, acc));
}

// 5. GIẤY ĐỀ NGHỊ THANH TOÁN (PAYMENT REQUEST)
export function buildPaymentRequestHtml(contract: ERPContract, pr: ContractPaymentRequest): string {
  const company = getCompanyProfile(contract.entity);
  const partyB = pr.partyBSignature || inheritedPartyBSignature(contract);
  const rep = printedRepresentative(company, partyB);
  const words = pr.amountInWords || numberToVietnameseWords(pr.requestedAmount);

  return `
    ${wrongRepresentativeBanner(company.id, partyB)}${renderNationalHeaderHtml(contract.entity, pr.code, pr.date)}
    <div style="text-align:center; margin:16pt 0;">
      <div style="font-size:16pt; font-weight:bold;">GIẤY ĐỀ NGHỊ THANH TOÁN</div>
      <div style="font-size:12pt; font-weight:bold;">Số: ${e(pr.code)} (Đợt ${Number(pr.batchNumber || 1)} - Hợp đồng số ${e(contract.code)})</div>
    </div>

    <div style="margin-bottom:12pt;">
      <div><strong>Kính gửi:</strong> <strong>Ban Giám đốc &amp; Phòng Tài chính Kế toán - ${e(contract.partnerName)}</strong></div>
      <div>Địa chỉ: ${e(contract.partnerAddress)} | Mã số thuế: ${e(contract.partnerTaxId)}</div>
      <div style="margin-top:6pt;"><strong>Đơn vị đề nghị (Bên thụ hưởng):</strong> <strong>${e(company.upperName)}</strong></div>
      <div>Mã số thuế: ${e(company.taxId)} | Địa chỉ: ${e(company.address)}</div>
      <div>Đại diện pháp luật: <strong>${rep.name}</strong> (${rep.title})${rep.note}</div>
    </div>

    <div style="margin-bottom:10pt; text-align:justify;">
      <div>Căn cứ Hợp đồng kinh tế số <strong>${e(contract.code)}</strong> ký ngày ${e(contract.signDate)} giữa <strong>${e(contract.partnerName)}</strong> và <strong>${e(company.name)}</strong>;</div>
      <div>Căn cứ hồ sơ chứng từ kèm theo: <em>${e(pr.supportingDocs)}</em></div>
      <div style="margin-top:8pt;"><strong>${e(company.name)}</strong> trân trọng đề nghị Quý Công ty thanh toán khoản tiền đợt ${Number(pr.batchNumber || 1)} với chi tiết như sau:</div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:8%;">Đợt</th>
          <th style="width:52%;">Nội dung Đề nghị Thanh toán</th>
          <th style="width:18%;">Hạn thanh toán</th>
          <th style="width:22%;">Số tiền đề nghị (VNĐ)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align:center; font-weight:bold;">Đợt ${Number(pr.batchNumber || 1)}</td>
          <td><strong>${e(pr.milestoneName)}</strong></td>
          <td style="text-align:center;">${e(pr.dueDate)}</td>
          <td style="text-align:right; font-weight:bold; font-size:13pt;">${Number(pr.requestedAmount || 0).toLocaleString('vi-VN')}</td>
        </tr>
      </tbody>
    </table>

    <div style="margin:10pt 0; padding:8pt; border:1pt solid #000000;">
      <div><strong>Số tiền đề nghị thanh toán bằng số:</strong> <span style="font-size:13.5pt; font-weight:bold;">${Number(pr.requestedAmount || 0).toLocaleString('vi-VN')} VNĐ</span></div>
      <div style="margin-top:4pt;"><strong>Số tiền bằng chữ:</strong> <em><strong>${e(words)}</strong></em></div>
    </div>

    <div style="margin-top:10pt;">
      <div style="font-weight:bold; text-transform:uppercase;">THÔNG TIN TÀI KHOẢN THỤ HƯỞNG CỦA BÊN B:</div>
      <div>- Tên tài khoản: <strong>${e(company.upperName)}</strong></div>
      <div>- Số tài khoản: <strong>${e(company.bankAccount)}</strong></div>
      <div>- Ngân hàng: <strong>${e(company.bankName)} - ${e(company.bankBranch)}</strong></div>
      <div>- Nội dung chuyển khoản: <em>Thanh toan Dot ${Number(pr.batchNumber || 1)} HD ${e(contract.code)}</em></div>
    </div>

    ${renderTwoPartySignaturesHtml(
      'Xác nhận phê duyệt thanh toán',
      contract.partnerRep,
      pr.partyASignature,
      rep.rawTitle,
      rep.rawName,
      partyB,
      company
    )}
  `;
}

export function exportPaymentRequestToWord(contract: ERPContract, pr: ContractPaymentRequest): void {
  triggerWordDownload(`De_Nghi_Thanh_Toan_${pr.code.replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`, buildPaymentRequestHtml(contract, pr));
}

export function printPaymentRequestA4(contract: ERPContract, pr: ContractPaymentRequest): void {
  printHtmlDocument(`Đề nghị thanh toán ${pr.code}`, buildPaymentRequestHtml(contract, pr));
}

// 6. BIÊN BẢN THANH LÝ HỢP ĐỒNG (LIQUIDATION)
export function buildLiquidationHtml(contract: ERPContract, liq: ContractLiquidation): string {
  const company = getCompanyProfile(contract.entity);
  const partyB = liq.partyBSignature || inheritedPartyBSignature(contract);
  const rep = printedRepresentative(company, partyB);
  return `
    ${wrongRepresentativeBanner(company.id, partyB)}${renderNationalHeaderHtml(contract.entity, liq.code, liq.date)}
    <div style="text-align:center; margin:16pt 0;">
      <div style="font-size:16pt; font-weight:bold;">BIÊN BẢN THANH LÝ HỢP ĐỒNG KINH TẾ</div>
      <div style="font-size:12pt; font-weight:bold;">Số: ${e(liq.code)} (Thanh lý Hợp đồng số ${e(contract.code)})</div>
    </div>

    <div style="margin-bottom:10pt;">
      <div>Hôm nay, ngày ${e(liq.date)}, căn cứ Hợp đồng kinh tế số <strong>${e(contract.code)}</strong> ký ngày ${e(contract.signDate)}, chúng tôi gồm:</div>
      <div style="margin-top:6pt;"><strong>BÊN A (CHỦ ĐẦU TƯ / KHÁCH HÀNG):</strong> <strong>${e(contract.partnerName)}</strong></div>
      <div>Mã số thuế: ${e(contract.partnerTaxId)} | Địa chỉ: ${e(contract.partnerAddress)}</div>
      <div>Đại diện: <strong>${e(contract.partnerRep)}</strong> - Chức vụ: ${e(contract.partnerPosition)}</div>
      <div style="margin-top:6pt;"><strong>BÊN B (NHÀ THẦU / ĐƠN VỊ CUNG CẤP):</strong> <strong>${e(company.upperName)}</strong></div>
      <div>Mã số thuế: ${e(company.taxId)} | Địa chỉ: ${e(company.address)}</div>
      <div>Đại diện: <strong>${rep.name}</strong> - Chức vụ: ${rep.title}${rep.note}</div>
    </div>

    <div style="font-weight:bold; margin-top:10pt;">ĐIỀU 1. ĐÁNH GIÁ KẾT QUẢ THỰC HIỆN KHỐI LƯỢNG &amp; CHẤT LƯỢNG:</div>
    <div style="margin:6pt 0; text-align:justify;">${e(liq.qualityEvaluation)}</div>

    <div style="font-weight:bold; margin-top:10pt;">ĐIỀU 2. ĐỐI SOÁT GIÁ TRỊ HỢP ĐỒNG - ĐÃ THU - CÔNG NỢ CÒN LẠI:</div>
    <table>
      <thead>
        <tr>
          <th style="width:8%;">TT</th>
          <th style="width:62%;">Chỉ tiêu Đối soát Tài chính Hợp đồng</th>
          <th style="width:30%;">Giá trị (VNĐ)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align:center;">1</td>
          <td>Giá trị Hợp đồng gốc đã ký (${e(contract.code)})</td>
          <td style="text-align:right; font-weight:bold;">${Number(liq.totalContractValue || 0).toLocaleString('vi-VN')}</td>
        </tr>
        <tr>
          <td style="text-align:center;">2</td>
          <td>Tổng giá trị Phụ lục điều chỉnh phát sinh</td>
          <td style="text-align:right;">${Number(liq.totalAnnexAdjustment || 0).toLocaleString('vi-VN')}</td>
        </tr>
        <tr>
          <td style="text-align:center;">3</td>
          <td><strong>Tổng giá trị quyết toán thực hiện Hợp đồng (1 + 2)</strong></td>
          <td style="text-align:right; font-weight:bold;">${Number(liq.finalContractValue || 0).toLocaleString('vi-VN')}</td>
        </tr>
        <tr>
          <td style="text-align:center;">4</td>
          <td>Số tiền Bên A đã thanh toán cho Bên B (Đã thu)</td>
          <td style="text-align:right; font-weight:bold; color:#047857;">${Number(liq.paidAmount || 0).toLocaleString('vi-VN')}</td>
        </tr>
        <tr>
          <td style="text-align:center;">5</td>
          <td><strong>Giá trị công nợ Bên A còn phải thanh toán cho Bên B (3 - 4)</strong></td>
          <td style="text-align:right; font-weight:bold; font-size:13pt; color:#b91c1c;">${Number(liq.remainingAmount || 0).toLocaleString('vi-VN')}</td>
        </tr>
      </tbody>
    </table>

    <div style="margin:6pt 0; font-style:italic;">
      <strong>Số tiền còn phải thanh toán bằng chữ:</strong> ${e(numberToVietnameseWords(liq.remainingAmount))}
    </div>

    <div style="margin-top:10pt; text-align:justify;">
      <div><strong>ĐIỀU 3. ĐIỀU KHOẢN THANH TOÁN CÔNG NỢ CÒN LẠI (PAYMENT TERMS):</strong></div>
      <div style="margin:4pt 0;">- ${e(liq.paymentTerms)}</div>
      <div>- Tài khoản nhận thanh toán của Bên B: <strong>${e(company.bankAccount)}</strong> - ${e(company.bankName)} (${e(company.bankBranch)}).</div>
      <div style="margin-top:6pt;"><strong>ĐIỀU 4. CAM KẾT BẢO HÀNH SAU THANH LÝ:</strong></div>
      <div>- ${e(liq.warrantyCommitment)}</div>
    </div>

    ${renderTwoPartySignaturesHtml(
      contract.partnerPosition,
      contract.partnerRep,
      liq.partyASignature,
      rep.rawTitle,
      rep.rawName,
      partyB,
      company
    )}
  `;
}

export function exportLiquidationToWord(contract: ERPContract, liq: ContractLiquidation): void {
  triggerWordDownload(`Thanh_Ly_Hop_Dong_${liq.code.replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`, buildLiquidationHtml(contract, liq));
}

export function printLiquidationA4(contract: ERPContract, liq: ContractLiquidation): void {
  printHtmlDocument(`Biên bản thanh lý ${liq.code}`, buildLiquidationHtml(contract, liq));
}

// 7. BIÊN BẢN BÀN GIAO TÀI SẢN & THIẾT BỊ (ASSET HANDOVER A4)
export function buildAssetHandoverHtml(asset: ERPAsset, record?: AssetAssignmentRecord): string {
  const company = getCompanyProfile(asset.entity);
  const latestRecord: AssetAssignmentRecord = record ||
    asset.assignmentHistory[0] || {
      id: 'ah-now',
      handoverCode: `BBBG-TS-${asset.assetCode}`,
      date: new Date().toLocaleDateString('vi-VN'),
      fromPerson: `Phòng Hành chính - Quản trị Thiết bị ${company.id}`,
      toPerson: asset.holderName,
      toPosition: asset.holderPosition,
      toDepartment: asset.holderDept,
      location: asset.location,
      condition: 'Hoạt động tốt 100%, đầy đủ phụ kiện & tem QR định danh',
      purpose: 'Cấp phát phục vụ công tác chuyên môn R&D / Sản xuất'
    };
  const partyB = latestRecord.giverSignature;
  const rep = printedRepresentative(company, partyB);

  return `
    ${wrongRepresentativeBanner(company.id, partyB)}${renderNationalHeaderHtml(asset.entity, latestRecord.handoverCode, latestRecord.date)}
    <div style="text-align:center; margin:16pt 0;">
      <div style="font-size:16pt; font-weight:bold;">BIÊN BẢN BÀN GIAO &amp; CẤP PHÁT TÀI SẢN THIẾT BỊ</div>
      <div style="font-size:12pt; font-weight:bold;">Số chứng từ: ${e(latestRecord.handoverCode)}</div>
    </div>

    <div style="margin-bottom:10pt;">
      <div><strong>Đơn vị quản lý tài sản:</strong> <strong>${e(company.upperName)}</strong> (MST: ${e(company.taxId)})</div>
      <div>Địa chỉ: ${e(company.address)}</div>
      <div style="margin-top:6pt;"><strong>I. BÊN BÀN GIAO (BÊN GIAO):</strong> ${e(latestRecord.fromPerson)}</div>
      <div>Đại diện phê duyệt: <strong>${rep.name}</strong> - Chức vụ: ${rep.title}${rep.note}</div>
      <div style="margin-top:6pt;"><strong>II. BÊN NHẬN BÀN GIAO (NHÂN SỰ SỬ DỤNG):</strong></div>
      <div>Họ và tên: <strong>${e(latestRecord.toPerson)}</strong> | Chức vụ: <strong>${e(latestRecord.toPosition)}</strong></div>
      <div>Bộ phận / Phòng ban: <strong>${e(latestRecord.toDepartment)}</strong> | Vị trí đặt thiết bị: ${e(latestRecord.location)}</div>
    </div>

    <div style="font-weight:bold; margin-top:10pt;">III. THÔNG TIN CHI TIẾT TÀI SẢN / THIẾT BỊ BÀN GIAO:</div>
    <table>
      <thead>
        <tr>
          <th style="width:16%;">Mã Tài Sản (QR)</th>
          <th style="width:32%;">Tên Tài Sản / Thiết Bị</th>
          <th style="width:18%;">Model / Serial</th>
          <th style="width:16%;">Nguyên giá (VNĐ)</th>
          <th style="width:18%;">Tình trạng &amp; Bảo hành</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align:center; font-weight:bold;">${e(asset.assetCode)}</td>
          <td><strong>${e(asset.name)}</strong><br/><span style="font-size:10.5pt;">${e(asset.specsSummary)}</span></td>
          <td>Model: ${e(asset.model)}<br/>S/N: <code>${e(asset.serialNumber)}</code></td>
          <td style="text-align:right; font-weight:bold;">${Number(asset.value || 0).toLocaleString('vi-VN')}</td>
          <td>${e(latestRecord.condition)}<br/>BH đến: ${e(asset.warrantyUntil)}</td>
        </tr>
      </tbody>
    </table>

    <div style="margin-top:10pt; text-align:justify;">
      <div><strong>IV. MỤC ĐÍCH SỬ DỤNG &amp; CAM KẾT BẢO QUẢN:</strong></div>
      <div>- Mục đích cấp phát: ${e(latestRecord.purpose)}.</div>
      <div>- Nhân sự nhận bàn giao có trách nhiệm quản lý, vận hành thiết bị đúng quy trình SOP, giữ nguyên tem Mã QR định danh <strong>${e(asset.assetCode)}</strong> trên thân máy và thực hiện hiệu chuẩn định kỳ.</div>
    </div>

    ${renderTwoPartySignaturesHtml(
      'Người nhận bàn giao tài sản',
      latestRecord.toPerson,
      latestRecord.receiverSignature,
      `Đại diện Bên giao / Quản trị Tài sản ${company.id}`,
      rep.rawName,
      partyB,
      company
    )}
  `;
}

export function exportAssetHandoverToWord(asset: ERPAsset, record?: AssetAssignmentRecord): void {
  triggerWordDownload(`Bien_Ban_Ban_Giao_Tai_San_${asset.assetCode.replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`, buildAssetHandoverHtml(asset, record));
}

export function printAssetHandoverA4(asset: ERPAsset, record?: AssetAssignmentRecord): void {
  printHtmlDocument(`Biên bản bàn giao tài sản ${asset.assetCode}`, buildAssetHandoverHtml(asset, record));
}
