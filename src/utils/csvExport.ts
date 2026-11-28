/**
 * Pure CSV export utilities & Design System catalog for Dry Ground Recovery.
 * Neutralizes spreadsheet formula injection (CSV/Excel DDE safeguard) and follows RFC-4180 quoting.
 */

export interface ResidentActivityExportRow {
  residentId: number;
  residentName: string;
  houseName: string;
  bedLabel: string;
  moveInDate: string;
  status: string;
  employmentStatus: string;
  sponsorName: string;
  weeklyCheckinSubmitted: boolean;
  meetingsLogged: number;
  meetingsVerified: number;
  verificationRatePct: number;
  choresAssigned: number;
  choresCompleted: number;
  rentReconciledCents: number;
  rentOutstandingCents: number;
}

export interface AttendanceRecordExportRow {
  recordId: number;
  meetingDate: string;
  meetingTime: string;
  residentName: string;
  houseName: string;
  fellowship: string;
  meetingName: string;
  location: string;
  status: string;
  chairName: string;
  gpsCheckedIn: boolean;
  chairSigned: boolean;
  verificationHash: string;
  verifiedByName: string;
  verifiedAt: string;
}

/**
 * RFC-4180 CSV cell escaping with formula-injection protection.
 * Prefixes cells beginning with =, +, -, @, tab, or CR with a single quote so Excel/Sheets
 * never executes untrusted resident/staff text as a formula.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvRow(cells: unknown[]): string {
  return cells.map(escapeCsvCell).join(',');
}

function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function buildResidentActivityCsv(rows: ResidentActivityExportRow[]): string {
  const header = formatCsvRow([
    'Resident ID',
    'Resident Name',
    'House',
    'Bed',
    'Move-In Date',
    'Status',
    'Employment',
    'Sponsor',
    'Weekly Check-In Submitted',
    'Meetings Logged',
    'Meetings Verified',
    'Verification Rate (%)',
    'Chores Assigned',
    'Chores Completed',
    'Rent Reconciled (USD)',
    'Rent Outstanding (USD)',
  ]);

  const lines = rows.map((r) =>
    formatCsvRow([
      r.residentId,
      r.residentName,
      r.houseName,
      r.bedLabel || 'Unassigned',
      r.moveInDate || '',
      r.status,
      r.employmentStatus || '',
      r.sponsorName || '',
      r.weeklyCheckinSubmitted ? 'Yes' : 'No',
      r.meetingsLogged,
      r.meetingsVerified,
      r.verificationRatePct,
      r.choresAssigned,
      r.choresCompleted,
      centsToDollars(r.rentReconciledCents),
      centsToDollars(r.rentOutstandingCents),
    ])
  );

  return [header, ...lines].join('\r\n');
}

export function buildAttendanceRecordsCsv(rows: AttendanceRecordExportRow[]): string {
  const header = formatCsvRow([
    'Attendance ID',
    'Meeting Date',
    'Meeting Time',
    'Resident Name',
    'House',
    'Fellowship',
    'Meeting Name',
    'Location',
    'Status',
    'Chair Name',
    'GPS Checked-In',
    'Chair Signature Verified',
    'Verification Hash',
    'Verified By',
    'Verified At',
  ]);

  const lines = rows.map((r) =>
    formatCsvRow([
      r.recordId,
      r.meetingDate,
      r.meetingTime,
      r.residentName,
      r.houseName,
      r.fellowship,
      r.meetingName,
      r.location,
      r.status,
      r.chairName || '',
      r.gpsCheckedIn ? 'Yes' : 'No',
      r.chairSigned ? 'Yes' : 'No',
      r.verificationHash || '',
      r.verifiedByName || '',
      r.verifiedAt || '',
    ])
  );

  return [header, ...lines].join('\r\n');
}

export function buildCombinedStaffReportCsv(params: {
  exportedAtIso: string;
  scopeLabel: string;
  activityRows: ResidentActivityExportRow[];
  attendanceRows: AttendanceRecordExportRow[];
}): string {
  const sections: string[] = [
    formatCsvRow(['Dry Ground Recovery — Operational Activity & Attendance Report']),
    formatCsvRow(['Exported At', params.exportedAtIso]),
    formatCsvRow(['Scope', params.scopeLabel]),
    formatCsvRow([
      'Privacy Notice',
      'Operational records only. Private resident check-in journals, AI chats, and self-declared sobriety counters are excluded.',
    ]),
    '',
    formatCsvRow(['SECTION 1: RESIDENT OPERATIONAL ACTIVITY']),
    buildResidentActivityCsv(params.activityRows),
    '',
    formatCsvRow(['SECTION 2: MEETING ATTENDANCE & VERIFICATION RECORDS']),
    buildAttendanceRecordsCsv(params.attendanceRows),
  ];

  return sections.join('\r\n');
}

/**
 * Validates that a Web Push subscription endpoint is a public HTTPS URL
 * (blocks localhost, private RFC1918 networks, link-local metadata endpoints, and non-HTTPS schemes).
 */
export function isSafePushEndpointUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}
