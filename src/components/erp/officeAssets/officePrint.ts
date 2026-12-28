import { escapeHtmlStrict, getCompanyProfile } from '../../../config/company';
import { printHtmlDocument } from '../../../utils/printUtils';
import { exportAssetHandoverToWord, printAssetHandoverA4 } from '../../../utils/wordExportUtils';
import type { AssetAssignmentRecord, ERPAsset } from '../../../types/erp';
import { movementLabel, stockResultLabel, stockSummary, type OfficeDoc } from '../../../utils/officeAssets';
import { officeAssetVisibleDeptName } from '../../../utils/officeAssetDept';

const e = escapeHtmlStrict;

export function buildMovementHtml(asset: ERPAsset, record: AssetAssignmentRecord): string {
  const company = getCompanyProfile(asset.entity);
  const kind = record.movementKind === 'THU_HOI' || record.movementKind === 'DIEU_CHUYEN' ? record.movementKind : 'CAP_PHAT';
  const heading = kind === 'THU_HOI'
    ? 'BIÊN BẢN THU HỒI TÀI SẢN'
    : kind === 'DIEU_CHUYEN'
      ? 'BIÊN BẢN ĐIỀU CHUYỂN TÀI SẢN GIỮA PHÒNG'
      : 'BIÊN BẢN CẤP PHÁT TÀI SẢN';
  return `
    <div class="text-center">
      <div class="font-bold">${e(company.upperName)}</div>
      <div>MST: ${e(company.taxId)} · ${e(company.address)}</div>
      <h1 class="font-bold" style="font-size:16pt;margin:14pt 0 4pt;">${heading}</h1>
      <div>Số: ${e(record.handoverCode)} · Ngày: ${e(record.date)} · Pháp nhân: ${e(asset.entity)}</div>
    </div>
    <p><strong>Bên giao:</strong> ${e(record.fromPerson)} — ${e(officeAssetVisibleDeptName('', record.fromDepartment || asset.holderDept || ''))}</p>
    <p><strong>Bên nhận:</strong> ${e(record.toPerson)} ${record.toPosition ? `(${e(record.toPosition)})` : ''} — ${e(officeAssetVisibleDeptName('', record.toDepartment))}</p>
    <p><strong>Vị trí mới:</strong> ${e(record.location)}${record.room ? ` · Phòng: ${e(record.room)}` : ''}</p>
    <table>
      <thead>
        <tr><th>Mã</th><th>Tên tài sản</th><th>Nguyên giá</th><th>Tình trạng</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>${e(asset.assetCode)}</td>
          <td>${e(asset.name)}</td>
          <td class="text-right">${Number(asset.value || 0).toLocaleString('vi-VN')}</td>
          <td>${e(record.condition)}</td>
        </tr>
      </tbody>
    </table>
    <p><strong>Lý do:</strong> ${e(record.purpose)}</p>
    <table class="no-border">
      <tr>
        <td class="no-border text-center"><strong>BÊN GIAO</strong><div style="height:72px;"></div>${e(record.fromPerson)}</td>
        <td class="no-border text-center"><strong>BÊN NHẬN</strong><div style="height:72px;"></div>${e(record.toPerson)}</td>
        <td class="no-border text-center"><strong>HÀNH CHÍNH - NHÂN SỰ</strong><div style="height:72px;"></div></td>
      </tr>
    </table>
  `;
}

export function buildStocktakeHtml(doc: OfficeDoc, companyName: string, printedOn: string): string {
  const summary = stockSummary(doc.lines || []);
  const rows = (doc.lines || []).map((line, index) => `
    <tr>
      <td class="text-center">${index + 1}</td>
      <td>${e(line.assetCode)}</td>
      <td>${e(line.name)}</td>
      <td>${e(stockResultLabel(line.result))}</td>
      <td>${e(line.note)}</td>
    </tr>
  `).join('');
  return `
    <div class="text-center">
      <div class="font-bold">${e(companyName)}</div>
      <h1 class="font-bold" style="font-size:16pt;margin:14pt 0 4pt;">BIÊN BẢN KIỂM KÊ TÀI SẢN</h1>
      <div>${e(doc.title)} · ${e(doc.entity)} · ${e(doc.departmentName || 'Toàn pháp nhân')}</div>
      <div>Ngày in: ${e(printedOn)}</div>
    </div>
    <p>Đủ: <strong>${summary.DU}</strong> · Thừa: <strong>${summary.THUA}</strong> · Thiếu: <strong>${summary.THIEU}</strong> · Hỏng: <strong>${summary.HONG}</strong></p>
    <table>
      <thead><tr><th>STT</th><th>Mã</th><th>Tên</th><th>Kết quả</th><th>Ghi chú</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5">Không có dòng nào.</td></tr>'}</tbody>
    </table>
    <table class="no-border">
      <tr>
        <td class="no-border text-center"><strong>NGƯỜI KIỂM KÊ</strong><div style="height:72px;"></div>${e(doc.ownerName)}</td>
        <td class="no-border text-center"><strong>PHỤ TRÁCH PHÒNG</strong><div style="height:72px;"></div></td>
        <td class="no-border text-center"><strong>HÀNH CHÍNH - NHÂN SỰ</strong><div style="height:72px;"></div></td>
      </tr>
    </table>
  `;
}

/** Bản in cấp phát văn phòng hiện Văn phòng thay cho tên phòng cũ. Không đổi bản ghi đã lưu. */
export function officePrintRecord(record: AssetAssignmentRecord): AssetAssignmentRecord {
  return {
    ...record,
    fromDepartment: record.fromDepartment ? officeAssetVisibleDeptName('', record.fromDepartment) : record.fromDepartment,
    toDepartment: officeAssetVisibleDeptName('', record.toDepartment),
  };
}

export function printMovementA4(asset: ERPAsset, record?: AssetAssignmentRecord): void {
  const chosen = record || asset.assignmentHistory?.[0];
  const shown = chosen ? officePrintRecord(chosen) : chosen;
  if (shown?.movementKind === 'THU_HOI' || shown?.movementKind === 'DIEU_CHUYEN') {
    printHtmlDocument(
      `Biên bản ${movementLabel(shown.movementKind)} ${asset.assetCode}`,
      buildMovementHtml(asset, shown),
    );
    return;
  }
  printAssetHandoverA4(asset, shown);
}

export function downloadMovementWord(asset: ERPAsset, record?: AssetAssignmentRecord): void {
  const chosen = record || asset.assignmentHistory?.[0];
  const shown = chosen ? officePrintRecord(chosen) : chosen;
  if (shown?.movementKind === 'THU_HOI' || shown?.movementKind === 'DIEU_CHUYEN') {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${buildMovementHtml(asset, shown)}</body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'application/msword' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Bien_ban_${shown.movementKind}_${asset.assetCode}.doc`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return;
  }
  exportAssetHandoverToWord(asset, shown);
}

export function printStocktakeA4(doc: OfficeDoc): void {
  const company = getCompanyProfile(doc.entity);
  printHtmlDocument(
    `Biên bản kiểm kê ${doc.title}`,
    buildStocktakeHtml(doc, company.upperName, new Date().toLocaleDateString('vi-VN')),
  );
}
