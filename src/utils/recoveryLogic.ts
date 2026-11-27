export type UserRole = 'resident' | 'manager' | 'admin' | 'finance';

export interface MilestoneChip {
  id: string;
  label: string;
  shortLabel: string;
  daysRequired: number;
  finish: 'copper' | 'silver' | 'gold' | 'sage' | 'obsidian';
  inscription: string;
}

export const RECOVERY_MILESTONES: MilestoneChip[] = [
  { id: '24h', label: '24 Hours', shortLabel: '24H', daysRequired: 1, finish: 'copper', inscription: 'One day at a time' },
  { id: '7d', label: '7 Days', shortLabel: '7D', daysRequired: 7, finish: 'copper', inscription: 'First week steady' },
  { id: '30d', label: '30 Days', shortLabel: '30D', daysRequired: 30, finish: 'silver', inscription: 'Foundation taking root' },
  { id: '60d', label: '60 Days', shortLabel: '60D', daysRequired: 60, finish: 'silver', inscription: 'Consistency builds trust' },
  { id: '90d', label: '90 Days', shortLabel: '90D', daysRequired: 90, finish: 'sage', inscription: 'Ninety days of resolve' },
  { id: '6m', label: '6 Months', shortLabel: '6M', daysRequired: 180, finish: 'sage', inscription: 'Half a year standing firm' },
  { id: '9m', label: '9 Months', shortLabel: '9M', daysRequired: 270, finish: 'gold', inscription: 'Strength through service' },
  { id: '1y', label: '1 Year', shortLabel: '1Y', daysRequired: 365, finish: 'gold', inscription: 'One full year on dry ground' },
  { id: '18m', label: '18 Months', shortLabel: '18M', daysRequired: 547, finish: 'obsidian', inscription: 'Walking in purpose' },
  { id: '2y', label: '2 Years', shortLabel: '2Y', daysRequired: 730, finish: 'obsidian', inscription: 'From survival to service' },
];

export function calculateDaysSince(isoDate: string | null | undefined, now: Date = new Date()): number {
  if (!isoDate) return 0;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return 0;
  const startUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.floor((todayUtc - startUtc) / 86_400_000);
  return Math.max(0, diffDays);
}

export function getWeeklyMeetingTarget(cleanDate: string | null | undefined, now: Date = new Date()): number {
  const soberDays = calculateDaysSince(cleanDate, now);
  return soberDays >= 365 ? 3 : 5;
}

export interface CurfewTier {
  tierLabel: string;
  sunThu: string;
  friSat: string;
  overnightPassEligible: boolean;
}

export function getCurfewForTenure(moveInDate: string | null | undefined, now: Date = new Date()): CurfewTier {
  const daysInHouse = calculateDaysSince(moveInDate, now);
  if (daysInHouse < 30) {
    return {
      tierLabel: 'First 30 Days',
      sunThu: '9:00 PM',
      friSat: '10:00 PM',
      overnightPassEligible: false,
    };
  }
  if (daysInHouse < 210) {
    return {
      tierLabel: '2 – 6 Months',
      sunThu: '10:00 PM',
      friSat: '11:00 PM',
      overnightPassEligible: true,
    };
  }
  return {
    tierLabel: '7 Months+',
    sunThu: '12:00 AM',
    friSat: '12:00 AM',
    overnightPassEligible: true,
  };
}

export interface MilestoneProgress {
  daysSober: number;
  unlocked: MilestoneChip[];
  latestChip: MilestoneChip | null;
  nextChip: MilestoneChip | null;
  progressPercent: number;
  daysUntilNext: number;
}

export function computeMilestoneProgress(
  cleanDate: string | null | undefined,
  now: Date = new Date()
): MilestoneProgress {
  const daysSober = calculateDaysSince(cleanDate, now);
  const unlocked = RECOVERY_MILESTONES.filter((m) => daysSober >= m.daysRequired);
  const latestChip = unlocked.length > 0 ? unlocked[unlocked.length - 1] : null;
  const nextChip = RECOVERY_MILESTONES.find((m) => daysSober < m.daysRequired) ?? null;

  if (!nextChip) {
    return {
      daysSober,
      unlocked,
      latestChip,
      nextChip: null,
      progressPercent: 100,
      daysUntilNext: 0,
    };
  }

  const prevThreshold = latestChip ? latestChip.daysRequired : 0;
  const span = Math.max(1, nextChip.daysRequired - prevThreshold);
  const progressPercent = Math.min(
    99,
    Math.max(0, Math.round(((daysSober - prevThreshold) / span) * 100))
  );

  return {
    daysSober,
    unlocked,
    latestChip,
    nextChip,
    progressPercent,
    daysUntilNext: Math.max(0, nextChip.daysRequired - daysSober),
  };
}

export function formatCurrencyCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

export function canViewConfidentialGrievance(role: UserRole, isAuthor: boolean): boolean {
  return role === 'admin' || isAuthor;
}

export function canAccessHouseScope(
  role: UserRole,
  actorHouseId: number | null | undefined,
  targetHouseId: number | null | undefined
): boolean {
  if (role === 'admin' || role === 'finance') return true;
  if (!actorHouseId || !targetHouseId) return false;
  return actorHouseId === targetHouseId;
}

export function canReconcileInvoice(role: UserRole): boolean {
  return role === 'admin' || role === 'finance';
}

export function canPublishDocument(role: UserRole): boolean {
  return role === 'admin';
}

export function canViewPrivateCheckin(actorId: number, ownerId: number): boolean {
  return actorId === ownerId;
}

export function getStartOfCurrentWeekIso(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}
