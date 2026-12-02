import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNarrDailyComplianceCsv,
  computeCurfewSummary,
  computeStepProgress,
  createAllNegativePanels,
  evaluateUa12Panel,
  getBoxBreathingState,
  getCurfewTargetForDate,
  validateSpecimenTemperature,
} from './companionOpsHelpers';

test('getBoxBreathingState cycles cleanly through 4-4-4-4 phases', () => {
  const s0 = getBoxBreathingState(0);
  assert.equal(s0.phase, 'Inhale');
  assert.equal(s0.secondsRemaining, 4);
  assert.equal(s0.cycleNumber, 1);

  const s5 = getBoxBreathingState(5);
  assert.equal(s5.phase, 'Hold');
  assert.equal(s5.secondsRemaining, 3);

  const s10 = getBoxBreathingState(10);
  assert.equal(s10.phase, 'Exhale');
  assert.equal(s10.secondsRemaining, 2);

  const s15 = getBoxBreathingState(15);
  assert.equal(s15.phase, 'Rest');
  assert.equal(s15.secondsRemaining, 1);

  const s16 = getBoxBreathingState(16);
  assert.equal(s16.phase, 'Inhale');
  assert.equal(s16.cycleNumber, 2);
});

test('computeStepProgress deduplicates steps and identifies active workbook step', () => {
  const summary = computeStepProgress([1, 2, 3, 3, 99]);
  assert.equal(summary.completedCount, 3);
  assert.equal(summary.percent, 25);
  assert.equal(summary.activeStep.step, 4);
  assert.equal(summary.activeStep.title, 'Moral Inventory');
  assert.equal(summary.nextStep?.step, 5);
});

test('validateSpecimenTemperature enforces NARR 90F to 100F valid band', () => {
  assert.equal(validateSpecimenTemperature(96.4).valid, true);
  assert.equal(validateSpecimenTemperature(90.0).valid, true);
  assert.equal(validateSpecimenTemperature(100.0).valid, true);
  assert.equal(validateSpecimenTemperature(88.5).valid, false);
  assert.equal(validateSpecimenTemperature(101.2).valid, false);
});

test('evaluateUa12Panel returns Negative, Presumptive Positive with Safe Harbor, or Dilute/Refusal', () => {
  const allNeg = createAllNegativePanels();
  const clean = evaluateUa12Panel(allNeg, 97.2, false);
  assert.equal(clean.determination, 'Negative');
  assert.equal(clean.requiresGcmsSafeHarbor, false);
  assert.deepEqual(clean.positiveAnalytes, []);

  const withPos = { ...allNeg, FEN: 'pos' as const, EtG: 'pos' as const };
  const presumptive = evaluateUa12Panel(withPos, 96.8, false);
  assert.equal(presumptive.determination, 'Presumptive Positive');
  assert.equal(presumptive.requiresGcmsSafeHarbor, true);
  assert.deepEqual(presumptive.positiveAnalytes, ['FEN', 'EtG']);

  const coldSample = evaluateUa12Panel(allNeg, 86.0, false);
  assert.equal(coldSample.determination, 'Dilute / Refusal');
  assert.equal(coldSample.tempValid, false);
  assert.equal(coldSample.requiresGcmsSafeHarbor, true);
});

test('getCurfewTargetForDate distinguishes weekday 10 PM and weekend 11 PM curfews', () => {
  // Wednesday 8:30 PM
  const wed = new Date(2026, 10, 25, 20, 30, 0);
  const wedCurfew = getCurfewTargetForDate(wed);
  assert.equal(wedCurfew.isWeekend, false);
  assert.equal(wedCurfew.curfewLabel, '10:00 PM');
  assert.equal(wedCurfew.minutesRemaining, 90);
  assert.equal(wedCurfew.pastCurfew, false);

  // Friday 9:45 PM
  const fri = new Date(2026, 10, 27, 21, 45, 0);
  const friCurfew = getCurfewTargetForDate(fri);
  assert.equal(friCurfew.isWeekend, true);
  assert.equal(friCurfew.curfewLabel, '11:00 PM');
  assert.equal(friCurfew.minutesRemaining, 75);
});

test('computeCurfewSummary calculates compliance rate accurately', () => {
  const summary = computeCurfewSummary([
    { status: 'checked_in' },
    { status: 'checked_in' },
    { status: 'excused' },
    { status: 'pending' },
  ]);
  assert.equal(summary.total, 4);
  assert.equal(summary.checkedIn, 2);
  assert.equal(summary.excused, 1);
  assert.equal(summary.pending, 1);
  assert.equal(summary.complianceRatePercent, 75);
});

test('buildNarrDailyComplianceCsv neutralizes formula injection cells', () => {
  const csv = buildNarrDailyComplianceCsv([
    {
      category: 'UA_12_PANEL',
      timestamp: '2026-11-30T03:00:00Z',
      houseName: 'Creekside',
      residentName: 'Jordan Hale',
      statusOrDetermination: 'Negative',
      verificationMethod: '97.1°F Valid',
      custodyHash: 'sha256:abc123',
      notes: '=CMD() suspicious note',
    },
  ]);
  assert.ok(csv.includes("'=CMD() suspicious note"));
  assert.ok(csv.includes('UA_12_PANEL'));
});
