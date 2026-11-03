export function downloadCsv(filename: string, rows: Array<Array<string | number>>): void {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          let text = String(cell ?? '');
          // Chống chèn công thức (CSV/formula injection): dữ liệu do khách nhập như
          // "=HYPERLINK(...)" sẽ bị Excel/Sheets thực thi khi mở file nếu không vô hiệu hóa.
          if (typeof cell === 'string' && /^[=+\-@\t\r]/.test(text)) {
            text = `'${text}`;
          }
          return `"${text.replace(/"/g, '""')}"`;
        })
        .join(',')
    )
    .join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function todayVi(): string {
  return new Date().toLocaleDateString('vi-VN');
}
