import { escapeHtmlStrict, getCompanyProfile } from '../config/company';
import type { XlsxRow } from './xlsxExport';
import { claimTotal, formatVnd, statusLabel, type OfficeDoc } from './officeAdmin';

function e(value: unknown): string {
  return escapeHtmlStrict(value);
}

function when(value: string): string {
  return value ? value.replace('T', ' ') : '—';
}

function shell(title: string, inner: string): string {
  return `<h1 class="text-center uppercase" style="font-size:16pt;margin:0 0 4px">${e(title)}</h1>${inner}`;
}

/** Giấy đi đường khổ A4. Chưa duyệt thì in dòng trạng thái, không biến thành giấy đã ký. */
export function travelOrderHtml(doc: OfficeDoc): string {
  const company = getCompanyProfile(doc.entity);
  const approved = doc.status === 'APPROVED' || doc.status === 'CHUYEN_KE_TOAN';
  return shell('Giấy đi đường', `
    <p class="text-center font-bold" style="margin:0">${e(company.upperName)}</p>
    <p class="text-center italic" style="margin:0 0 8px">Độc lập - Tự do - Hạnh phúc</p>
    <p class="text-center" style="margin:0 0 12px">Số: ${e(doc.id)}</p>
    ${approved ? '' : `<p class="text-center font-bold">(${e(statusLabel(doc.status))} — chưa có hiệu lực)</p>`}
    <table class="no-border">
      <tr><td style="width:34%"><strong>Người đi</strong></td><td>${e(doc.title || doc.ownerName)}</td></tr>
      <tr><td><strong>Pháp nhân</strong></td><td>${e(company.shortName)} — ${e(doc.departmentName)}</td></tr>
      <tr><td><strong>Nơi đến</strong></td><td>${e(doc.destination)}</td></tr>
      <tr><td><strong>Thời gian</strong></td><td>${e(when(doc.startsAt))} đến ${e(when(doc.endsAt))}</td></tr>
      <tr><td><strong>Mục đích</strong></td><td>${e(doc.purpose)}</td></tr>
      <tr><td><strong>Phương tiện</strong></td><td>${e(doc.transport)}</td></tr>
      <tr><td><strong>Dự toán chi phí</strong></td><td>${e(formatVnd(doc.totalVnd))}</td></tr>
      <tr><td><strong>Ghi chú</strong></td><td>${e(doc.note || doc.body)}</td></tr>
    </table>
    <div class="signature-grid">
      <div class="signature-col"><strong>Người đề nghị</strong><p class="italic">Ký, ghi rõ họ tên</p><p style="margin-top:48px">${e(doc.ownerName)}</p></div>
      <div class="signature-col"><strong>Phê duyệt</strong><p class="italic">Hành chính / Ban Giám đốc</p><p style="margin-top:48px">${approved ? e(statusLabel(doc.status)) : ''}</p></div>
    </div>
  `);
}

/** Bảng thanh toán công tác phí. Không hạch toán sổ kế toán. */
export function claimSheetHtml(doc: OfficeDoc): string {
  const company = getCompanyProfile(doc.entity);
  const rows = doc.lines.filter((line) => line.label.trim());
  const body = rows.map((line, index) => `<tr><td class="text-center">${index + 1}</td><td>${e(line.label)}</td><td class="text-right">${e(formatVnd(line.amountVnd))}</td></tr>`).join('');
  return shell('Đề nghị thanh toán công tác phí', `
    <p class="text-center font-bold" style="margin:0">${e(company.upperName)}</p>
    <p class="text-center" style="margin:0 0 8px">${e(doc.title)} — ${e(statusLabel(doc.status))}</p>
    <p>Nơi đến: <strong>${e(doc.destination || '—')}</strong>. Thời gian: ${e(when(doc.startsAt))} đến ${e(when(doc.endsAt))}.</p>
    <p class="italic">Phiếu này chỉ chuyển Phòng Kế toán theo dõi. Không ghi sổ kế toán từ phân hệ này.</p>
    <table>
      <thead><tr><th>STT</th><th>Nội dung</th><th>Số tiền</th></tr></thead>
      <tbody>${body}<tr><td></td><td class="font-bold">Tổng cộng</td><td class="text-right font-bold">${e(formatVnd(claimTotal(rows)))}</td></tr></tbody>
    </table>
    <div class="signature-grid">
      <div class="signature-col"><strong>Người đề nghị</strong><p style="margin-top:48px">${e(doc.ownerName)}</p></div>
      <div class="signature-col"><strong>Phê duyệt</strong><p style="margin-top:48px">${e(statusLabel(doc.status))}</p></div>
    </div>
  `);
}

export function claimExcelRows(doc: OfficeDoc): XlsxRow[] {
  const company = getCompanyProfile(doc.entity);
  const rows: XlsxRow[] = [
    [company.upperName],
    ['Đề nghị thanh toán công tác phí'],
    ['Không ghi sổ kế toán — chỉ chuyển Phòng Kế toán'],
    [],
    ['Người đề nghị', doc.ownerName],
    ['Tiêu đề', doc.title],
    ['Nơi đến', doc.destination],
    ['Từ', doc.startsAt],
    ['Đến', doc.endsAt],
    ['Trạng thái', statusLabel(doc.status)],
    [],
    ['STT', 'Nội dung', 'Số tiền (đồng)'],
  ];
  doc.lines.filter((line) => line.label.trim()).forEach((line, index) => {
    rows.push([index + 1, line.label, Math.round(line.amountVnd)]);
  });
  rows.push(['', 'Tổng cộng', claimTotal(doc.lines)]);
  return rows;
}

export function minutesHtml(doc: OfficeDoc): string {
  const company = getCompanyProfile(doc.entity);
  const people = doc.body || doc.participantUids.join(', ');
  const tasks = doc.conclusions.filter((row) => row.text.trim()).map((row, index) => (
    `<tr><td class="text-center">${index + 1}</td><td>${e(row.text)}</td><td>${e(row.assigneeName)}</td><td>${e(row.deadline)}</td></tr>`
  )).join('');
  return shell('Biên bản họp', `
    <p class="text-center font-bold" style="margin:0">${e(company.upperName)}</p>
    <p><strong>Cuộc họp:</strong> ${e(doc.title)}</p>
    <p><strong>Thời gian:</strong> ${e(when(doc.startsAt))} đến ${e(when(doc.endsAt))}</p>
    <p><strong>Địa điểm:</strong> ${e(doc.roomId || doc.onlineLink || '—')}</p>
    <p><strong>Chủ trì:</strong> ${e(doc.chairName)}</p>
    <p><strong>Thành phần:</strong> ${e(people)}</p>
    <p><strong>Nội dung / chương trình:</strong> ${e(doc.agenda)}</p>
    <p><strong>Diễn biến và kết luận:</strong></p>
    <p>${e(doc.minutes)}</p>
    ${tasks ? `<table><thead><tr><th>STT</th><th>Việc phát sinh</th><th>Người thực hiện</th><th>Hạn</th></tr></thead><tbody>${tasks}</tbody></table>` : ''}
  `);
}
