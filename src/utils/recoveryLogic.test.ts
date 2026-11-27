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
