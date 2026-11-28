import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDaysSince,
  canAccessHouseScope,
  canPublishDocument,
  canReconcileInvoice,
  canViewConfidentialGrievance,
  canViewPrivateCheckin,
  computeMilestoneProgress,
  formatCurrencyCents,
  getCurfewForTenure,
  getWeeklyMeetingTarget,
} from './recoveryLogic';
import {
  buildAppleMapsDirectionsUrl,
  buildFacebookShareUrl,
  buildGoogleMapsDirectionsUrl,
  buildUberToBusStopUrl,
  formatDistanceLabel,
  formatInitials,
  formatUsPhone,
  formatVenmoHandle,
  getNearestWeGoStopForHouse,
  getTodaysDevotional,
  haversineDistanceMiles,
  isValidInitials,
  isValidUsPhone,
  parseDollarsToCents,
  sanitizeCurrencyInput,
} from './validation';

import {
  buildAttendanceRecordsCsv,
  buildCombinedStaffReportCsv,
  buildResidentActivityCsv,
  escapeCsvCell,
  isSafePushEndpointUrl,
} from './csvExport';

const FIXED_NOW = new Date('2026-11-24T12:00:00Z');

test('calculateDaysSince computes exact UTC day deltas and clamps future dates to 0', () => {
  assert.equal(calculateDaysSince('2026-11-24', FIXED_NOW), 0);
  assert.equal(calculateDaysSince('2026-10-25', FIXED_NOW), 30);
  assert.equal(calculateDaysSince('2025-11-24', FIXED_NOW), 365);
  assert.equal(calculateDaysSince('2027-01-01', FIXED_NOW), 0);
  assert.equal(calculateDaysSince(null, FIXED_NOW), 0);
});

test('getWeeklyMeetingTarget returns 5 before 12 months and 3 at or after 365 days', () => {
  assert.equal(getWeeklyMeetingTarget('2026-06-01', FIXED_NOW), 5);
  assert.equal(getWeeklyMeetingTarget('2025-11-25', FIXED_NOW), 5);
  assert.equal(getWeeklyMeetingTarget('2025-11-24', FIXED_NOW), 3);
  assert.equal(getWeeklyMeetingTarget('2024-01-01', FIXED_NOW), 3);
});

test('getCurfewForTenure follows handbook v1.1 three-tier schedule and 30-day overnight pass gate', () => {
  const newResident = getCurfewForTenure('2026-11-10', FIXED_NOW);
  assert.equal(newResident.tierLabel, 'First 30 Days');
  assert.equal(newResident.sunThu, '9:00 PM');
  assert.equal(newResident.overnightPassEligible, false);

  const midResident = getCurfewForTenure('2026-08-01', FIXED_NOW);
  assert.equal(midResident.tierLabel, '2 – 6 Months');
  assert.equal(midResident.sunThu, '10:00 PM');
  assert.equal(midResident.overnightPassEligible, true);

  const seniorResident = getCurfewForTenure('2026-01-01', FIXED_NOW);
  assert.equal(seniorResident.tierLabel, '7 Months+');
  assert.equal(seniorResident.sunThu, '12:00 AM');
  assert.equal(seniorResident.overnightPassEligible, true);
});

test('computeMilestoneProgress unlocks appropriate chips and calculates progress to next chip', () => {
  const progress = computeMilestoneProgress('2026-10-10', FIXED_NOW); // 45 days
  assert.equal(progress.daysSober, 45);
  assert.equal(progress.latestChip?.id, '30d');
  assert.equal(progress.nextChip?.id, '60d');
  assert.equal(progress.progressPercent, 50);
  assert.equal(progress.daysUntilNext, 15);
});

test('RBAC isolation helpers protect confidential grievances, private journals, houses, and finance', () => {
  // Grievances hidden from house managers and finance
  assert.equal(canViewConfidentialGrievance('admin', false), true);
  assert.equal(canViewConfidentialGrievance('resident', true), true);
  assert.equal(canViewConfidentialGrievance('manager', false), false);
  assert.equal(canViewConfidentialGrievance('finance', false), false);

  // Private check-in reflections strictly owner-only
  assert.equal(canViewPrivateCheckin(5, 5), true);
  assert.equal(canViewPrivateCheckin(1, 5), false);

  // House scoping
  assert.equal(canAccessHouseScope('manager', 1, 1), true);
  assert.equal(canAccessHouseScope('manager', 1, 2), false);
  assert.equal(canAccessHouseScope('admin', 1, 3), true);

  // Finance and document publishing
  assert.equal(canReconcileInvoice('finance'), true);
  assert.equal(canReconcileInvoice('admin'), true);
  assert.equal(canReconcileInvoice('manager'), false);
  assert.equal(canPublishDocument('admin'), true);
  assert.equal(canPublishDocument('manager'), false);
});

test('formatCurrencyCents formats weekly rent cleanly', () => {
  assert.equal(formatCurrencyCents(21500), '$215.00');
  assert.equal(formatCurrencyCents(32500), '$325.00');
  assert.equal(formatCurrencyCents(0), '$0.00');
});

test('US phone formatting and strict 10-digit validation work reliably', () => {
  assert.equal(formatUsPhone('6157073969'), '(615) 707-3969');
  assert.equal(formatUsPhone('1-615-707-3969'), '(615) 707-3969');
  assert.equal(isValidUsPhone('(615) 707-3969'), true);
  assert.equal(isValidUsPhone('615-707'), false);
});

test('Currency input sanitizer, dollar parser, Venmo handle, and initials validation work', () => {
  assert.equal(sanitizeCurrencyInput('$215.50abc'), '215.50');
  assert.equal(parseDollarsToCents('215.00'), 21500);
  assert.equal(parseDollarsToCents('$325.50'), 32550);
  assert.equal(parseDollarsToCents('-10'), null);
  assert.equal(formatVenmoHandle('DryGroundRecovery'), '@DryGroundRecovery');
  assert.equal(formatInitials('j h 123'), 'JH');
  assert.equal(isValidInitials('JH'), true);
  assert.equal(isValidInitials('J'), false);
});

test('Haversine distance and Google/Apple/Uber universal links compute accurately', () => {
  const dist = haversineDistanceMiles(36.0772, -86.7279, 36.1102, -86.7438);
  assert.ok(dist > 2.0 && dist < 3.0);
  assert.equal(formatDistanceLabel(0.05), '264 ft');
  assert.equal(formatDistanceLabel(2.44), '2.4 mi');

  const gUrl = buildGoogleMapsDirectionsUrl('2122 Utopia Ave, Nashville, TN', '3913 Creekside Dr, Nashville, TN');
  assert.ok(gUrl.includes('google.com/maps/dir/'));
  assert.ok(gUrl.includes('destination='));
  assert.ok(gUrl.includes('origin='));

  const aUrl = buildAppleMapsDirectionsUrl('2122 Utopia Ave, Nashville, TN', '3913 Creekside Dr, Nashville, TN');
  assert.ok(aUrl.includes('maps.apple.com'));
  assert.ok(aUrl.includes('daddr='));

  const stop = getNearestWeGoStopForHouse('creekside');
  const uberUrl = buildUberToBusStopUrl({
    pickupLat: 36.078,
    pickupLng: -86.725,
    pickupName: 'Creekside House',
    pickupAddress: '3913 Creekside Dr, Nashville, TN 37211',
    dropoffLat: stop.lat,
    dropoffLng: stop.lng,
    dropoffName: stop.stopName,
    dropoffAddress: stop.address,
  });
  assert.ok(uberUrl.startsWith('https://m.uber.com/ul/?'));
  assert.ok(uberUrl.includes('action=setPickup'));

  const fbUrl = buildFacebookShareUrl('Celebrating 30 days on Dry Ground!');
  assert.ok(fbUrl.includes('facebook.com/sharer/sharer.php'));

  const devo = getTodaysDevotional(FIXED_NOW);
  assert.ok(devo.title.length > 0 && devo.reflection.length > 0);
});

test('CSV export neutralizes formula injection and formats RFC-4180 activity and attendance rows', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+SUM(A1:A2)'), `'+SUM(A1:A2)`);
  assert.equal(escapeCsvCell('@evil'), `'@evil`);
  assert.equal(escapeCsvCell('Creekside, Nashville'), '"Creekside, Nashville"');

  const activityCsv = buildResidentActivityCsv([
    {
      residentId: 10,
      residentName: 'Jordan Hale',
      houseName: 'Creekside House',
      bedLabel: 'Room 1 · Lower',
      moveInDate: '2026-10-01',
      status: 'active',
      employmentStatus: 'Employed full-time',
      sponsorName: 'Marcus T.',
      weeklyCheckinSubmitted: true,
      meetingsLogged: 5,
      meetingsVerified: 4,
      verificationRatePct: 80,
      choresAssigned: 3,
      choresCompleted: 2,
      rentReconciledCents: 21500,
      rentOutstandingCents: 0,
    },
  ]);
  assert.ok(activityCsv.includes('Resident ID,Resident Name,House'));
  assert.ok(activityCsv.includes('Jordan Hale,Creekside House'));
  assert.ok(activityCsv.includes('215.00,0.00'));

  const attendanceCsv = buildAttendanceRecordsCsv([
    {
      recordId: 42,
      meetingDate: '2026-11-22',
      meetingTime: '19:00',
      residentName: 'Jordan Hale',
      houseName: 'Creekside House',
      fellowship: 'AA',
      meetingName: 'Unity Group, Last Stop',
      location: '2122 Utopia Ave',
      status: 'verified',
      chairName: 'Sam B.',
      gpsCheckedIn: true,
      chairSigned: true,
      verificationHash: 'abc123',
      verifiedByName: 'House Manager',
      verifiedAt: '2026-11-23T01:00:00.000Z',
    },
  ]);
  assert.ok(attendanceCsv.includes('"Unity Group, Last Stop"'));
  assert.ok(attendanceCsv.includes(',Yes,Yes,abc123,'));

  const combined = buildCombinedStaffReportCsv({
    exportedAtIso: '2026-11-28T00:00:00.000Z',
    scopeLabel: 'All Nashville Homes',
    activityRows: [],
    attendanceRows: [],
  });
  assert.ok(combined.includes('SECTION 1: RESIDENT OPERATIONAL ACTIVITY'));
  assert.ok(combined.includes('SECTION 2: MEETING ATTENDANCE & VERIFICATION RECORDS'));
});

test('isSafePushEndpointUrl allows public HTTPS push endpoints and blocks private/internal SSRF targets', () => {
  assert.equal(isSafePushEndpointUrl('https://fcm.googleapis.com/fcm/send/abc123'), true);
  assert.equal(isSafePushEndpointUrl('https://updates.push.services.mozilla.com/wpush/v2/xyz'), true);
  assert.equal(isSafePushEndpointUrl('http://fcm.googleapis.com/fcm/send/abc123'), false);
  assert.equal(isSafePushEndpointUrl('https://localhost:8080/push'), false);
  assert.equal(isSafePushEndpointUrl('https://127.0.0.1/push'), false);
  assert.equal(isSafePushEndpointUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePushEndpointUrl('https://10.0.0.5/internal'), false);
  assert.equal(isSafePushEndpointUrl('https://192.168.1.10/hook'), false);
});


