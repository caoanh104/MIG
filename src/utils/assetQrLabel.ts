import { escapeHtmlStrict } from '../config/company';

export interface AssetQrLabelInput {
  companyName: string;
  entity: string;
  assetCode: string;
  name: string;
  /** SVG do thư viện QR tạo, không phải chữ người dùng gõ. */
  qrSvg: string;
}

const e = escapeHtmlStrict;

/** Tem QR. Mọi chữ lấy từ hồ sơ tài sản đều được escape trước khi in. */
export function buildAssetQrLabelHtml(input: AssetQrLabelInput): string {
  return `
      <div style="border:2px solid #0f172a; border-radius:10px; padding:16px; max-width:440px; margin:20px auto; font-family:Arial, sans-serif;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:12px;">
          <div>
            <div style="font-weight:900; font-size:13pt; color:#1e3a8a;">${e(input.companyName)}</div>
            <div style="font-size:9.5pt; color:#334155;">TEM ĐỊNH DANH &amp; TRUY XUẤT TÀI SẢN MÃ QR</div>
          </div>
          <div style="font-family:monospace; font-weight:bold; font-size:11pt; background:#0f172a; color:#fff; padding:4px 8px; border-radius:4px;">
            ${e(input.entity)}
          </div>
        </div>
        <table class="no-border" style="width:100%; border:none; margin:0;">
          <tr class="no-border">
            <td class="no-border" style="width:160px; text-align:center; vertical-align:middle; border:none;">
              ${input.qrSvg}
              <div style="font-family:monospace; font-size:9pt; font-weight:bold; margin-top:4px;">Quét QR Kiểm Tra</div>
            </td>
            <td class="no-border" style="vertical-align:top; padding-left:12px; border:none; font-size:10.5pt;">
              <div style="margin-bottom:6px;">Mã tài sản: <strong style="font-family:monospace; font-size:12pt;">${e(input.assetCode)}</strong></div>
              <div style="margin-bottom:6px;">Tên thiết bị: <strong>${e(input.name)}</strong></div>
            </td>
          </tr>
        </table>
      </div>
    `;
}
