import type { CaseSummary } from '@insurance-os/contracts';
import { HOSPITAL_STATUS } from '@/features/intake/status';

// A cell starting with = + - @ is run as a formula by spreadsheet programs.
// Patient names and case data come from typed input, so neutralise them.
function cell(value: string | number | null): string {
  let s = value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function downloadCasesCsv(cases: CaseSummary[], filename: string) {
  const header = ['Case number', 'Patient', 'UHID', 'Insurer / TPA', 'Status', 'Requested', 'Approved', 'Final bill', 'Settled', 'Open queries', 'Opened'];
  const rows = cases.map((c) => [
    c.caseNumber, c.patient.fullName, c.patient.uhid, c.payer.name, HOSPITAL_STATUS[c.state].label,
    c.estimatedAmount, c.approvedAmount, c.finalBillAmount, c.settledAmount, c.openQueryCount, c.openedAt.slice(0, 10),
  ]);
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');

  // BOM so Excel reads the file as UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
