import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BellRing,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  CheckSquare,
  Circle,
  Compass,
  FileSignature,
  HeartHandshake,
  LifeBuoy,
  MapPin,
  Megaphone,
  Mic,
  Phone,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import {
  getNotificationPermissionState as getNotificationPermission,
  sendServerOrDeviceTestPush,
  subscribeCurrentDeviceToPush,
} from '../lib/notifications';
import type { HomeViewStyle, ThemeFamily } from '../types/app';
import {
  computeMilestoneProgress,
  formatCurrencyCents,
  getCurfewForTenure,
  getWeeklyMeetingTarget,
  RECOVERY_MILESTONES,
} from '../utils/recoveryLogic';
import {
  buildAppleMapsDirectionsUrl,
  buildFacebookShareUrl,
  buildGoogleMapsDirectionsUrl,
  getTodaysDevotional,
  toTelHref,
} from '../utils/validation';
import { RecoveryChipBadge } from './RecoveryChipBadge';

interface DashboardResponse {
  kpis: {
    verifiedMeetings: number;
    pendingMeetings: number;
    openChores: number;
    balanceCents: number;
    unreadNotifications: number;
    checkedInThisWeek: boolean;
    unsignedRequiredDocs: number;
  };
}

interface NoticeItem {
  id: number;
  title: string;
  body: string;
  scope: string;
  category: string;
  pinned: boolean;
  authorName: string;
  createdAt: string;
}

const VIEW_PRESETS: Array<{
  id: HomeViewStyle;
  label: string;
  theme: ThemeFamily;
  dark?: boolean;
}> = [
  { id: 'haven', label: 'Haven', theme: 'haven', dark: false },
  { id: 'focused', label: 'Focused', theme: 'clearview', dark: false },
  { id: 'wellness', label: 'Wellness', theme: 'wellness', dark: false },
  { id: 'aurora', label: 'Aurora AI', theme: 'aurora', dark: true },
];

const RecoveryProgressRing: React.FC<{
  days: number;
  percent: number;
  subtitle: string;
}> = ({ days, percent, subtitle }) => {
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(6, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
      <svg className="w-28 h-28 -rotate-90" viewBox="0 0 112 112" aria-hidden="true">
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          className="text-[var(--border-subtle)] opacity-70"
        />
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="text-[var(--accent-primary)] transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span className="font-mono-num text-2xl font-bold leading-none text-[var(--text-primary)]">
          {days}
        </span>
        <span className="text-[10px] font-medium text-[var(--text-secondary)] mt-1 leading-tight">
          {subtitle}
        </span>
      </div>
    </div>
  );
};

export const ResidentHome: React.FC = () => {
  const {
    user,
    house,
    homeViewStyle,
    setHomeViewStyle,
    setThemeFamily,
    setColorMode,
    setActiveView,
    showToast,
  } = useApp();
  const [kpis, setKpis] = useState<DashboardResponse['kpis'] | null>(null);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<DashboardResponse>('/api/dashboard'),
      apiFetch<{ notices: NoticeItem[] }>('/api/notices'),
    ])
      .then(([dash, noticeData]) => {
        if (!active) return;
        setKpis(dash.kpis);
        setNotices(noticeData.notices.slice(0, 3));
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  const progress = computeMilestoneProgress(user.cleanDate);
  const meetingTarget = getWeeklyMeetingTarget(user.cleanDate);
  const curfew = getCurfewForTenure(user.moveInDate);
  const firstName = user.displayName.split(' ')[0];
  const devotional = getTodaysDevotional();
  const displayChip = progress.latestChip || RECOVERY_MILESTONES[0];

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const handleEnableNotifications = async () => {
    const res = await subscribeCurrentDeviceToPush();
    setNotifPerm(getNotificationPermission());
    if (res.ok) {
      await sendServerOrDeviceTestPush();
      showToast(res.message, 'success');
    } else if (res.mode === 'denied') {
      showToast('Browser notifications were blocked. You can allow them in site settings.', 'info');
    }
  };

  const applyViewPreset = (preset: (typeof VIEW_PRESETS)[number]) => {
    setHomeViewStyle(preset.id);
    setThemeFamily(preset.theme);
    if (preset.dark !== undefined) {
      setColorMode(preset.dark ? 'dark' : 'light');
    }
  };

  // Live onboarding / weekly readiness steps for Clean & Focused checklist
  const gettingStartedSteps = [
    {
      id: 'account',
      label: 'Resident account active',
      done: true,
      view: 'settings' as const,
    },
    {
      id: 'handbook',
      label: 'Review & sign House Handbook',
      done: (kpis?.unsignedRequiredDocs ?? 0) === 0,
      view: 'intake' as const,
    },
    {
      id: 'meetings',
      label: `Log & verify meetings (${kpis?.verifiedMeetings ?? 0}/${meetingTarget} this week)`,
      done: (kpis?.verifiedMeetings ?? 0) > 0,
      view: 'meetings' as const,
    },
    {
      id: 'checkin',
      label: 'Complete Sunday house meeting & weekly check-in',
      done: Boolean(kpis?.checkedInThisWeek),
      view: 'checkin' as const,
    },
    {
      id: 'chores',
      label: 'Complete assigned house chores',
      done: (kpis?.openChores ?? 0) === 0,
      view: 'chores' as const,
    },
  ];
  const completedStepsCount = gettingStartedSteps.filter((s) => s.done).length;
  const checklistPct = Math.round((completedStepsCount / gettingStartedSteps.length) * 100);

  return (
    <div className="space-y-6">
      {/* Compact Design View Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-muted)] font-medium">
          {house ? `${house.name} · ${house.cityStateZip}` : 'Dry Ground Recovery · Nashville, TN'}
        </div>
        <div
          role="group"
          aria-label="Home view style"
          className="inline-flex items-center gap-1 bg-[var(--bg-subtle)] p-1 rounded-xl border border-[var(--border-subtle)] max-w-full overflow-x-auto"
        >
          {VIEW_PRESETS.map((preset) => {
            const active = homeViewStyle === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyViewPreset(preset)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================
          HERO SECTION BY CHOSEN VIEW STYLE
          ================================ */}
      {homeViewStyle === 'focused' ? (
        /* APPROACH 2: CLEAN & FOCUSED (System-Centric Grid + Intake CTA + Getting Started) */
        <div className="space-y-6">
          <section className="surface-card p-5 sm:p-7 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <p className="eyebrow-label">Clean & Focused Portal</p>
                <h1 className="mt-1 font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
                  Welcome back, {firstName}.
                </h1>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Recovery housing support, weekly accountability, meetings, and Nashville reentry
                  services—organized in one place.
                </p>
              </div>
              {user.showRecoveryCounter && user.cleanDate && (
                <button
                  type="button"
                  onClick={() => setActiveView('milestones')}
                  className="rounded-2xl bg-[var(--tint-sky)] border border-[var(--border-subtle)] px-4 py-3 flex items-center gap-3.5 text-left hover:border-[var(--accent-primary)] transition shrink-0"
                >
                  <RecoveryChipBadge chip={displayChip} unlocked={Boolean(progress.latestChip)} size={54} />
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Clean Time
                    </div>
                    <div className="font-mono-num text-xl font-bold text-[var(--text-primary)]">
                      {progress.daysSober} Days
                    </div>
                    <div className="text-[11px] text-[var(--accent-primary)] font-semibold">
                      {displayChip.stageColorName} Chip →
                    </div>
                  </div>
                </button>
              )}
            </div>

            {/* Primary Structured Intake / Action Banner */}
            <button
              type="button"
              onClick={() =>
                setActiveView((kpis?.unsignedRequiredDocs ?? 0) > 0 ? 'intake' : 'meetings')
              }
              className="w-full rounded-2xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white p-5 flex items-center justify-between gap-4 text-left transition"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <FileSignature className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-semibold">
                    {(kpis?.unsignedRequiredDocs ?? 0) > 0
                      ? 'Complete Your Intake & Handbook Signing'
                      : 'Check In to a Recovery Meeting Near You'}
                  </div>
                  <div className="text-xs sm:text-sm text-white/85 mt-0.5">
                    {(kpis?.unsignedRequiredDocs ?? 0) > 0
                      ? `${kpis?.unsignedRequiredDocs} required document(s) awaiting your initials, Photo ID & e-signature.`
                      : `Target ${meetingTarget} meetings/week · ${kpis?.verifiedMeetings ?? 0} verified so far · Live GPS & chair sign-off.`}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 shrink-0" />
            </button>

            {/* 3x2 Structured Tile Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {[
                {
                  view: 'resources' as const,
                  icon: <Compass className="w-5 h-5" />,
                  title: '10-Step Guide',
                  desc: 'IDs, bus pass, Uber, jobs',
                },
                {
                  view: 'meetings' as const,
                  icon: <MapPin className="w-5 h-5" />,
                  title: 'Meetings Map',
                  desc: 'AA / NA / CA near home',
                },
                {
                  view: 'house' as const,
                  icon: <ShieldCheck className="w-5 h-5" />,
                  title: 'House Rules',
                  desc: 'Handbook, curfew & Wi-Fi',
                },
                {
                  view: 'rent' as const,
                  icon: <Wallet className="w-5 h-5" />,
                  title: 'Rent & Venmo',
                  desc: `${formatCurrencyCents(kpis?.balanceCents ?? 0)} due Fri`,
                },
                {
                  view: 'community' as const,
                  icon: <Users className="w-5 h-5" />,
                  title: 'Rides & Chat',
                  desc: 'Peer rides & notices',
                },
                {
                  view: 'support' as const,
                  icon: <LifeBuoy className="w-5 h-5" />,
                  title: 'Feedback & Pass',
                  desc: 'Maintenance, passes, grievance',
                },
              ].map((tile) => (
                <button
                  key={tile.view}
                  type="button"
                  onClick={() => setActiveView(tile.view)}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]/35 p-4 text-left transition flex flex-col gap-2"
                >
                  <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                    {tile.icon}
                  </div>
                  <div className="font-semibold text-sm text-[var(--text-primary)]">{tile.title}</div>
                  <div className="text-xs text-[var(--text-muted)]">{tile.desc}</div>
                </button>
              ))}
            </div>
          </section>

          {/* Interactive Getting Started Progress Checklist */}
          <section className="surface-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif-display text-xl font-semibold">Getting Started & Weekly Rhythm</h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Live checklist synced with your house account
                </p>
              </div>
              <span className="font-mono-num text-xs font-semibold text-[var(--accent-primary)]">
                {completedStepsCount} of {gettingStartedSteps.length} complete
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-primary)] rounded-full transition-all duration-300"
                style={{ width: `${checklistPct}%` }}
              />
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {gettingStartedSteps.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveView(step.view)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-subtle)]/40 -mx-2 px-2 rounded-lg transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {step.done ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span
                      className={`text-sm ${
                        step.done
                          ? 'text-[var(--text-secondary)]'
                          : 'font-semibold text-[var(--text-primary)]'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : homeViewStyle === 'wellness' ? (
        /* APPROACH 3: WELLNESS & GROWTH (Misty Pine Header + 3 Metric Cards + AI Highlight Bar) */
        <section className="surface-card overflow-hidden">
          <div className="relative px-5 sm:px-8 pt-7 pb-10 bg-gradient-to-br from-[#1b4337] via-[#275849] to-[#39725f] text-white">
            {/* Layered Misty Pine Hillside SVG */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1200 180"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-24 opacity-30"
            >
              <path
                d="M0,120 C220,60 440,150 680,90 C900,35 1060,95 1200,70 L1200,180 L0,180 Z"
                fill="#0d231c"
              />
              <path
                d="M0,145 C280,100 520,165 820,115 C1000,85 1110,125 1200,110 L1200,180 L0,180 Z"
                fill="#081712"
              />
            </svg>
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-200">
                  Wellness & Growth · {curfew.tierLabel}
                </p>
                <h1 className="mt-1 font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight">
                  {greeting}, {firstName}.
                </h1>
                <p className="mt-1.5 text-sm text-emerald-50/90">
                  Keep going. Recovery is a journey, not a race.
                </p>
              </div>
              {notifPerm === 'default' && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="bg-white/15 hover:bg-white/25 border border-white/25 text-white rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Enable Push Alerts</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-5 sm:p-7 -mt-5 relative z-10 space-y-4">
            {/* 3 Growth Metric Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <button
                type="button"
                onClick={() => setActiveView('milestones')}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 text-left hover:border-[var(--accent-primary)] transition shadow-xs"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)]">
                  <Award className="w-4 h-4" />
                  <span>Days Clean</span>
                </div>
                <div className="font-mono-num text-3xl font-bold mt-2 text-[var(--text-primary)]">
                  {user.showRecoveryCounter && user.cleanDate ? progress.daysSober : 'Private'}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  {progress.latestChip ? `${progress.latestChip.label} Medallion` : 'One day at a time'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveView('meetings')}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 text-left hover:border-[var(--accent-primary)] transition shadow-xs"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)]">
                  <MapPin className="w-4 h-4" />
                  <span>Meetings This Week</span>
                </div>
                <div className="font-mono-num text-3xl font-bold mt-2 text-[var(--text-primary)]">
                  {loading ? '—' : `${kpis?.verifiedMeetings ?? 0}/${meetingTarget}`}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  {kpis?.pendingMeetings ?? 0} awaiting manager verification
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveView('checkin')}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 text-left hover:border-[var(--accent-primary)] transition shadow-xs"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)]">
                  <TrendingUp className="w-4 h-4" />
                  <span>Weekly Rhythm</span>
                </div>
                <div className="font-serif-display text-2xl font-semibold mt-2 text-[var(--text-primary)]">
                  {kpis?.checkedInThisWeek ? 'On Track' : 'Check-In Open'}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  Curfew {curfew.sunThu} Sun–Thu
                </div>
              </button>
            </div>

            {/* AI Recovery Companion Highlight Bar */}
            <button
              type="button"
              onClick={() => setActiveView('companion')}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--tint-sage)] hover:border-[var(--accent-primary)] p-4 flex items-center justify-between gap-4 text-left transition"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Your Recovery Companion · Private Voice & Step Guidance
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Personalized daily plan, trigger de-escalation, and 12-Step reflections—never
                    shared with staff.
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            </button>
          </div>
        </section>
      ) : homeViewStyle === 'aurora' ? (
        /* APPROACH 1 & 3 (AURORA): ALPINE TWILIGHT AI COMPANION HERO */
        <section className="rounded-2xl overflow-hidden border border-slate-700/60 bg-gradient-to-br from-[#0a1324] via-[#111e38] to-[#122a40] text-slate-50 p-5 sm:p-8 relative">
          {/* Calm Aurora Wave SVG */}
          <svg
            aria-hidden="true"
            viewBox="0 0 800 220"
            className="pointer-events-none absolute right-0 top-0 h-full w-full max-w-xl opacity-25"
          >
            <defs>
              <linearGradient id="auroraWave" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="50%" stopColor="#818cf8" />
                <stop offset="100%" stopColor="#2dd4bf" />
              </linearGradient>
            </defs>
            <path
              d="M0,120 Q160,40 340,115 T720,90 T800,110"
              fill="none"
              stroke="url(#auroraWave)"
              strokeWidth="4"
            />
            <path
              d="M0,145 Q200,80 390,140 T760,115 T800,135"
              fill="none"
              stroke="url(#auroraWave)"
              strokeWidth="2.5"
              opacity="0.7"
            />
          </svg>

          <div className="relative z-10 grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-sky-300">
                AI-Powered Recovery Companion · Private Mode
              </div>
              <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                {greeting}, {firstName}.
              </h1>
              <p className="text-sm text-slate-300 max-w-xl leading-relaxed">
                Voice coaching, craving de-escalation, and structured daily support tailored to your
                goals—while keeping your housing responsibilities clear.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveView('companion')}
                  className="bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold rounded-xl px-4 py-2.5 text-sm inline-flex items-center gap-2 transition"
                >
                  <Mic className="w-4 h-4" />
                  <span>Talk with Recovery Coach</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('meetings')}
                  className="bg-white/10 hover:bg-white/15 border border-white/20 text-white font-semibold rounded-xl px-4 py-2.5 text-sm inline-flex items-center gap-2 transition"
                >
                  <MapPin className="w-4 h-4 text-sky-300" />
                  <span>Meetings Near You</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                {[
                  { label: 'Plan My Day', view: 'checkin' as const },
                  { label: '12-Step Tools', view: 'companion' as const },
                  { label: '10-Step Guide', view: 'resources' as const },
                  { label: 'Recovery Chips', view: 'milestones' as const },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setActiveView(chip.view)}
                    className="rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-3 py-2 text-xs font-medium text-slate-100 text-left transition"
                  >
                    {chip.label} →
                  </button>
                ))}
              </div>
            </div>

            {user.showRecoveryCounter && user.cleanDate && (
              <div className="lg:col-span-5 rounded-2xl bg-white/8 border border-white/15 backdrop-blur-xs p-5 flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveView('milestones')}
                  className="shrink-0 hover:scale-[1.03] transition"
                  aria-label="Open digital recovery chips"
                >
                  <RecoveryChipBadge chip={displayChip} unlocked={Boolean(progress.latestChip)} size={92} />
                </button>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    Your Clean Time
                  </div>
                  <div className="font-mono-num text-3xl font-bold text-white mt-0.5">
                    {progress.daysSober} <span className="text-sm font-normal text-slate-300">days</span>
                  </div>
                  <div className="text-xs text-slate-300 mt-1">
                    {progress.nextChip
                      ? `${progress.daysUntilNext} days to ${progress.nextChip.label} chip`
                      : 'All milestone medallions unlocked'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        /* DEFAULT: 01 | HAVEN — Warm Linen Botanical Sunrise + Recovery Progress Ring + Chip */
        <section className="surface-card p-5 sm:p-8 relative overflow-hidden">
          {/* Haven Sunrise Botanical Hillside SVG */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 220"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-36 opacity-55 dark:opacity-20"
          >
            <circle cx="980" cy="115" r="46" fill="#e8b88a" opacity="0.55" />
            <path
              d="M0,165 C220,110 420,185 690,130 C920,85 1070,130 1200,105 L1200,220 L0,220 Z"
              fill="#cddccd"
            />
            <path
              d="M0,185 C260,145 500,200 790,155 C990,125 1100,155 1200,140 L1200,220 L0,220 Z"
              fill="#b5cbb7"
            />
          </svg>

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-xl min-w-0">
              <p className="eyebrow-label">
                {house ? `${house.name} · ${house.cityStateZip}` : 'Dry Ground Recovery'}
              </p>
              <h1 className="mt-1.5 font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
                {greeting}, {firstName}.
              </h1>
              <p className="mt-2 text-sm sm:text-base text-[var(--text-secondary)]">
                One day at a time. Your curfew tier is{' '}
                <strong className="text-[var(--text-primary)]">{curfew.tierLabel}</strong> ({curfew.sunThu}{' '}
                Sun–Thu · {curfew.friSat} Fri–Sat), and your weekly target is{' '}
                <strong className="text-[var(--text-primary)]">{meetingTarget} meetings</strong>.
              </p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveView('meetings')}
                  className="btn-primary px-4 py-2.5 text-sm inline-flex items-center gap-2"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Find & Check In</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('companion')}
                  className="btn-secondary px-4 py-2.5 text-sm inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4 text-[var(--accent-warm)]" />
                  <span>AI Voice Coach</span>
                </button>
                {notifPerm === 'default' && (
                  <button
                    type="button"
                    onClick={handleEnableNotifications}
                    className="btn-secondary px-3.5 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2"
                  >
                    <BellRing className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>Enable Push Alerts</span>
                  </button>
                )}
              </div>
            </div>

            {user.showRecoveryCounter && user.cleanDate && (
              <div className="rounded-2xl bg-[var(--bg-surface)]/92 backdrop-blur-xs border border-[var(--border-subtle)] p-4 flex flex-wrap sm:flex-nowrap items-center gap-4 shrink-0 max-w-full">
                <RecoveryProgressRing
                  days={progress.daysSober}
                  percent={progress.progressPercent}
                  subtitle="days in recovery"
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveView('milestones')}
                      className="shrink-0 hover:scale-[1.04] transition"
                      aria-label="Open recovery chips gallery"
                    >
                      <RecoveryChipBadge
                        chip={displayChip}
                        unlocked={Boolean(progress.latestChip)}
                        size={42}
                      />
                    </button>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        {displayChip.stageColorName} Medallion
                      </div>
                      <div className="text-xs font-semibold text-[var(--accent-primary)]">
                        Keep going. Progress is progress.
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {progress.nextChip
                      ? `${progress.daysUntilNext}d to ${progress.nextChip.label}`
                      : 'All stages unlocked'}
                  </div>
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveView('milestones')}
                      className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
                    >
                      All Chips →
                    </button>
                    <a
                      href={buildFacebookShareUrl(
                        `Grateful for ${progress.daysSober} days standing on Dry Ground! One day at a time with Dry Ground Recovery.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-warm)] hover:underline"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Share</span>
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Daily Devotional & Motivational Reflection */}
      <section className="surface-card p-5 sm:p-6 bg-gradient-to-br from-[var(--bg-surface)] to-[var(--tint-sage)]/55">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-warm)]">
              <Sun className="w-4 h-4 shrink-0" />
              <span>Daily Devotional & Encouragement</span>
            </div>
            <h2 className="font-serif-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
              {devotional.title}
            </h2>
            <p className="text-sm italic text-[var(--accent-primary)] font-medium">
              “{devotional.verseOrPrinciple}” —{' '}
              <span className="not-italic text-xs text-[var(--text-muted)]">
                {devotional.reference}
              </span>
            </p>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed max-w-3xl">
              {devotional.reflection}
            </p>
          </div>
          <div className="sm:w-64 shrink-0 rounded-xl bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] p-3.5 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
              Today’s Grounding Action
            </div>
            <p className="text-xs text-[var(--text-primary)] leading-relaxed font-medium">
              {devotional.actionPrompt}
            </p>
            <a
              href={buildFacebookShareUrl(
                `Daily reflection from Dry Ground Recovery: "${devotional.verseOrPrinciple}"`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline pt-1"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share encouragement on Facebook</span>
            </a>
          </div>
        </div>
      </section>

      {/* 4 Tinted KPI Summary Cards (hidden only in Focused mode where tiles cover them, shown in Haven/Wellness/Aurora) */}
      {homeViewStyle !== 'focused' && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4" aria-label="Weekly summary">
          <button
            type="button"
            onClick={() => setActiveView('meetings')}
            className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-sage)] hover:border-[var(--accent-primary)] transition min-w-0"
          >
            <div className="flex items-center justify-between gap-2 text-[var(--accent-primary)]">
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-semibold truncate">Target {meetingTarget}/wk</span>
            </div>
            <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {loading ? '—' : `${kpis?.verifiedMeetings ?? 0}`}
              <span className="text-sm font-normal text-[var(--text-muted)]"> verified</span>
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              {kpis?.pendingMeetings ?? 0} awaiting review
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('chores')}
            className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-amber)] hover:border-[var(--accent-primary)] transition min-w-0"
          >
            <div className="flex items-center justify-between gap-2 text-[var(--accent-warm)]">
              <CheckSquare className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-semibold truncate">House Care</span>
            </div>
            <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              {loading ? '—' : kpis?.openChores ?? 0}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">Open assigned chores</div>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('rent')}
            className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-sky)] hover:border-[var(--accent-primary)] transition min-w-0"
          >
            <div className="flex items-center justify-between gap-2 text-[var(--accent-primary)]">
              <Wallet className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-semibold truncate">Due Fri 8 PM</span>
            </div>
            <div className="mt-3 font-mono-num text-xl sm:text-3xl font-semibold text-[var(--text-primary)] truncate">
              {loading ? '—' : formatCurrencyCents(kpis?.balanceCents ?? 0)}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">Upload Venmo receipt</div>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('checkin')}
            className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-lavender)] hover:border-[var(--accent-primary)] transition min-w-0"
          >
            <div className="flex items-center justify-between gap-2 text-[var(--accent-primary)]">
              <CalendarCheck className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-semibold truncate">Live Sunday</span>
            </div>
            <div className="mt-3 font-serif-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
              {loading ? '—' : kpis?.checkedInThisWeek ? 'Submitted' : 'Due Sunday'}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              In-house + 16Q reflection
            </div>
          </button>
        </section>
      )}

      {/* Main 2-Column Content */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Your Day Priority Actions */}
        <section className="lg:col-span-7 surface-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif-display text-xl font-semibold">
              {homeViewStyle === 'wellness' ? 'Today in Your Recovery' : 'Your day'}
            </h2>
            <span className="text-xs text-[var(--text-muted)]">Structured next steps</span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {[
              {
                view: 'meetings' as const,
                icon: <MapPin className="w-4 h-4" />,
                title: 'Meetings map, live routing & GPS check-in',
                meta: 'AA / NA / CA routes from your house · Hashed chair signature',
                status: `${kpis?.verifiedMeetings ?? 0} of ${meetingTarget} verified`,
              },
              {
                view: 'checkin' as const,
                icon: <HeartHandshake className="w-4 h-4" />,
                title: 'Sunday live house meeting & weekly check-in',
                meta: 'Live Sunday in-house session + private 16-question reflection vault',
                status: kpis?.checkedInThisWeek ? 'Done this week' : 'Open now',
              },
              {
                view: 'intake' as const,
                icon: <FileSignature className="w-4 h-4" />,
                title: 'Guided intake wizard & handbook signing',
                meta: 'Step-by-step section cards with initials, Photo ID & PDF packet',
                status:
                  (kpis?.unsignedRequiredDocs ?? 0) > 0
                    ? `${kpis?.unsignedRequiredDocs} awaiting signature`
                    : 'All signed',
              },
              {
                view: 'resources' as const,
                icon: <Compass className="w-4 h-4" />,
                title: '10-Step Nashville Guide & Free Uber-to-Bus-Stop',
                meta: 'House Wi-Fi + Uber WeGo Link, IDs, SNAP, 3-yr Bus Pass, Jobs',
                status: 'Maps & Wi-Fi',
              },
              {
                view: 'milestones' as const,
                icon: <Award className="w-4 h-4" />,
                title: 'Digital recovery chips & milestone share cards',
                meta: 'Color-coded stage medallions with Dry Ground logo & FB share',
                status: progress.latestChip ? progress.latestChip.label : 'Set date',
              },
            ].map((row) => (
              <button
                key={row.view}
                type="button"
                onClick={() => setActiveView(row.view)}
                className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[var(--bg-subtle)]/50 -mx-2 px-2 rounded-xl transition group"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                    {row.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {row.title}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">{row.meta}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden sm:inline text-xs font-medium text-[var(--text-secondary)]">
                    {row.status}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Right: Community Notices + My House Quick Card */}
        <div className="lg:col-span-5 space-y-6">
          <section className="surface-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[var(--accent-warm)]" />
                <h2 className="font-serif-display text-lg font-semibold">Community Bulletin</h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('community')}
                className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
              >
                View all
              </button>
            </div>
            <div className="space-y-3">
              {notices.map((n) => (
                <div
                  key={n.id}
                  className="p-3.5 rounded-xl bg-[var(--bg-subtle)]/60 border border-[var(--border-subtle)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {n.title}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent-warm)] shrink-0">
                      {n.scope === 'global' ? 'All Homes' : 'My House'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {n.body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {house && (
            <section className="surface-card p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="eyebrow-label">My Residence</p>
                  <h3 className="font-serif-display text-lg font-semibold mt-0.5 truncate">
                    {house.name}
                  </h3>
                </div>
                <BookOpen className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {house.address}, {house.cityStateZip}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]/60 min-w-0">
                  <div className="text-[var(--text-muted)]">House Manager</div>
                  <div className="font-semibold mt-0.5 truncate">{house.managerName}</div>
                  <a
                    href={toTelHref(house.managerPhone)}
                    className="inline-flex items-center gap-1 text-[var(--accent-primary)] font-medium hover:underline mt-0.5"
                  >
                    <Phone className="w-3 h-3" />
                    <span>{house.managerPhone}</span>
                  </a>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]/60 min-w-0">
                  <div className="text-[var(--text-muted)]">Live House Meeting</div>
                  <div className="font-semibold mt-0.5">{house.houseMeetingSchedule}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={buildGoogleMapsDirectionsUrl(`${house.address}, ${house.cityStateZip}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary px-2.5 py-1.5 text-[11px] font-semibold"
                >
                  Google Maps
                </a>
                <a
                  href={buildAppleMapsDirectionsUrl(`${house.address}, ${house.cityStateZip}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary px-2.5 py-1.5 text-[11px] font-semibold"
                >
                  Apple Maps
                </a>
              </div>
              <div className="pt-1 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveView('house')}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                >
                  <span>Wi-Fi, Handbook & Founder Story</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Active</span>
                </span>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
