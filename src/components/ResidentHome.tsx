import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  CheckSquare,
  Compass,
  FileSignature,
  MapPin,
  Megaphone,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import {
  computeMilestoneProgress,
  formatCurrencyCents,
  getCurfewForTenure,
  getWeeklyMeetingTarget,
} from '../utils/recoveryLogic';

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

export const ResidentHome: React.FC = () => {
  const { user, house, setActiveView } = useApp();
  const [kpis, setKpis] = useState<DashboardResponse['kpis'] | null>(null);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [loading, setLoading] = useState(true);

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

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-6">
      {/* Hero Greeting + Optional Private Recovery Ring */}
      <section className="surface-card p-6 sm:p-8 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 right-0 w-72 h-72 rounded-full opacity-35"
          style={{
            background:
              'radial-gradient(circle, var(--tint-sage) 0%, transparent 72%)',
          }}
        />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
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
                <span>Find & Log a Meeting</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('companion')}
                className="btn-secondary px-4 py-2.5 text-sm inline-flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-[var(--accent-warm)]" />
                <span>Open AI Companion</span>
              </button>
            </div>
          </div>

          {user.showRecoveryCounter && user.cleanDate && (
            <button
              type="button"
              onClick={() => setActiveView('milestones')}
              className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--tint-sage)] border border-[var(--border-subtle)] text-left hover:border-[var(--accent-primary)] transition shrink-0"
            >
              <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="none"
                    stroke="var(--border-subtle)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="none"
                    stroke="var(--accent-primary)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={`${2 * Math.PI * 34}`}
                    strokeDashoffset={`${
                      2 * Math.PI * 34 * (1 - progress.progressPercent / 100)
                    }`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-serif-display text-2xl font-bold leading-none text-[var(--text-primary)]">
                    {progress.daysSober}
                  </span>
                  <span className="text-[10px] font-medium text-[var(--text-muted)] mt-0.5">
                    days
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Private Counter
                </div>
                <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                  {progress.latestChip ? `${progress.latestChip.label} Chip` : 'Day One Strong'}
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-1">
                  {progress.nextChip
                    ? `${progress.daysUntilNext}d to ${progress.nextChip.label}`
                    : 'View all milestones'}
                </div>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* 4 Tinted KPI Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4" aria-label="Weekly summary">
        <button
          type="button"
          onClick={() => setActiveView('meetings')}
          className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-sage)] hover:border-[var(--accent-primary)] transition"
        >
          <div className="flex items-center justify-between text-[var(--accent-primary)]">
            <MapPin className="w-4 h-4" />
            <span className="text-[11px] font-semibold">Target {meetingTarget}/wk</span>
          </div>
          <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            {loading ? '—' : `${kpis?.verifiedMeetings ?? 0}`}
            <span className="text-sm font-normal text-[var(--text-muted)]">
              {' '}
              verified
            </span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {kpis?.pendingMeetings ?? 0} awaiting manager review
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('chores')}
          className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-amber)] hover:border-[var(--accent-primary)] transition"
        >
          <div className="flex items-center justify-between text-[var(--accent-warm)]">
            <CheckSquare className="w-4 h-4" />
            <span className="text-[11px] font-semibold">House Care</span>
          </div>
          <div className="mt-3 font-mono-num text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            {loading ? '—' : kpis?.openChores ?? 0}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">Open assigned chores</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('rent')}
          className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-sky)] hover:border-[var(--accent-primary)] transition"
        >
          <div className="flex items-center justify-between text-[var(--accent-primary)]">
            <Wallet className="w-4 h-4" />
            <span className="text-[11px] font-semibold">Due Fri 8 PM</span>
          </div>
          <div className="mt-3 font-mono-num text-xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            {loading ? '—' : formatCurrencyCents(kpis?.balanceCents ?? 0)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">Current rent balance</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('checkin')}
          className="rounded-2xl p-4 sm:p-5 text-left border border-[var(--border-subtle)] bg-[var(--tint-lavender)] hover:border-[var(--accent-primary)] transition"
        >
          <div className="flex items-center justify-between text-[var(--accent-primary)]">
            <CalendarCheck className="w-4 h-4" />
            <span className="text-[11px] font-semibold">16 Questions</span>
          </div>
          <div className="mt-3 font-serif-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
            {loading ? '—' : kpis?.checkedInThisWeek ? 'Submitted' : 'Due Sunday'}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Private weekly reflection
          </div>
        </button>
      </section>

      {/* Main 2-Column Content */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Your Day Priority Actions */}
        <section className="lg:col-span-7 surface-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-xl font-semibold">Your day</h2>
            <span className="text-xs text-[var(--text-muted)]">Structured next steps</span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {[
              {
                view: 'meetings' as const,
                icon: <MapPin className="w-4 h-4" />,
                title: 'Find a meeting & log attendance',
                meta: 'AA / NA / CA near 37211 · Signed sheet required',
                status: `${kpis?.verifiedMeetings ?? 0} of ${meetingTarget} verified`,
              },
              {
                view: 'checkin' as const,
                icon: <CalendarCheck className="w-4 h-4" />,
                title: 'Weekly accountability check-in',
                meta: 'All 16 Dry Ground questions · Reflections stay private to you',
                status: kpis?.checkedInThisWeek ? 'Done this week' : 'Open now',
              },
              {
                view: 'intake' as const,
                icon: <FileSignature className="w-4 h-4" />,
                title: 'Intake, House Handbook & E-Signature',
                meta: 'Review v1.1 rules, upload photo ID, download signed PDF packet',
                status:
                  (kpis?.unsignedRequiredDocs ?? 0) > 0
                    ? `${kpis?.unsignedRequiredDocs} awaiting signature`
                    : 'All signed',
              },
              {
                view: 'resources' as const,
                icon: <Compass className="w-4 h-4" />,
                title: '10-Step Nashville Reentry Guide',
                meta: 'Birth cert, SSN, State ID, SNAP, Free 3-yr WeGo Bus Pass, Jobs',
                status: 'Live Search & Maps',
              },
              {
                view: 'milestones' as const,
                icon: <Award className="w-4 h-4" />,
                title: 'Recovery milestones & keepsake chips',
                meta: 'Private digital tokens & downloadable milestone share card',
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
              <div className="flex items-center justify-between">
                <div>
                  <p className="eyebrow-label">My Residence</p>
                  <h3 className="font-serif-display text-lg font-semibold mt-0.5">
                    {house.name}
                  </h3>
                </div>
                <BookOpen className="w-4 h-4 text-[var(--accent-primary)]" />
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {house.address}, {house.cityStateZip}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]/60">
                  <div className="text-[var(--text-muted)]">House Manager</div>
                  <div className="font-semibold mt-0.5">{house.managerName}</div>
                  <div className="text-[var(--text-secondary)]">{house.managerPhone}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-subtle)]/60">
                  <div className="text-[var(--text-muted)]">House Meeting</div>
                  <div className="font-semibold mt-0.5">{house.houseMeetingSchedule}</div>
                </div>
              </div>
              <div className="pt-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setActiveView('house')}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                >
                  <span>Wi-Fi, Handbook & Founder Story</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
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
