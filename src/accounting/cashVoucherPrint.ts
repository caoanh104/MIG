import { escapeHtmlStrict } from '../config/company';
import { formatExchangeRate, formatVoucherAmount, VOUCHER_FORM_CITATION, type CashVoucher } from './cashVoucher';

const e = escapeHtmlStrict;

function accountCell(code: string, name: string): string {
  if (!code) return 'Chưa định khoản';
  return name ? `${e(code)} — ${e(name)}` : e(code);
}

/** HTML phiếu thu / phiếu chi khổ A4. Mọi chuỗi lấy từ phiếu đều được escape. */
export function buildCashVoucherHtml(voucher: CashVoucher): string {
  const lines = voucher.lines
    .map(
      (line) => `<tr>
        <td style="width:48mm;font-weight:bold;vertical-align:top;padding:2px 8px 2px 0;">${e(line.label)}</td>
        <td style="vertical-align:top;padding:2px 0;">: ${e(line.value)}</td>
      </tr>`
    )
    .join('');
  const signs = voucher.signatures
    .map(
      (sign) => `<td style="width:20%;text-align:center;vertical-align:top;padding:0 4px;">
        <div style="font-weight:bold;">${e(sign.title)}</div>
        <div style="font-style:italic;font-size:11pt;">(Ký, họ tên)</div>
        <div style="height:68px;"></div>
        <div style="font-weight:bold;">${e(sign.name)}</div>
      </td>`
    )
    .join('');
  const rate = e(formatExchangeRate(voucher.posting.exchangeRate));

  return `<style>
    .voucher-head td { font-size: 12pt; vertical-align: top; }
    .voucher-title { text-align: center; font-size: 20pt; font-weight: bold; letter-spacing: 1px; margin: 10px 0 0; }
    .voucher-center { text-align: center; margin: 2px 0; }
    .voucher-note { margin: 12px 0 4px; }
    .posting td, .posting th { font-size: 11pt; text-align: center; }
  </style>
  <table class="no-border voucher-head">
    <tr>
      <td style="width:62%;">
        <div style="font-weight:bold;">${e(voucher.companyName)}</div>
        <div>Địa chỉ: ${e(voucher.companyAddress)}</div>
        <div>Mã số thuế: ${e(voucher.taxId)} · Pháp nhân: ${e(voucher.entity)}</div>
      </td>
      <td style="width:38%;text-align:right;">
        <div style="font-weight:bold;">Mẫu số: ${e(voucher.formCode)}</div>
        <div style="font-style:italic;font-size:10.5pt;">${e(VOUCHER_FORM_CITATION)}</div>
      </td>
    </tr>
  </table>
  <h1 class="voucher-title">${e(voucher.title)}</h1>
  <p class="voucher-center" style="font-style:italic;">${e(voucher.dateText)}</p>
  <p class="voucher-center" style="font-weight:bold;">Số: ${e(voucher.voucherNo)}</p>
  <table class="no-border">${lines}</table>
  <table class="posting">
    <thead>
      <tr>
        <th>TK Nợ</th>
        <th>TK Có</th>
        <th>Số tiền</th>
        <th>Loại tiền</th>
        <th>Tỷ giá</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${accountCell(voucher.posting.debitAccount, voucher.posting.debitName)}</td>
        <td>${accountCell(voucher.posting.creditAccount, voucher.posting.creditName)}</td>
        <td>${e(formatVoucherAmount(voucher.posting.amount, voucher.posting.currency))}</td>
        <td>${e(voucher.posting.currency)}</td>
        <td>${rate}</td>
      </tr>
    </tbody>
  </table>
  <p class="voucher-note">${e(voucher.receivedLine)}</p>
  <p style="text-align:right;font-style:italic;margin:8px 0 0;">${e(voucher.dateText)}</p>
  <table class="no-border" style="margin-top:8px;page-break-inside:avoid;">
    <tr>${signs}</tr>
  </table>`;
}

/**
 * Tài liệu in của riêng phiếu. Không đi qua bộ lọc chung của printHtmlDocument,
 * vì bộ lọc đó xóa mọi đoạn on…= kể cả chữ thường như "online = 2".
 * Nội dung đã được escapeHtmlStrict ở buildCashVoucherHtml.
 */
export function cashVoucherDocumentHtml(title: string, bodyHtml: string): string {
  const safeTitle = escapeHtmlStrict(title);
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    @page { size: A4 portrait; margin: 15mm 15mm 15mm 18mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; background: #ffffff; color: #000000;
      font-family: "Times New Roman", Times, serif; font-size: 13pt; line-height: 1.45;
    }
    .a4-container { width: 100%; max-width: 190mm; margin: 0 auto; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; }
    th, td { border: 1px solid #1e293b; padding: 6px 8px; font-size: 11.5pt; vertical-align: top; }
    th { background-color: #f1f5f9; font-weight: bold; text-align: center; }
    .no-border, .no-border td, .no-border th { border: none !important; }
  </style>
</head>
<body>
  <div class="a4-container">
    ${bodyHtml}
  </div>
</body>
</html>`;
}

export function printCashVoucher(voucher: CashVoucher): void {
  if (typeof document === 'undefined') return;
  const existingFrame = document.getElementById('mig-clean-print-iframe');
  if (existingFrame) existingFrame.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'mig-clean-print-iframe';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) return;
  const bodyHtml = buildCashVoucherHtml(voucher);
  doc.open();
  doc.write(cashVoucherDocumentHtml(`${voucher.title} ${voucher.voucherNo}`, bodyHtml));
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
  }, 350);
}
