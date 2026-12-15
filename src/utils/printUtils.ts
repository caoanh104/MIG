/**
 * TIỆN ÍCH IN ẤN CHUẨN KHỔ GIẤY A4 KHÔNG LỖI (printCleanElement & printHtmlDocument)
 * Đảm bảo in qua iframe ẩn độc lập chuẩn khổ giấy A4, phông chữ Times New Roman sắc nét,
 * không bị cắt trang bởi thanh cuộn modal và không bị dính nền tối giao diện.
 */

import { escapeHtmlStrict } from '../config/company';

const EVENT_HANDLER = /on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi;

function stripEventHandlers(fragment: string): string {
  return fragment.replace(EVENT_HANDLER, '');
}

/** Đọc một thẻ từ `<`. Dấu > trong chuỗi có ngoặc không kết thúc thẻ. */
function readTag(html: string, start: number): { end: number; closed: boolean } {
  let quote: '"' | "'" | null = null;
  for (let i = start + 1; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '>') return { end: i + 1, closed: true };
  }
  return { end: html.length, closed: false };
}

function stripHandlersInTag(tag: string): string {
  let out = '';
  let quote: '"' | "'" | null = null;
  let quoted = '';
  for (let i = 0; i < tag.length; i += 1) {
    const ch = tag[i];
    if (quote) {
      if (ch === quote) {
        out += (quoted.includes('<') ? stripEventHandlers(quoted) : quoted) + ch;
        quoted = '';
        quote = null;
      } else {
        quoted += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    const prev = i === 0 ? '<' : tag[i - 1];
    if (/[\s/"'<]/.test(prev)) {
      const match = /^on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/i.exec(tag.slice(i));
      if (match) {
        i += match[0].length - 1;
        continue;
      }
    }
    out += ch;
  }
  if (quoted) out += quoted.includes('<') ? stripEventHandlers(quoted) : quoted;
  return out;
}

/**
 * Bỏ script (kể cả không đóng), thuộc tính sự kiện, và thẻ chưa đóng.
 * Dấu > trong thuộc tính có ngoặc không cắt thẻ. `srcdoc` có HTML bên trong cũng bị gỡ handler.
 * Chữ ngoài thẻ, ví dụ "online = 2", giữ nguyên.
 */
export function sanitizePrintHtml(html: string): string {
  let out = '';
  let i = 0;
  while (i < html.length) {
    const start = html.indexOf('<', i);
    if (start < 0) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, start);
    const { end, closed } = readTag(html, start);
    const tag = html.slice(start, end);
    if (!closed) {
      out += escapeHtmlStrict(tag);
      break;
    }
    if (/^<\s*script\b/i.test(tag)) {
      const close = /<\s*\/\s*script\s*>/i.exec(html.slice(end));
      if (!close) break;
      i = end + close.index + close[0].length;
      continue;
    }
    out += stripHandlersInTag(tag);
    i = end;
  }
  return out;
}

export function printHtmlDocument(title: string, bodyHtml: string): void {
  const existingFrame = document.getElementById('mig-clean-print-iframe');
  if (existingFrame) {
    existingFrame.remove();
  }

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

  const safeTitle = escapeHtmlStrict(title);
  const safeBody = sanitizePrintHtml(bodyHtml);

  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 15mm 15mm 18mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: "Times New Roman", Times, serif;
      font-size: 13pt;
      line-height: 1.45;
    }
    .a4-container {
      width: 100%;
      max-width: 190mm;
      margin: 0 auto;
      background: #ffffff !important;
      color: #000000 !important;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
      page-break-inside: auto;
    }
    tr {
      page-break-inside: avoid;
      page-break-after: auto;
    }
    th, td {
      border: 1px solid #1e293b;
      padding: 6px 8px;
      font-size: 11.5pt;
      vertical-align: top;
    }
    th {
      background-color: #f1f5f9 !important;
      font-weight: bold;
      text-align: center;
    }
    .no-border, .no-border td, .no-border th {
      border: none !important;
    }
    .signature-grid {
      display: table;
      width: 100%;
      margin-top: 24px;
      page-break-inside: avoid;
    }
    .signature-col {
      display: table-cell;
      width: 50%;
      text-align: center;
      vertical-align: top;
      padding: 0 10px;
    }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .text-left { text-align: left; }
    .font-bold { font-weight: bold; }
    .italic { font-style: italic; }
    .uppercase { text-transform: uppercase; }
    img {
      max-width: 100%;
      height: auto;
    }
  </style>
</head>
<body>
  <div class="a4-container">
    ${safeBody}
  </div>
</body>
</html>`);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
  }, 350);
}

/**
 * In trực tiếp nội dung của một phần tử DOM theo chuẩn A4 sạch sẽ
 */
export function printCleanElement(elementIdOrRef: string | HTMLElement | null, documentTitle: string = 'Van_Ban_MIG_A4'): void {
  const el =
    typeof elementIdOrRef === 'string'
      ? document.getElementById(elementIdOrRef)
      : elementIdOrRef;

  if (!el) {
    console.warn('printCleanElement: Không tìm thấy phần tử cần in.');
    return;
  }

  printHtmlDocument(documentTitle, el.innerHTML);
}
