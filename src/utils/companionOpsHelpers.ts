export type BreathingPhase = 'Inhale' | 'Hold' | 'Exhale' | 'Rest';

export interface BoxBreathingState {
  phase: BreathingPhase;
  secondsRemaining: number;
  cycleNumber: number;
  scale: number;
  instruction: string;
}

const BOX_PHASES: Array<{
  phase: BreathingPhase;
  scale: number;
  instruction: string;
}> = [
  { phase: 'Inhale', scale: 1.28, instruction: 'Breathe in slowly through your nose' },
  { phase: 'Hold', scale: 1.28, instruction: 'Hold gently — soften your shoulders' },
  { phase: 'Exhale', scale: 0.92, instruction: 'Exhale steadily through your mouth' },
  { phase: 'Rest', scale: 0.92, instruction: 'Rest empty — feel your feet on the floor' },
];

export function getBoxBreathingState(elapsedSeconds: number): BoxBreathingState {
  const safeSeconds = Math.max(0, Math.floor(elapsedSeconds));
  const cycleLength = 16;
  const cycleNumber = Math.floor(safeSeconds / cycleLength) + 1;
  const posInCycle = safeSeconds % cycleLength;
  const phaseIdx = Math.floor(posInCycle / 4);
  const secondsIntoPhase = posInCycle % 4;
  const secondsRemaining = 4 - secondsIntoPhase;
  const current = BOX_PHASES[phaseIdx] ?? BOX_PHASES[0];

  return {
    phase: current.phase,
    secondsRemaining,
    cycleNumber,
    scale: current.scale,
    instruction: current.instruction,
  };
}

export interface TwelveStepInfo {
  step: number;
  title: string;
  principle: string;
  prompt: string;
}

export const TWELVE_STEPS: TwelveStepInfo[] = [
  {
    step: 1,
    title: 'Honesty & Powerlessness',
    principle: 'Honesty',
    prompt: 'Admitted we were powerless over our addiction—that our lives had become unmanageable.',
  },
  {
    step: 2,
    title: 'Hope & Restoration',
    principle: 'Hope',
    prompt: 'Came to believe that a Power greater than ourselves could restore us to sanity.',
  },
  {
    step: 3,
    title: 'Surrender & Trust',
    principle: 'Faith',
    prompt: 'Made a decision to turn our will and our lives over to the care of God as we understood Him.',
  },
  {
    step: 4,
    title: 'Moral Inventory',
    principle: 'Courage',
    prompt: 'Made a searching and fearless moral inventory of ourselves.',
  },
  {
    step: 5,
    title: 'Admitting the Exact Nature',
    principle: 'Integrity',
    prompt: 'Admitted to God, to ourselves, and to another human being the exact nature of our wrongs.',
  },
  {
    step: 6,
    title: 'Willingness to Change',
    principle: 'Willingness',
    prompt: 'Were entirely ready to have God remove all these defects of character.',
  },
  {
    step: 7,
    title: 'Humility',
    principle: 'Humility',
    prompt: 'Humbly asked Him to remove our shortcomings.',
  },
  {
    step: 8,
    title: 'Willingness for Amends',
    principle: 'Brotherly Love',
    prompt: 'Made a list of all persons we had harmed, and became willing to make amends to them all.',
  },
  {
    step: 9,
    title: 'Direct Amends',
    principle: 'Discipline',
    prompt: 'Made direct amends to such people wherever possible, except when to do so would injure them or others.',
  },
  {
    step: 10,
    title: 'Daily Personal Inventory',
    principle: 'Perseverance',
    prompt: 'Continued to take personal inventory and when we were wrong promptly admitted it.',
  },
  {
    step: 11,
    title: 'Prayer & Meditation',
    principle: 'Spiritual Awareness',
    prompt: 'Sought through prayer and meditation to improve our conscious contact with God as we understood Him.',
  },
  {
    step: 12,
    title: 'Service & Carrying the Message',
    principle: 'Service',
    prompt: 'Having had a spiritual awakening as the result of these steps, we tried to carry this message to others.',
  },
];

export interface StepProgressSummary {
  completedSteps: number[];
  completedCount: number;
  totalSteps: number;
  percent: number;
  activeStep: TwelveStepInfo;
  nextStep: TwelveStepInfo | null;
}

export function computeStepProgress(completedInput: number[]): StepProgressSummary {
  const uniqueSorted = Array.from(
    new Set(completedInput.filter((n) => Number.isInteger(n) && n >= 1 && n <= 12))
  ).sort((a, b) => a - b);

  const completedCount = uniqueSorted.length;
  const totalSteps = TWELVE_STEPS.length;
  const percent = Math.round((completedCount / totalSteps) * 100);

  const firstIncomplete =
    TWELVE_STEPS.find((s) => !uniqueSorted.includes(s.step)) ?? TWELVE_STEPS[TWELVE_STEPS.length - 1];
  const nextIncomplete =
    TWELVE_STEPS.find((s) => s.step > firstIncomplete.step && !uniqueSorted.includes(s.step)) ?? null;

  return {
    completedSteps: uniqueSorted,
    completedCount,
    totalSteps,
    percent,
    activeStep: firstIncomplete,
    nextStep: nextIncomplete,
  };
}

export const UA_12_PANEL_SUBSTANCES = [
  'OPI',
  'COC',
  'AMP',
  'mAMP',
  'THC',
  'BZO',
  'BAR',
  'MTD',
  'OXY',
  'BUP',
  'FEN',
  'EtG',
] as const;

export type UaSubstance = (typeof UA_12_PANEL_SUBSTANCES)[number];
export type UaStripResult = 'neg' | 'pos';
export type UaDetermination = 'Negative' | 'Presumptive Positive' | 'Dilute / Refusal';

export function createAllNegativePanels(): Record<UaSubstance, UaStripResult> {
  return UA_12_PANEL_SUBSTANCES.reduce(
    (acc, code) => {
      acc[code] = 'neg';
      return acc;
    },
    {} as Record<UaSubstance, UaStripResult>
  );
}

export function validateSpecimenTemperature(tempF: number): {
  valid: boolean;
  label: string;
} {
  if (!Number.isFinite(tempF)) {
    return { valid: false, label: 'Temperature Missing' };
  }
  if (tempF >= 90 && tempF <= 100) {
    return { valid: true, label: `${tempF.toFixed(1)}°F · Valid (90°F–100°F)` };
  }
  return { valid: false, label: `${tempF.toFixed(1)}°F · Out of Range (90°F–100°F)` };
}

export function evaluateUa12Panel(
  panels: Record<UaSubstance, UaStripResult>,
  tempF: number,
  refusedOrDilute = false
): {
  determination: UaDetermination;
  positiveAnalytes: UaSubstance[];
  requiresGcmsSafeHarbor: boolean;
  tempValid: boolean;
} {
  const tempCheck = validateSpecimenTemperature(tempF);
  const positiveAnalytes = UA_12_PANEL_SUBSTANCES.filter((code) => panels[code] === 'pos');

  if (refusedOrDilute || !tempCheck.valid) {
    return {
      determination: 'Dilute / Refusal',
      positiveAnalytes,
      requiresGcmsSafeHarbor: true,
      tempValid: tempCheck.valid,
    };
  }

  if (positiveAnalytes.length > 0) {
    return {
      determination: 'Presumptive Positive',
      positiveAnalytes,
      requiresGcmsSafeHarbor: true,
      tempValid: true,
    };
  }

  return {
    determination: 'Negative',
    positiveAnalytes: [],
    requiresGcmsSafeHarbor: false,
    tempValid: true,
  };
}

export type CurfewStatus = 'checked_in' | 'pending' | 'excused' | 'late';

export function getCurfewTargetForDate(now: Date): {
  curfewHour: 22 | 23;
  curfewLabel: string;
  isWeekend: boolean;
  minutesRemaining: number;
  remainingLabel: string;
  pastCurfew: boolean;
} {
  const day = now.getDay(); // 0=Sun, 5=Fri, 6=Sat
  const isWeekend = day === 5 || day === 6;
  const curfewHour: 22 | 23 = isWeekend ? 23 : 22;
  const curfewLabel = isWeekend ? '11:00 PM' : '10:00 PM';

  const target = new Date(now);
  target.setHours(curfewHour, 0, 0, 0);

  const diffMs = target.getTime() - now.getTime();
  const minutesRemaining = Math.floor(diffMs / 60000);
  const pastCurfew = diffMs <= 0;

  if (pastCurfew) {
    const overdueMins = Math.abs(minutesRemaining);
    const hrs = Math.floor(overdueMins / 60);
    const mins = overdueMins % 60;
    return {
      curfewHour,
      curfewLabel,
      isWeekend,
      minutesRemaining,
      remainingLabel: hrs > 0 ? `${hrs}h ${mins}m past curfew` : `${mins}m past curfew`,
      pastCurfew: true,
    };
  }

  const hrs = Math.floor(minutesRemaining / 60);
  const mins = minutesRemaining % 60;
  return {
    curfewHour,
    curfewLabel,
    isWeekend,
    minutesRemaining,
    remainingLabel: hrs > 0 ? `${hrs}h ${mins}m until ${curfewLabel}` : `${mins}m until ${curfewLabel}`,
    pastCurfew: false,
  };
}

export function computeCurfewSummary(records: Array<{ status: CurfewStatus }>): {
  total: number;
  checkedIn: number;
  pending: number;
  excused: number;
  late: number;
  complianceRatePercent: number;
} {
  const total = records.length;
  let checkedIn = 0;
  let pending = 0;
  let excused = 0;
  let late = 0;

  for (const r of records) {
    if (r.status === 'checked_in') checkedIn++;
    else if (r.status === 'excused') excused++;
    else if (r.status === 'late') late++;
    else pending++;
  }

  const accountedFor = checkedIn + excused;
  const complianceRatePercent = total > 0 ? Math.round((accountedFor / total) * 100) : 100;

  return { total, checkedIn, pending, excused, late, complianceRatePercent };
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export interface NarrComplianceExportRow {
  category: 'CURFEW' | 'UA_12_PANEL' | 'SHIFT_HANDOVER';
  timestamp: string;
  houseName: string;
  residentName: string;
  statusOrDetermination: string;
  verificationMethod: string;
  custodyHash: string;
  notes: string;
}

export function buildNarrDailyComplianceCsv(rows: NarrComplianceExportRow[]): string {
  const header = [
    'Category',
    'Timestamp',
    'House',
    'Resident',
    'Status / Determination',
    'Verification / Temp',
    'Custody Seal / Hash',
    'Staff Notes',
  ];

  const lines = [
    header.map(escapeCsvCell).join(','),
    ...rows.map((row) =>
      [
        row.category,
        row.timestamp,
        row.houseName,
        row.residentName,
        row.statusOrDetermination,
        row.verificationMethod,
        row.custodyHash,
        row.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return lines.join('\r\n');
}
