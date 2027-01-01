import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) before exporting to Excel/CSV.
 */
export function sanitizeSpreadsheetCell(val) {
  if (val === null || val === undefined) return '-';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function exportToExcel({ rows, columns, sheetName = 'Laporan', fileName = 'dbpulse-report.xlsx' }) {
  const data = rows.map((row) => {
    const obj = {};
    for (const col of columns) {
      const raw = typeof col.accessor === 'function' ? col.accessor(row) : row[col.key] ?? '-';
      obj[col.label] = sanitizeSpreadsheetCell(raw);
    }
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export function exportToPdf({ title, subtitle, columns, rows, fileName = 'dbpulse-report.pdf' }) {
  const doc = new jsPDF({ orientation: columns.length > 5 ? 'landscape' : 'portrait' });
  doc.setFontSize(16);
  doc.setTextColor(18, 59, 50);
  doc.text(String(title || 'Laporan DBPulse'), 14, 18);

  if (subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(86, 101, 94);
    doc.text(String(subtitle), 14, 25);
  }

  autoTable(doc, {
    startY: subtitle ? 30 : 24,
    head: [columns.map((c) => c.label)],
    body: rows.map((row) =>
      columns.map((col) => {
        const val = typeof col.accessor === 'function' ? col.accessor(row) : row[col.key];
        return val === null || val === undefined || val === '' ? '-' : String(val);
      })
    ),
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [18, 59, 50], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [247, 249, 248] },
  });

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}
