import * as XLSX from 'xlsx';

export function exportRowsToExcel<T extends Record<string, unknown>>(
  rows: T[],
  filename: string,
  sheetName = 'Report',
): void {
  const safeSheet = sheetName.slice(0, 31).replace(/[\\/?*[\]]/g, '_');
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet || 'Report');

  // Auto-size columns reasonably
  if (rows.length > 0) {
    const keys = Object.keys(rows[0]);
    worksheet['!cols'] = keys.map((key) => {
      const maxLen = Math.max(
        key.length,
        ...rows.slice(0, 200).map((r) => String(r[key] ?? '').length),
      );
      return { wch: Math.min(Math.max(maxLen + 3, 12), 48) };
    });
  }

  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(workbook, finalName);
}

export function excelColLetter(zeroBasedIdx: number): string {
  let n = zeroBasedIdx;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}
